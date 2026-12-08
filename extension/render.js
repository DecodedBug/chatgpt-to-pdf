// Markdown + math + code highlighting -> DOM.
(() => {
  const escapeHtml = (s) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const mathHtml = (tex, display) =>
    `<span class="math" data-display="${display ? 1 : 0}">${escapeHtml(tex.trim())}</span>`;

  // ChatGPT writes math as \( … \), \[ … \] or $$ … $$.
  const blockMath = {
    name: 'blockMath',
    level: 'block',
    // Only at the start of a line, otherwise "$$" inside inline code gets damaged.
    start: (src) => src.match(/\n {0,3}(?:\\\[|\$\$)/)?.index,
    tokenizer(src) {
      const m = /^ {0,3}(?:\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$)[ \t]*(?:\n+|$)/.exec(src);
      if (m) return { type: 'blockMath', raw: m[0], tex: m[1] ?? m[2] };
    },
    renderer: (token) => `<div>${mathHtml(token.tex, true)}</div>\n`,
  };
  const inlineMath = {
    name: 'inlineMath',
    level: 'inline',
    start: (src) => src.match(/\\\(|\\\[|\$\$/)?.index,
    tokenizer(src) {
      const m = /^(?:\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$)/.exec(src);
      if (m) return { type: 'inlineMath', raw: m[0], tex: m[1] ?? m[2] ?? m[3], display: m[1] === undefined };
    },
    renderer: (token) => mathHtml(token.tex, token.display),
  };

  const lineBreak = {
    name: 'lineBreak',
    level: 'inline',
    start: (src) => src.match(/<br\s*\/?>/i)?.index,
    tokenizer(src) {
      const m = /^<br\s*\/?>/i.exec(src);
      if (m) return { type: 'lineBreak', raw: m[0] };
    },
    renderer: () => '<br>',
  };

  function codeHtml(text, language) {
    if (language === 'mermaid') return `<pre class="mermaid-src"><code class="hljs">${escapeHtml(text)}</code></pre>\n`;
    const body =
      language && hljs.getLanguage(language) && text.length < 50000
        ? hljs.highlight(text, { language, ignoreIllegals: true }).value
        : escapeHtml(text);
    return `<pre><code class="hljs">${body}</code></pre>\n`;
  }

  marked.use({
    gfm: true,
    breaks: true,
    extensions: [blockMath, inlineMath, lineBreak],
    // Never treat text as raw HTML: an unclosed tag such as <textarea/> would
    // otherwise swallow the rest of the reply. Tags simply show as text.
    tokenizer: {
      html: () => undefined,
      tag: () => undefined,
    },
    renderer: {
      code: ({ text, lang }) => codeHtml(text, (lang || '').trim().split(/\s+/)[0]),
    },
  });

  function fromHtml(html) {
    const el = document.createElement('div');
    el.className = 'part';
    el.innerHTML = DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form'] });
    return el;
  }

  // A "|" inside a formula in a table row would be read as a new column,
  // so write it in its equivalent TeX form before the table is parsed.
  function protectTableMath(text) {
    let fence = '';
    return text
      .split('\n')
      .map((line) => {
        const mark = line.match(/^[\s>]*(`{3,}|~{3,})/)?.[1];
        if (fence) {
          if (mark && mark.startsWith(fence)) fence = '';
          return line;
        }
        if (mark) {
          fence = mark;
          return line;
        }
        // "- [x] 1. Topic": keep the number beside the tick box, not as a new list under it.
        line = line.replace(/^([\s>]*[-*+] \[[ xX]\] +\d+)([.)] )/, '$1\\$2');
        if (!/^[\s>]*\|/.test(line)) return line;
        return line.replace(/(`+)[\s\S]*?\1|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$/g, (match, code) =>
          code ? match : match.replace(/\\\|/g, '\\Vert ').replace(/\|/g, '\\vert '),
        );
      })
      .join('\n');
  }

  // Your own messages stay exactly as typed, except fenced code becomes a code block.
  function userText(text) {
    const el = document.createElement('div');
    el.className = 'part';
    const fenced = /^ {0,3}(`{3,}|~{3,})([^\n`]*)\n([\s\S]*?)\n {0,3}\1[ \t]*$/gm;
    const plain = (value) => {
      if (!value.trim()) return;
      const div = document.createElement('div');
      div.className = 'text';
      div.textContent = value.replace(/^\n+|\n+$/g, '');
      el.append(div);
    };
    let end = 0;
    for (const m of text.matchAll(fenced)) {
      plain(text.slice(end, m.index));
      el.append(...fromHtml(marked.parse(m[0])).childNodes);
      end = m.index + m[0].length;
    }
    plain(text.slice(end));
    return el;
  }

  function markdown(text, restore = (html) => html) {
    const el = fromHtml(restore(marked.parse(protectTableMath(text))));
    el.querySelectorAll('.math').forEach((node) => {
      katex.render(node.textContent, node, {
        displayMode: node.dataset.display === '1',
        throwOnError: false,
        output: 'html',
        strict: 'ignore',
      });
    });
    return el;
  }

  // Boxes you ticked in a task list are saved separately from the text.
  function applyTicks(text, state) {
    if (!state || !Object.keys(state).some((key) => key.startsWith('__dil_auto_c'))) return text;
    let n = 0;
    return text.replace(/^([ \t]*(?:[-*+]|\d+[.)]) )\[([ xX])\]/gm, (all, marker, mark) => {
      const saved = state[`__dil_auto_c${++n}`];
      return saved === undefined ? all : `${marker}[${saved ? 'x' : ' '}]`;
    });
  }

  function reply(original) {
    const part = { ...original, text: applyTicks(original.text, original.state) };
    if (!usesComponents(part.text)) return markdown(part.text);
    const el = document.createElement('div');
    el.className = 'part';
    renderComponents(part.text, el, {
      markdown,
      code: (text, language) => fromHtml(codeHtml(text, language.toLowerCase())).firstElementChild,
      state: part.state,
      images: part.images,
    });
    return el;
  }

  function renderPart(part, role) {
    if (part.type === 'image') {
      if (!part.src) {
        const missing = document.createElement('p');
        missing.className = 'file';
        missing.textContent = '[Image could not be loaded]';
        return missing;
      }
      const img = document.createElement('img');
      img.src = part.src;
      img.alt = 'image';
      return img;
    }
    if (part.type === 'file') {
      const p = document.createElement('p');
      p.className = 'file';
      p.textContent = `📎 ${part.name}`;
      return p;
    }
    if (part.type === 'html') return fromHtml(part.html);
    return role === 'user' ? userText(part.text) : reply(part);
  }

  // Turn mermaid code into the flow diagram ChatGPT shows. The library is large,
  // so it is only loaded when a chat actually has a diagram.
  window.renderDiagrams = async (root) => {
    const blocks = [...root.querySelectorAll('pre.mermaid-src')];
    if (!blocks.length) return;
    if (!window.mermaid) {
      await new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = 'vendor/mermaid.min.js';
        script.onload = script.onerror = resolve;
        document.head.append(script);
      });
    }
    if (!window.mermaid) return; // the code stays visible
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'neutral',
      suppressErrorRendering: true,
      htmlLabels: false,
      flowchart: { htmlLabels: false },
    });
    for (const [n, block] of blocks.entries()) {
      try {
        const { svg } = await mermaid.render(`diagram-${n}`, block.textContent.trim());
        const figure = document.createElement('div');
        figure.className = 'diagram';
        figure.innerHTML = svg;
        block.replaceWith(figure);
      } catch { /* not valid diagram code: keep it as code */ }
    }
  };

  // Do not allow printing before pictures have arrived.
  window.waitForImages = async (root) => {
    const pending = [...root.querySelectorAll('img')].filter((img) => !img.complete);
    const loaded = pending.map((img) => new Promise((resolve) => { img.onload = img.onerror = resolve; }));
    await Promise.race([Promise.all(loaded), new Promise((resolve) => setTimeout(resolve, 15000))]);
    for (const img of root.querySelectorAll('img.ui-photo')) {
      if (img.complete && !img.naturalWidth) img.replaceWith(`[Image could not be loaded: ${img.alt}]`);
    }
  };

  // Avoid awkward page breaks: keep small boxes whole and lead-in lines with what follows.
  window.keepTogether = (root) => {
    const halfPage = 500; // px, about half of an A4 page
    for (const box of root.querySelectorAll('.ui-border')) {
      box.classList.toggle('keep-together', box.offsetHeight <= halfPage);
    }
    for (const p of root.querySelectorAll('.body p')) {
      const text = p.textContent.trim();
      const onlyBold = p.firstElementChild?.tagName === 'STRONG' && p.firstElementChild.textContent.trim() === text;
      if (text.length < 120 && (onlyBold || text.endsWith(':'))) p.classList.add('lead');
    }
  };

  // Shrink equations that are wider than the page so nothing gets cut off.
  window.fitEquations = async (root) => {
    // Load the math fonts first: needed to measure correctly and to print.
    await Promise.all(
      [...document.fonts].filter((f) => f.family.includes('KaTeX')).map((f) => f.load().catch(() => {})),
    );
    for (const equation of root.querySelectorAll('.katex-display')) {
      equation.style.fontSize = '';
      for (let i = 0; i < 3 && equation.scrollWidth > equation.clientWidth + 1; i++) {
        const current = parseFloat(getComputedStyle(equation).fontSize);
        equation.style.fontSize = `${(current * equation.clientWidth * 0.98) / equation.scrollWidth}px`;
      }
    }
  };

  window.renderMessage = (message) => {
    const body = document.createElement('div');
    body.className = 'body';
    for (const part of message.parts) body.append(renderPart(part, message.role));
    return body;
  };
})();
