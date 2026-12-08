// This function is injected into the ChatGPT tab by chrome.scripting.executeScript,
// so it must be completely self-contained (no references to anything outside it).
//
// It reads the whole conversation from ChatGPT's own API (the same data the site
// loads), so very long chats are complete even though the page only renders part
// of them. Your login token never leaves chatgpt.com.
async function fetchChat(pathOverride, wantRaw) {
  const path = pathOverride || location.pathname;
  const MAX_INLINE_IMAGE_BYTES = 40 * 1024 * 1024; // keep the result transferable

  // ---------- text cleanup ----------
  // ChatGPT hides citations and widgets between invisible marker characters.
  const START = String.fromCharCode(0xe200);
  const END = String.fromCharCode(0xe201);
  const SEP = String.fromCharCode(0xe202);
  const MARKER = new RegExp(`${START}([\\s\\S]*?)${END}`, 'g');
  const STRAY = new RegExp(`[${START}-${String.fromCharCode(0xe2ff)}]`, 'g');
  const HAS_MARKER = new RegExp(`[${START}-${String.fromCharCode(0xe2ff)}【]`);

  const fenceCode = (code, language) =>
    `\n\n\`\`\`\`${/^[\w+#.-]+$/.test(language || '') && language !== 'unknown' ? language : ''}\n${code.replace(/\n$/, '')}\n\`\`\`\`\n\n`;

  // Finds code or formulas anywhere inside a widget's data.
  function widgetContent(value, key = '', found = []) {
    if (!value || typeof value !== 'object') return found;
    const language = value.language || value.lang;
    const code = value.code || (language || /code/i.test(key) ? value.content || value.source || value.text : '');
    if (typeof code === 'string' && code.trim()) found.push(fenceCode(code, language));
    else if (/math|latex|equation/i.test(key) && typeof (value.content || value.latex) === 'string') {
      found.push(`\n\n$$${value.content || value.latex}$$\n\n`);
    } else {
      for (const [name, child] of Object.entries(value)) widgetContent(child, name, found);
    }
    return found;
  }

  // Charts and maps can arrive as hidden markers; write them as the matching component.
  function widgetTag(data) {
    if (data && data.charts_widget_v2) return `\n\n<Chart content={${JSON.stringify(data.charts_widget_v2.content)}}/>\n\n`;
    if (data && data.map_widget_v2) return `\n\n<MapWidgetV2 points={${JSON.stringify(data.map_widget_v2.points)}}/>\n\n`;
    return '';
  }

  // What you ticked or picked inside a reply, and the pictures it showed.
  function replyData(meta) {
    const state = (meta.view_state && meta.view_state.root) || undefined;
    const images = {};
    (function find(value) {
      if (!value || typeof value !== 'object') return;
      const query = value.image_search_query;
      const url = value.thumbnail_url || value.content_url;
      if (query && !images[query] && /^https:\/\//.test(url || '')) images[query] = url;
      Object.values(value).forEach(find);
    })(meta.model_dil_v2 && meta.model_dil_v2.appData);
    return { state, images };
  }

  function readMarker(inner) {
    const [kind, ...rest] = inner.split(SEP);
    if (/^(file)?cite|^navlist|^i$|^image|^video|^product|^source|^forecast|^finance|^schedule|^map/.test(kind)) return '';
    const payload = rest.join(SEP);
    if (kind === 'url') return rest.length > 1 ? `[${rest[0]}](${rest[1]})` : payload;
    let data;
    try { data = JSON.parse(payload); } catch { data = null; }
    if (kind === 'entity') return (Array.isArray(data) && data[1]) || '';
    if (widgetTag(data)) return widgetTag(data);
    const found = widgetContent(data, kind);
    if (found.length) return found.join('');
    return /genui|widget|code/i.test(kind) ? '\n\n*[A ChatGPT widget here could not be exported]*\n\n' : '';
  }

  function cleanText(text, refs) {
    for (const ref of refs || []) {
      const match = ref.matched_text;
      // Only ever replace markers. Ordinary text is never removed.
      if (!match || !HAS_MARKER.test(match)) continue;
      const replacement = ref.alt || (ref.type === 'entity' && ref.name);
      if (replacement) text = text.split(match).join(replacement);
    }
    return text
      .replace(MARKER, (_, inner) => readMarker(inner))
      .replace(STRAY, '')
      .replace(/【[^】\n]*†[^】\n]*】/g, '');
  }

  // ---------- turn one raw API message into printable parts ----------
  function toParts(message) {
    const meta = message.metadata || {};
    const content = message.content || {};
    const role = message.author && message.author.role;
    const recipient = message.recipient || 'all';
    if (meta.is_visually_hidden_from_conversation) return null;

    const type = content.content_type;

    // Charts drawn by ChatGPT's Python tool.
    if (role === 'tool' && type === 'execution_output') {
      const charts = ((meta.aggregate_result && meta.aggregate_result.messages) || [])
        .filter((m) => m.message_type === 'image' && m.image_url)
        .map((m) => ({ type: 'image', fileId: m.image_url.replace(/^[a-z-]+:\/\//, '').split('?')[0] }));
      return charts.length ? { role: 'assistant', parts: charts } : null;
    }

    // Canvas documents are sent to a tool, but you see them in the chat.
    if (role === 'assistant' && recipient === 'canmore.create_textdoc') {
      try {
        const doc = JSON.parse(content.text || (content.parts || []).join(''));
        const body = String(doc.type || '').startsWith('code/')
          ? '````' + doc.type.slice(5) + '\n' + doc.content + '\n````'
          : doc.content;
        return { role: 'assistant', parts: [{ type: 'md', text: `### ${doc.name || 'Canvas'}\n\n${body}` }] };
      } catch { return null; }
    }

    if (role === 'assistant' && recipient === 'all' && type === 'code' && content.text) {
      return { role, parts: [{ type: 'md', text: fenceCode(content.text, content.language) }] };
    }

    if (type !== 'text' && type !== 'multimodal_text') return null;

    const parts = [];
    for (const part of content.parts || []) {
      if (typeof part === 'string') {
        const text = cleanText(part, meta.content_references);
        if (text.trim()) parts.push({ type: 'md', text, ...(role === 'assistant' ? replyData(meta) : {}) });
      } else if (part && part.content_type === 'image_asset_pointer' && part.asset_pointer) {
        parts.push({ type: 'image', fileId: part.asset_pointer.replace(/^[a-z-]+:\/\//, '').split('?')[0] });
      } else if (part && part.content_type === 'audio_transcription' && part.text) {
        parts.push({ type: 'md', text: part.text });
      } else if (part) {
        const found = widgetContent(part, part.content_type);
        if (found.length) parts.push({ type: 'md', text: found.join('') });
      }
    }

    if (role === 'tool') {
      // Only generated images from tools are visible in the chat. Page snapshots
      // taken while reading your files or the web are not.
      const reading = meta.command === 'context_stuff' || /^(api_tool|file_search|myfiles_browser|web|browser)\b/.test(message.author.name || '');
      const images = reading ? [] : parts.filter((p) => p.type === 'image');
      return images.length ? { role: 'assistant', parts: images } : null;
    }
    if ((role !== 'user' && role !== 'assistant') || recipient !== 'all') return null;

    if (role === 'user') {
      for (const file of meta.attachments || []) {
        if (!String(file.mime_type || file.mimeType || '').startsWith('image/') && file.name) {
          parts.push({ type: 'file', name: file.name });
        }
      }
    }
    return parts.length ? { role, parts } : null;
  }

  // ---------- full conversation through the API ----------
  async function viaApi(conversationId) {
    const session = await (await fetch('/api/auth/session', { credentials: 'include' })).json();
    if (!session || !session.accessToken) throw new Error('You are not logged in to ChatGPT.');
    const headers = { Authorization: `Bearer ${session.accessToken}` };
    const account = (document.cookie.match(/(?:^|;\s*)_account=([^;]+)/) || [])[1];
    if (account && account !== 'personal') headers['chatgpt-account-id'] = account;

    const response = await fetch(`/backend-api/conversation/${conversationId}`, { headers, credentials: 'include' });
    if (!response.ok) throw new Error(`ChatGPT returned error ${response.status} for this chat.`);
    const data = await response.json();
    const mapping = data.mapping || {};

    if (wantRaw) {
      // Leave out custom instructions and memory; they are not part of the visible chat.
      for (const node of Object.values(mapping)) {
        const type = node.message && node.message.content && node.message.content.content_type;
        if (/editable_context/.test(type || '')) node.message = null;
      }
      return { raw: JSON.stringify(data, null, 1) };
    }

    // Walk from the newest message back to the start: this is the branch you see.
    const chain = [];
    const seen = new Set();
    for (let id = data.current_node; id && mapping[id] && !seen.has(id); id = mapping[id].parent) {
      seen.add(id);
      if (mapping[id].message) chain.push(mapping[id].message);
    }
    chain.reverse();

    const messages = [];
    for (const raw of chain) {
      const turn = toParts(raw);
      if (!turn) continue;
      const last = messages[messages.length - 1];
      // One reply can be split into several API messages; show it as one.
      if (last && last.role === 'assistant' && turn.role === 'assistant') last.parts.push(...turn.parts);
      else messages.push({ id: raw.id, ...turn });
    }

    // Download images and embed them so they always show up in the PDF.
    let inlined = 0;
    const images = messages.flatMap((m) => m.parts.filter((p) => p.type === 'image'));
    async function loadImage(part) {
      const id = encodeURIComponent(part.fileId);
      for (const url of [
        `/backend-api/files/download/${id}?conversation_id=${conversationId}&inline=false`,
        `/backend-api/files/${id}/download`,
      ]) {
        try {
          const res = await fetch(url, { headers, credentials: 'include' });
          if (!res.ok) continue;
          const link = (await res.json()).download_url;
          if (!link) continue;
          part.src = new URL(link, location.origin).href;
          if (inlined < MAX_INLINE_IMAGE_BYTES) {
            const blob = await (await fetch(part.src)).blob();
            if (blob.type.startsWith('image/')) {
              const dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
              });
              inlined += dataUrl.length;
              part.src = dataUrl;
            }
          }
          return;
        } catch { /* try the next address, or keep the plain link */ }
      }
    }
    for (let i = 0; i < images.length; i += 4) {
      await Promise.all(images.slice(i, i + 4).map(loadImage));
    }

    return { title: data.title || 'ChatGPT chat', messages };
  }

  // ---------- fallback: read what is on the page (shared / temporary chats) ----------
  function viaPage() {
    const messages = [];
    for (const node of document.querySelectorAll('[data-message-author-role]')) {
      const role = node.getAttribute('data-message-author-role');
      if (role !== 'user' && role !== 'assistant') continue;
      const parts = [];
      if (role === 'assistant') {
        for (const block of node.querySelectorAll('.markdown')) {
          const copy = block.cloneNode(true);
          copy.querySelectorAll('button, .katex-mathml').forEach((el) => el.remove());
          parts.push({ type: 'html', html: copy.innerHTML });
        }
      } else if (node.innerText.trim()) {
        parts.push({ type: 'md', text: node.innerText.trim() });
      }
      node.querySelectorAll('img').forEach((img) => {
        if (img.naturalWidth > 64 && !img.closest('.markdown')) parts.push({ type: 'image', src: img.src });
      });
      if (!parts.length) continue;
      const last = messages[messages.length - 1];
      if (last && last.role === 'assistant' && role === 'assistant') last.parts.push(...parts);
      else messages.push({ id: node.getAttribute('data-message-id') || String(messages.length), role, parts });
    }
    return { title: document.title.replace(/^ChatGPT\s*-\s*/, '') || 'ChatGPT chat', messages };
  }

  const conversationId = (path.match(/\/c\/([0-9a-f]{8}-[0-9a-f-]{20,})/i) || [])[1];
  let apiError = '';
  if (wantRaw) {
    if (!conversationId) return { ok: false, error: 'Raw data is only available for saved chats.' };
    try {
      return { ok: true, ...(await viaApi(conversationId)) };
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  }
  if (conversationId) {
    try {
      const chat = await viaApi(conversationId);
      if (chat.messages.length) return { ok: true, ...chat };
      apiError = 'ChatGPT returned no readable messages.';
    } catch (error) {
      apiError = error.message || String(error);
    }
  }

  const chat = viaPage();
  if (!chat.messages.length) {
    return { ok: false, error: apiError || 'No chat found on that tab. Open a chat on chatgpt.com first.' };
  }
  const reason = apiError || 'This page has no saved chat id (shared or temporary chat).';
  return {
    ok: true,
    ...chat,
    warning: `${reason} Messages were read from the screen instead, so a long chat may be incomplete. Check the first and last message.`,
  };
}
