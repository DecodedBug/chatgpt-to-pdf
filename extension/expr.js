// A small, safe reader for the JavaScript-like expressions inside ChatGPT components.
// It never uses eval: it understands only the constructs below and a fixed list of
// harmless methods. compileExpression(source) returns (scope) => value, and throws
// for anything it does not understand.
(() => {
  const TOKEN =
    /\s*(?:("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(`(?:\\.|[^`\\])*`)|(\d+(?:\.\d+)?(?:e[+-]?\d+)?)|([A-Za-z_$][\w$]*)|(===|!==|=>|\.\.\.|\?\?|\?\.|==|!=|<=|>=|&&|\|\||\*\*|[?:()[\]{},.!<>+\-*/%]))/y;

  const LEVELS = [['??'], ['||'], ['&&'], ['===', '!==', '==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%'], ['**']];
  const APPLY = {
    '===': (a, b) => a === b, '!==': (a, b) => a !== b, '==': (a, b) => a === b, '!=': (a, b) => a !== b,
    '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b,
    '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b,
    '**': (a, b) => a ** b,
  };
  const BLOCKED = new Set(['__proto__', 'constructor', 'prototype']);
  const METHODS = new Set([
    'includes', 'join', 'slice', 'map', 'filter', 'reduce', 'find', 'findIndex', 'some', 'every', 'indexOf', 'concat',
    'trim', 'toUpperCase', 'toLowerCase', 'split', 'replace', 'startsWith', 'endsWith', 'charAt',
    'toFixed', 'toPrecision', 'toLocaleString', 'toString',
  ]);
  const GLOBALS = {
    Number: Object.assign((v) => Number(v), { isFinite: Number.isFinite, isInteger: Number.isInteger, isNaN: Number.isNaN }),
    String: Object.assign((v) => String(v), { fromCharCode: (...codes) => String.fromCharCode(...codes) }),
    Boolean: (v) => Boolean(v),
    parseInt: (v, r) => parseInt(v, r),
    parseFloat: (v) => parseFloat(v),
    Math: { abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, sqrt: Math.sqrt, pow: Math.pow, log: Math.log, PI: Math.PI },
    Array: {
      isArray: Array.isArray,
      from: (source, map) => {
        const length = Math.min(Number(source?.length) || 0, 500);
        return Array.from({ length }, (_, i) => {
          const item = Array.isArray(source) ? source[i] : undefined;
          return map ? map(item, i) : item;
        });
      },
    },
    Object: { keys: (o) => Object.keys(o), values: (o) => Object.values(o), entries: (o) => Object.entries(o) },
  };

  function read(object, key) {
    if (object === null || object === undefined) throw new Error('missing');
    if (BLOCKED.has(key)) throw new Error('blocked');
    return Object.hasOwn(Object(object), key) ? object[key] : undefined;
  }

  function tokenize(source) {
    const text = source.trim();
    const tokens = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < text.length) {
      const m = TOKEN.exec(text);
      if (!m) throw new Error('unsupported');
      if (m[1]) tokens.push({ value: m[1].slice(1, -1).replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t' })[c] || c) });
      else if (m[2]) tokens.push({ template: m[2].slice(1, -1) });
      else if (m[3]) tokens.push({ value: Number(m[3]) });
      else if (m[4]) tokens.push({ name: m[4] });
      else tokens.push({ op: m[5] });
    }
    return tokens;
  }

  function compile(source) {
    const tokens = tokenize(source);
    let i = 0;
    const peek = (op, ahead = 0) => tokens[i + ahead]?.op === op;
    const take = (op) => (peek(op) ? ++i : 0);
    const expect = (op) => { if (!take(op)) throw new Error('unsupported'); };

    // x => … or (a, b) => …
    function arrow() {
      let params = null;
      if (tokens[i]?.name && peek('=>', 1)) {
        params = [tokens[i].name];
        i += 2;
      } else if (peek('(')) {
        let j = i + 1;
        const names = [];
        while (tokens[j]?.name) {
          names.push(tokens[j].name);
          j += tokens[j + 1]?.op === ',' ? 2 : 1;
        }
        if (tokens[j]?.op === ')' && tokens[j + 1]?.op === '=>') {
          params = names;
          i = j + 2;
        }
      }
      if (!params) return null;
      const body = expression();
      return (scope) => (...args) => {
        const local = { ...scope };
        params.forEach((name, n) => { local[name] = args[n]; });
        return body(local);
      };
    }

    function list(closer) {
      const items = [];
      while (!take(closer)) {
        const spread = take('...');
        items.push({ spread, value: expression() });
        if (!take(',')) { expect(closer); break; }
      }
      return (scope) => items.flatMap((item) => (item.spread ? [...item.value(scope)] : [item.value(scope)]));
    }

    function object() {
      const entries = [];
      while (!take('}')) {
        if (take('...')) entries.push({ spread: expression() });
        else {
          const token = tokens[i++];
          const key = token?.name ?? token?.value;
          if (key === undefined || BLOCKED.has(String(key))) throw new Error('unsupported');
          const value = take(':') ? expression() : (scope) => read(scope, key);
          entries.push({ key, value });
        }
        if (!take(',')) { expect('}'); break; }
      }
      return (scope) => {
        const result = {};
        for (const entry of entries) {
          if (entry.spread) Object.assign(result, entry.spread(scope));
          else result[entry.key] = entry.value(scope);
        }
        return result;
      };
    }

    function primary() {
      const token = tokens[i++];
      if (!token) throw new Error('unsupported');
      if ('value' in token) return () => token.value;
      if ('template' in token) {
        const parts = token.template.split(/\$\{([^}]*)\}/).map((part, n) => (n % 2 ? compile(part) : part));
        return (scope) => parts.map((p) => (typeof p === 'function' ? String(p(scope)) : p)).join('');
      }
      if (token.name) {
        const { name } = token;
        // String.raw`…` is how formulas are usually written.
        if (name === 'String' && peek('.') && tokens[i + 1]?.name === 'raw' && tokens[i + 2] && 'template' in tokens[i + 2]) {
          const { template } = tokens[i + 2];
          i += 3;
          return () => template;
        }
        if (name === 'true') return () => true;
        if (name === 'false') return () => false;
        if (name === 'null') return () => null;
        if (name === 'undefined') return () => undefined;
        return (scope) => {
          if (Object.hasOwn(scope, name)) return scope[name];
          if (Object.hasOwn(GLOBALS, name)) return GLOBALS[name];
          throw new Error(`unknown name ${name}`);
        };
      }
      if (token.op === '(') {
        const value = expression();
        expect(')');
        return value;
      }
      if (token.op === '[') return list(']');
      if (token.op === '{') return object();
      throw new Error('unsupported');
    }

    function postfix() {
      let value = primary();
      for (;;) {
        const target = value;
        if (take('.') || take('?.')) {
          const optional = tokens[i - 1].op === '?.';
          const name = tokens[i++]?.name;
          if (!name || BLOCKED.has(name)) throw new Error('unsupported');
          if (take('(')) {
            const args = list(')');
            value = (scope) => {
              const self = target(scope);
              if (optional && (self === null || self === undefined)) return undefined;
              // own function (Math.round, Number.isFinite …) or a whitelisted method
              if (Object.hasOwn(Object(self), name) && typeof self[name] === 'function') return self[name](...args(scope));
              if (METHODS.has(name) && typeof self[name] === 'function') return self[name](...args(scope));
              throw new Error(`method ${name}`);
            };
          } else {
            value = (scope) => {
              const self = target(scope);
              return optional && (self === null || self === undefined) ? undefined : read(self, name);
            };
          }
        } else if (take('[')) {
          const key = expression();
          expect(']');
          value = (scope) => read(target(scope), key(scope));
        } else if (take('(')) {
          const args = list(')');
          value = (scope) => {
            const fn = target(scope);
            if (typeof fn !== 'function') throw new Error('not a function');
            return fn(...args(scope));
          };
        } else return value;
      }
    }

    function unary() {
      if (take('!')) { const v = unary(); return (s) => !v(s); }
      if (take('-')) { const v = unary(); return (s) => -v(s); }
      if (take('+')) { const v = unary(); return (s) => +v(s); }
      return postfix();
    }

    function binary(level) {
      if (level === LEVELS.length) return unary();
      let value = binary(level + 1);
      while (LEVELS[level].includes(tokens[i]?.op)) {
        const op = tokens[i++].op;
        const left = value;
        const right = binary(level + 1);
        if (op === '&&') value = (s) => left(s) && right(s);
        else if (op === '||') value = (s) => left(s) || right(s);
        else if (op === '??') value = (s) => left(s) ?? right(s);
        else value = (s) => APPLY[op](left(s), right(s));
      }
      return value;
    }

    function expression() {
      const fn = arrow();
      if (fn) return fn;
      const test = binary(0);
      if (!take('?')) return test;
      const yes = expression();
      expect(':');
      const no = expression();
      return (s) => (test(s) ? yes(s) : no(s));
    }

    const result = expression();
    if (i !== tokens.length) throw new Error('unsupported');
    return result;
  }

  window.compileExpression = compile;
  // Value of an expression, or undefined when it cannot be worked out.
  window.evaluateExpression = (source, scope) => {
    try { return compile(source)(scope); } catch { return undefined; }
  };
})();
