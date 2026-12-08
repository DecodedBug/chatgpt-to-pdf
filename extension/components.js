// ChatGPT writes its own UI components into some replies: <box>, <grid>, <table-row>,
// <Chart/>, <CodeBlock>, {#each …}, {#if …} and so on. This parses them into a tree
// and builds normal, printable layout from it. Nothing from the chat is executed
// (see expr.js).
(() => {
  const KNOWN = new Set(
    ('underline badge caption title text icon divider spacer button checkbox box card row col stack grid grid-item ' +
      'list list-item section callout tabs tab accordion accordion-item stat progress table table-row table-cell ' +
      'table-section blockquote popover popover-trigger popover-content segmented-control select radio-group radio ' +
      'slider input textarea label carousel carousel-item pressable favicon link Link svg CodeBlock Chart ' +
      'AsyncImage AsyncImageGroup MapWidgetV2 math Entity Cite FileCite').split(' '),
  );
  const INLINE = new Set(['underline', 'badge', 'caption', 'title', 'text', 'icon', 'button', 'link', 'Link', 'favicon', 'math', 'Entity', 'Cite', 'FileCite']);
  const RAW = new Set(['svg', 'CodeBlock']); // their content is not markdown

  const USES_COMPONENTS =
    /\{@body\b|\{@const\b|\{#each\b|\{#if\b|<underline>|<(?:badge|box|row|col|card|grid|divider|callout|popover|carousel|segmented-control|radio-group|pressable|table-row|table-cell|list-item|popover-trigger|accordion|tabs|stat|progress|Chart|CodeBlock|AsyncImage|AsyncImageGroup|MapWidgetV2)\b[^<>]*(?:=|\bborder\b|\bgap\b|>)|<(?:text|title|icon|list|table-row|slider|select|input|textarea|checkbox)\b[^<>\n]*=|<(?:math|Entity|Cite|FileCite)\b/;

  const OPEN = '';
  const CLOSE = '';

  // ====================================================================== parsing
  // Index just past the "}" or ">" that ends the construct starting at `from`.
  function endOf(src, from, closer) {
    let depth = 0;
    let quote = '';
    for (let i = from + 1; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
      } else if (c === '"' || c === "'" || c === '`') quote = c;
      else if (depth === 0 && c === closer) return i + 1;
      else if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') depth--;
    }
    return -1;
  }

  function parseAttributes(tag) {
    const result = {};
    const pattern = /\s([A-Za-z_][\w:-]*)(=)?/y;
    let i = tag.search(/[\s/>]/);
    while (i < tag.length) {
      pattern.lastIndex = i;
      const m = pattern.exec(tag);
      if (!m) { i++; continue; }
      i = pattern.lastIndex;
      const [, name, equals] = m;
      if (!equals) { result[name] = { value: true }; continue; }
      if (tag[i] === '"' || tag[i] === "'") {
        const end = tag.indexOf(tag[i], i + 1);
        result[name] = { value: tag.slice(i + 1, end) };
        i = end + 1;
      } else if (tag[i] === '{') {
        const end = endOf(tag, i, '}');
        if (end < 0) break;
        result[name] = { code: tag.slice(i + 1, end - 1) };
        i = end;
      }
    }
    return result;
  }

  // Is this tag a component? Unknown ones count only if they clearly look like one,
  // so that things such as List<String> in a sentence stay as text.
  function tagAt(src, i) {
    const m = /^<(\/?)([A-Za-z][A-Za-z0-9-]*)(?=[\s/>])/.exec(src.slice(i, i + 60));
    if (!m) return null;
    const [, closing, name] = m;
    const end = endOf(src, i, '>');
    if (end < 0) return null;
    const source = src.slice(i, end);
    const selfClosing = source.endsWith('/>');
    if (!KNOWN.has(name)) {
      const componentLike = /^(?:[A-Z][a-z0-9]+[A-Z]\w*|[a-z]+(?:-[a-z]+)+)$/.test(name);
      const hasAttributes = /\s[\w-]+=/.test(source);
      if (!componentLike || !(closing || selfClosing || (hasAttributes && src.includes(`</${name}>`)))) return null;
    }
    return { closing: !!closing, name, end, source, selfClosing };
  }

  // markup: true reads the inside of an <svg>, where only {…} has a special meaning.
  function parse(src, markup = false) {
    const root = { type: 'root', children: [] };
    const stack = [root];
    let text = '';
    const top = () => stack[stack.length - 1];
    const target = () => top().current || top().children;
    const flush = () => {
      if (text) target().push({ type: 'text', value: text });
      text = '';
    };
    const add = (node) => { flush(); target().push(node); };
    const open = (node) => { add(node); stack.push(node); };
    const closeWhere = (test) => {
      flush();
      for (let n = stack.length - 1; n > 0; n--) {
        if (test(stack[n])) { stack.length = n; return; }
      }
    };

    let i = 0;
    while (i < src.length) {
      const rest = src.slice(i, i + 12);
      const lineStart = /(^|\n)[ \t>]*$/.test(src.slice(Math.max(0, i - 80), i));
      const copyTo = (end) => { text += src.slice(i, end); i = end; };

      // Leave code and math exactly as they are.
      const fence = !markup && lineStart && rest.match(/^(`{3,}|~{3,})/);
      if (fence) {
        const closing = new RegExp(`\\n[ \\t>]*${fence[1]}[^\\n]*`, 'g');
        closing.lastIndex = i;
        copyTo(closing.exec(src) ? closing.lastIndex : src.length);
        continue;
      }
      const opener = !markup && rest.match(/^(`+|\\\(|\\\[|\$\$)/)?.[1];
      if (opener) {
        const closer = opener === '\\(' ? '\\)' : opener === '\\[' ? '\\]' : opener;
        const end = src.indexOf(closer, i + opener.length);
        copyTo(end < 0 ? i + opener.length : end + closer.length);
        continue;
      }

      if (!markup && src[i] === '<') {
        const tag = tagAt(src, i);
        if (tag) {
          i = tag.end;
          if (tag.closing) {
            closeWhere((node) => node.type === 'element' && node.name === tag.name);
            continue;
          }
          const node = { type: 'element', name: tag.name, attrs: parseAttributes(tag.source), children: [], lineStart };
          if (tag.selfClosing) add(node);
          else if (RAW.has(tag.name)) {
            const end = src.indexOf(`</${tag.name}>`, i);
            node.raw = src.slice(i, end < 0 ? src.length : end);
            node.source = tag.source;
            i = end < 0 ? src.length : end + tag.name.length + 3;
            add(node);
          } else open(node);
          continue;
        }
      }

      if (src[i] === '{') {
        const end = endOf(src, i, '}');
        if (end > 0) {
          const inner = src.slice(i + 1, end - 1).trim();
          let m;
          if ((m = inner.match(/^@(?:body|const)\s+([\s\S]*)$/))) {
            add({ type: 'declare', code: m[1] });
            i = end;
            continue;
          }
          if ((m = inner.match(/^#each\s+([\s\S]+?)\s+as\s+(\w+)(?:\s*,\s*(\w+))?(?:\s*\([^)]*\))?$/))) {
            open({ type: 'each', list: m[1], item: m[2], index: m[3], children: [] });
            i = end;
            continue;
          }
          if ((m = inner.match(/^#if\s+([\s\S]+)$/))) {
            const branch = { test: m[1], children: [] };
            const node = { type: 'if', branches: [branch], current: branch.children };
            open(node);
            i = end;
            continue;
          }
          if ((m = inner.match(/^:else(?:\s+if\s+([\s\S]+))?$/)) && stack.some((n) => n.type === 'if')) {
            flush();
            while (top().type !== 'if') stack.pop();
            const branch = { test: m[1] || null, children: [] };
            top().branches.push(branch);
            top().current = branch.children;
            i = end;
            continue;
          }
          if ((m = inner.match(/^\/(each|if)$/))) {
            closeWhere((node) => node.type === m[1]);
            i = end;
            continue;
          }
          if ((markup || /[A-Za-z_"'`]/.test(inner)) && inner.length < 400) {
            try {
              add({ type: 'expression', run: compileExpression(inner), source: src.slice(i, end) });
              i = end;
              continue;
            } catch { /* ordinary braces */ }
          }
        }
      }
      text += src[i++];
    }
    flush();
    return root.children;
  }

  // ====================================================================== building
  const safeColor = (value) => (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(value) ? value : '');
  const word = (value) => (typeof value === 'string' && /^[\w-]+$/.test(value) ? value : '');
  const pixels = (value) => (Number(value) > 0 && Number(value) <= 16 ? Number(value) * 4 : 0);
  const cssSize = (value) => (/^\d+(\.\d+)?(%|px)$/.test(value) ? value : '');
  const SURFACES = { surface: '#ffffff', 'surface-secondary': '#f4f4f5', 'surface-tertiary': '#e8e8ea' };

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function iconSvg(name, size, color) {
    const body = window.ICONS?.[name];
    if (!body) return '';
    const px = { xs: 12, sm: 14, md: 16, lg: 20, xl: 24, '2xl': 28, '3xl': 34 }[size] || 16;
    const stroke = safeColor(color) || (color === 'success' ? '#12753a' : color === 'secondary' ? '#777' : 'currentColor');
    return `<svg class="ui-icon" xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  }

  const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

  // value="64\\times64" arrives with doubled backslashes; TeX wants single ones.
  function texOf(value) {
    const tex = String(value ?? '');
    return /\\\\[A-Za-z]/.test(tex) && !/(^|[^\\])\\[A-Za-z]/.test(tex) ? tex.replace(/\\\\/g, '\\') : tex;
  }

  const textOf = (nodes) => nodes.map((n) => (n.type === 'text' ? n.value : n.children ? textOf(n.children) : '')).join('').trim();

  // Component nesting indents the text. Strip that indentation (keeping the nesting of
  // lists and the inside of code fences), so it never turns into a code block.
  function unindent(source) {
    let base = 0;
    let inList = false;
    let blank = true;
    let fence = '';
    return source
      .split('\n')
      .map((line) => {
        const indent = line.match(/^[ \t]*/)[0].length;
        if (fence) {
          if (line.trim().startsWith(fence)) fence = '';
          return line.slice(Math.min(base, indent));
        }
        if (!line.trim()) {
          blank = true;
          return '';
        }
        if (blank && !(inList && indent > base)) {
          base = indent;
          inList = false;
        } else if (indent < base) base = indent;
        if (/^[ \t]*(?:[-*+]|\d+[.)])\s/.test(line)) inList = true;
        blank = false;
        fence = line.match(/^[ \t]*(`{3,}(?![^\n]*`)|~{3,})/)?.[1] || '';
        return line.slice(Math.min(base, indent));
      })
      .join('\n');
  }

  // Collects markdown (with placeholders for inline components) until a block element.
  function writer(parent, markdown) {
    let buffer = '';
    let tags = [];
    let breakNext = false;
    return {
      parent,
      text(value) {
        if (breakNext && /^[ \t]*\n/.test(value)) value = `\n${value}`;
        breakNext = false;
        buffer += value;
      },
      tag(html) {
        buffer += `${OPEN}${tags.push(html) - 1}${CLOSE}`;
      },
      ownLine() {
        buffer = buffer.replace(/([^\n \t][ \t]*)\n([ \t]*)$/, '$1\n\n$2');
      },
      endOwnLine() { breakNext = true; },
      flush() {
        if (buffer.trim()) {
          const kept = tags;
          const restore = (html) => html.replace(new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g'), (_, n) => kept[n]);
          parent.append(...markdown(unindent(buffer), restore).childNodes);
        }
        buffer = '';
        tags = [];
        breakNext = false;
      },
    };
  }

  // Remove the indentation shared by the lines of a <CodeBlock>.
  function dedent(value) {
    const lines = value.split('\n');
    const indents = lines.slice(1).filter((l) => l.trim()).map((l) => l.match(/^[ \t]*/)[0].length);
    const common = indents.length ? Math.min(...indents) : 0;
    return lines.map((l, n) => (n === 0 ? l : l.slice(Math.min(common, l.match(/^[ \t]*/)[0].length)))).join('\n');
  }

  function renderTree(nodes, parent, context) {
    const { markdown, code, state, images } = context;
    const controls = {}; // variable name -> choices shown by a tab/radio/select control

    const get = (node, name, scope) => {
      const attr = node.attrs[name];
      if (!attr) return undefined;
      if ('value' in attr) return attr.value;
      const value = evaluateExpression(attr.code, scope);
      // If it cannot be worked out, the last quoted word is usually the default.
      return value === undefined ? attr.code.match(/["']([\w-]+)["'](?!.*["'])/)?.[1] : value;
    };
    // Only a plain variable name counts as a switch (not e.g. answers[i]).
    const variableOf = (node, name) => node.attrs[name]?.code?.trim().match(/^[A-Za-z_$][\w$]*$/)?.[0];

    function walk(list, scope, out) {
      for (const node of list) {
        if (node.type === 'text') out.text(node.value);
        else if (node.type === 'expression') {
          let value;
          try { value = node.run(scope); } catch { out.text(node.source); continue; }
          if (typeof value === 'string' || typeof value === 'number') out.text(String(value));
          else if (Array.isArray(value)) out.text(value.join(', '));
        } else if (node.type === 'declare') declare(node.code, scope);
        else if (node.type === 'each') each(node, scope, out);
        else if (node.type === 'if') choose(node, scope, out);
        else element(node, scope, out);
      }
    }

    function declare(source, scope) {
      const m = source.match(/^(?:const|let)\s+(?:(\w+)|\[\s*(\w+)[^\]]*\])\s*=\s*([\s\S]*?);?\s*$/);
      if (!m) return;
      const name = m[1] || m[2];
      let expression = m[3];
      if (m[2]) {
        // const [value, setValue] = DIL.useState(initial): show what you last picked.
        if (state && Object.hasOwn(state, name)) { scope[name] = state[name]; return; }
        expression = expression.match(/useState\(([\s\S]*)\)$/)?.[1];
        if (expression === undefined) return;
      }
      const value = evaluateExpression(expression, scope);
      if (value !== undefined) scope[name] = value;
    }

    function each(node, scope, out) {
      const items = evaluateExpression(node.list, scope);
      if (!Array.isArray(items)) { walk(node.children, scope, out); return; }
      items.slice(0, 500).forEach((item, index) => {
        const local = { ...scope, [node.item]: item };
        if (node.index) local[node.index] = index;
        walk(node.children, local, out);
      });
    }

    function pick(node, scope) {
      return node.branches.findIndex((b) => b.test === null || evaluateExpression(b.test, scope));
    }

    function choose(node, scope, out) {
      // A panel switched by tabs / radio buttons: a PDF cannot switch, so print every case.
      const name = Object.keys(controls).find((key) => node.branches.some((b) => b.test && new RegExp(`\\b${key}\\b`).test(b.test)));
      if (!name) {
        const index = pick(node, scope);
        if (index >= 0) walk(node.branches[index].children, scope, out);
        return;
      }
      const cases = new Map();
      for (const option of controls[name]) {
        const index = pick(node, { ...scope, [name]: option.value });
        if (index >= 0) cases.set(index, [...(cases.get(index) || []), option]);
      }
      out.flush();
      for (const [index, options] of cases) {
        const panel = make('div', 'ui-case');
        panel.append(make('div', 'ui-case-label', `If “${options.map((o) => o.label).join('” or “')}” is selected`));
        out.parent.append(panel);
        const inner = writer(panel, markdown);
        walk(node.branches[index].children, { ...scope, [name]: options[0].value }, inner);
        inner.flush();
      }
    }

    // Fill in loops, conditions and {values} inside a drawing, giving plain SVG text.
    function fill(list, scope, out) {
      for (const node of list) {
        if (node.type === 'text') out.text += node.value;
        else if (node.type === 'declare') declare(node.code, scope);
        else if (node.type === 'each') {
          const items = evaluateExpression(node.list, scope);
          if (Array.isArray(items)) {
            items.slice(0, 500).forEach((item, index) => {
              fill(node.children, { ...scope, [node.item]: item, ...(node.index ? { [node.index]: index } : {}) }, out);
            });
          }
        } else if (node.type === 'if') {
          const index = pick(node, scope);
          if (index >= 0) fill(node.branches[index].children, scope, out);
        } else if (node.type === 'expression') {
          let value;
          try { value = node.run(scope); } catch { out.text += node.source; continue; }
          const plain = value === false || value === null || typeof value === 'object' && !Array.isArray(value) || value === undefined
            ? ''
            : escapeHtml(Array.isArray(value) ? value.join(' ') : value);
          out.text += out.text.endsWith('=') ? `"${plain}"` : plain;
        }
      }
      return out.text;
    }

    // ---------- inline components stay inside the sentence ----------
    function inline(node, scope, out) {
      const { name } = node;
      const attr = (key) => get(node, key, scope);
      // File and web citations point at things the PDF does not have.
      if (name === 'Cite' || name === 'FileCite') return;
      if (name === 'Entity') {
        out.text(String(attr('value') ?? ''));
        return;
      }
      if (name === 'math') {
        const display = attr('block') !== undefined;
        const tex = texOf(attr('value') ?? textOf(node.children));
        if (display) out.ownLine();
        out.tag(`<span class="math" data-display="${display ? 1 : 0}">${escapeHtml(tex)}</span>`);
        if (display) out.endOwnLine();
        return;
      }
      const inSentence = name === 'underline' || name === 'link' || name === 'Link' || attr('inline') !== undefined;
      if (node.lineStart && !inSentence) out.ownLine();

      if (name === 'icon') out.tag(iconSvg(attr('name'), attr('size'), attr('color')));
      else if (name === 'favicon') out.tag(iconSvg('globe', 'xl'));
      else if (name === 'underline') {
        out.tag('<u>');
        walk(node.children, scope, out);
        out.tag('</u>');
      } else if (name === 'link' || name === 'Link') {
        const href = String(attr('href') || attr('url') || '');
        out.tag(/^https?:\/\//i.test(href) ? `<a href="${href.replace(/"/g, '%22')}">` : '<a>');
        walk(node.children, scope, out);
        out.tag('</a>');
      } else {
        const color = safeColor(attr('color'));
        const classes = [`ui-${name}`];
        if (!color && word(attr('color'))) classes.push(`ui-${attr('color')}`);
        if (/bold|medium/.test(attr('weight') || '')) classes.push('ui-bold');
        if (word(attr('size'))) classes.push(`ui-size-${attr('size')}`);
        if (word(attr('highlight'))) classes.push(`ui-mark-${attr('highlight')}`);
        if (attr('block') !== undefined) classes.push('ui-block');
        if (attr('textAlign') === 'center') classes.push('ui-block', 'ui-center');
        out.tag(`<span class="${classes.join(' ')}"${color ? ` style="color:${color}"` : ''}>`);
        walk(node.children, scope, out);
        out.tag('</span>');
      }
      if (node.lineStart && !inSentence) out.endOwnLine();
    }

    // ---------- block components ----------
    function container(node, scope, el) {
      const inner = writer(el, markdown);
      walk(node.children, scope, inner);
      inner.flush();
      return el;
    }

    function choices(node, scope) {
      const variable = variableOf(node, 'value');
      const options = (Array.isArray(get(node, 'options', scope)) ? get(node, 'options', scope) : []).map((o) =>
        typeof o === 'object' && o ? { value: o.value, label: String(o.label ?? o.value) } : { value: o, label: String(o) },
      );
      const selected = get(node, 'value', scope);
      if (variable) controls[variable] = options;
      const el = make('div', 'ui-choices');
      for (const option of options) el.append(make('span', option.value === selected ? 'ui-choice ui-selected' : 'ui-choice', option.label));
      return el;
    }

    function image(query, scope) {
      const found = images?.[query];
      if (!found) return make('div', 'ui-placeholder', `[Image: ${query}]`);
      const img = make('img', 'ui-photo');
      img.referrerPolicy = 'no-referrer';
      img.alt = query;
      img.src = found;
      return img;
    }

    function drawing(node, scope) {
      const names = { strokeWidth: 'stroke-width', strokeLinecap: 'stroke-linecap', strokeLinejoin: 'stroke-linejoin', strokeDasharray: 'stroke-dasharray', fontSize: 'font-size', fontWeight: 'font-weight', fontFamily: 'font-family', textAnchor: 'text-anchor', fillOpacity: 'fill-opacity', strokeOpacity: 'stroke-opacity', stopColor: 'stop-color', dominantBaseline: 'dominant-baseline', markerEnd: 'marker-end', className: 'class' };
      const filled = fill(parse(`${node.source}${node.raw}</svg>`, true), { ...scope }, { text: '' });
      const source = filled.replace(new RegExp(`\\b(${Object.keys(names).join('|')})=`, 'g'), (_, n) => `${names[n]}=`);
      const el = make('div', 'ui-drawing');
      el.innerHTML = DOMPurify.sanitize(source, { USE_PROFILES: { svg: true }, FORBID_TAGS: ['style'] });
      return el;
    }

    function element(node, scope, out) {
      const { name } = node;
      if (INLINE.has(name)) { inline(node, scope, out); return; }
      if (name === 'spacer') return;
      const attr = (key) => get(node, key, scope);
      out.flush();
      const append = (el) => { out.parent.append(el); return el; };

      switch (name) {
        case 'divider':
          append(make('hr'));
          return;
        case 'CodeBlock':
          append(code(dedent(`\n${node.raw.replace(/^[ \t]*\n/, '').replace(/\n[ \t]*$/, '')}`).slice(1), String(attr('language') || '')));
          return;
        case 'svg':
          append(drawing(node, scope));
          return;
        case 'Chart':
          append(renderChart(attr('content') || { chartType: attr('chartType'), data: attr('data'), series: attr('series'), xKey: attr('xKey'), meta: attr('meta') }));
          return;
        case 'AsyncImage':
          append(image(String(attr('query') || attr('alt') || ''), scope));
          return;
        case 'AsyncImageGroup': {
          const queries = [].concat(attr('query') || []);
          const el = append(make('div', 'ui-grid'));
          el.style.gridTemplateColumns = `repeat(${Math.min(queries.length || 1, 3)}, minmax(0, 1fr))`;
          for (const query of queries) el.append(image(String(query), scope));
          return;
        }
        case 'MapWidgetV2': {
          const el = append(make('div', 'ui-box ui-border'));
          el.append(make('strong', '', 'Map locations'));
          const places = el.appendChild(make('ol'));
          for (const point of [].concat(attr('points') || [])) {
            const item = places.appendChild(make('li'));
            item.append(make('strong', '', point.name || ''), point.address ? ` — ${point.address}` : '');
          }
          return;
        }
        case 'table': {
          container(node, scope, append(make('table', 'ui-table')));
          return;
        }
        case 'table-section': {
          const body = append(make('tbody'));
          if (attr('header')) {
            const head = make('th', 'ui-section', String(attr('header')));
            head.colSpan = 20;
            body.appendChild(make('tr')).append(head);
          }
          container(node, scope, body);
          return;
        }
        case 'table-row':
          container(node, scope, append(make('tr')));
          return;
        case 'table-cell': {
          const cell = append(make('td'));
          const align = attr('align');
          if (align === 'end' || align === 'center') cell.style.textAlign = align === 'end' ? 'right' : 'center';
          if (cssSize(attr('width'))) cell.style.width = attr('width');
          container(node, scope, cell);
          return;
        }
        case 'blockquote':
          container(node, scope, append(make('blockquote')));
          return;
        case 'list': {
          const el = append(make(attr('marker') === 'number' ? 'ol' : 'ul', attr('connector') ? 'ui-timeline' : 'ui-list'));
          container(node, scope, el);
          return;
        }
        case 'list-item':
          container(node, scope, append(make('li')));
          return;
        case 'segmented-control':
        case 'select':
          append(choices(node, scope));
          return;
        case 'radio-group': {
          const variable = variableOf(node, 'value');
          const options = node.children
            .filter((c) => c.name === 'radio')
            .map((c) => ({ value: get(c, 'value', scope), label: textOf(c.children) }));
          if (variable) controls[variable] = options;
          const selected = attr('value');
          container(node, { ...scope, $radio: selected }, append(make('div', 'ui-radios')));
          return;
        }
        case 'radio':
          container(node, scope, append(make('div', attr('value') === scope.$radio ? 'ui-radio ui-selected' : 'ui-radio')));
          return;
        case 'checkbox':
          container(node, scope, append(make('div', attr('checked') === true ? 'ui-checkbox ui-selected' : 'ui-checkbox')));
          return;
        case 'slider': {
          const min = Number(attr('min') ?? 0);
          const max = Number(attr('max') ?? 100);
          const value = Number(attr('value') ?? min);
          const track = append(make('div', 'ui-bar ui-slider'));
          const fill = track.appendChild(make('div', 'ui-bar-fill'));
          fill.style.width = `${Math.max(0, Math.min(100, ((value - min) / (max - min || 1)) * 100))}%`;
          return;
        }
        case 'input':
        case 'textarea': {
          const value = String(attr('value') ?? '');
          append(make('div', value ? 'ui-input' : 'ui-input ui-empty', value || String(attr('placeholder') || ' ')));
          return;
        }
      }

      // Everything else is a container: box, card, row, grid, popover, carousel, unknown …
      if (!node.children.length && !node.raw && !KNOWN.has(name)) {
        append(make('p', 'file', `[A “${name}” component here could not be exported]`));
        return;
      }
      const el = make('div', `ui-${name.toLowerCase()}`);
      // A box with a fixed height is a shape: a progress bar, its fill, or a little square.
      const shape = name === 'box' && cssSize(attr('height'));
      if (shape) {
        el.className = node.children.length ? 'ui-shape ui-bar' : 'ui-shape';
        el.style.height = shape;
        if (!attr('background') && attr('width')) el.classList.add('ui-bar-fill');
        const radius = { full: '99px', xs: '2px', sm: '4px', md: '6px', lg: '10px' }[attr('radius')];
        if (radius) el.style.borderRadius = radius;
      }
      const flex = Number(attr('flex'));
      if (flex > 0) el.style.flex = `${flex} 1 0`;
      if (name === 'row' && pixels(attr('gap'))) el.style.gap = `${pixels(attr('gap'))}px`;
      if (name === 'card' || name === 'callout' || name === 'pressable' || name === 'carousel-item' || (name === 'box' && attr('border'))) {
        el.classList.add('ui-border');
      }
      const background = attr('background');
      if (background) {
        const color = safeColor(background) || SURFACES[background] || '';
        if (color) {
          el.style.background = color;
          if (!shape) el.classList.add('ui-filled');
        }
      }
      if (attr('theme') === 'dark') el.classList.add('ui-dark');
      if (cssSize(attr('width'))) el.style.width = attr('width');
      if (attr('align') === 'center' && name !== 'row') el.classList.add('ui-center');
      if (name === 'row' && ['between', 'end', 'center'].includes(attr('justify'))) el.classList.add(`ui-${attr('justify')}`);
      if (name === 'grid' || name === 'carousel') {
        const count = node.children.filter((c) => c.type === 'element').length;
        const columns = Math.min(Math.max(Number(attr('columns')) || (name === 'carousel' ? Math.min(count, 3) : 2), 1), 12);
        el.classList.add('ui-grid');
        el.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
        if (pixels(attr('gap'))) el.style.gap = `${pixels(attr('gap'))}px`;
        if (name === 'carousel') el.querySelectorAll('.ui-carousel-item').forEach((item) => { item.style.width = 'auto'; });
      }
      if (name === 'carousel-item') el.style.width = '';
      const label = attr('label') || (/^(tab|accordion-item|callout)$/.test(name) ? attr('title') : '');
      if (typeof label === 'string' && label) el.append(make('strong', '', label));
      append(el);
      container(node, scope, el);
    }

    const out = writer(parent, markdown);
    walk(nodes, {}, out);
    out.flush();
  }

  window.usesComponents = (text) => USES_COMPONENTS.test(text.replace(/(`{3,}|~{3,})[\s\S]*?\1|`[^`\n]*`/g, ''));
  window.renderComponents = (text, parent, context) => renderTree(parse(text), parent, context);
})();
