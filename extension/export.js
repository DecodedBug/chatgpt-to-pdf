const $ = (selector) => document.querySelector(selector);
const sheet = $('#sheet');
const list = $('#list');

const DEFAULTS = { numbers: true, heading: false, labels: false, dividers: false, newPage: false, fontSize: '12' };
const options = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('options') || '{}') };

let items = []; // { message, section, row, selected }
let lastClicked = null;
let paint = null; // true/false while dragging across the list
let ready = false;

// ---------- selection ----------
function setSelected(index, value) {
  const item = items[index];
  item.selected = value;
  item.section.classList.toggle('selected', value);
  item.row.classList.toggle('selected', value);
  item.section.querySelector('.pick').checked = value;
  item.row.querySelector('input').checked = value;
}

function toggle(index, shift) {
  const value = !items[index].selected;
  const from = shift && lastClicked !== null ? lastClicked : index;
  for (let i = Math.min(from, index); i <= Math.max(from, index); i++) setSelected(i, value);
  lastClicked = index;
  selectionChanged();
  return value;
}

function selectionChanged() {
  const chosen = items.filter((i) => i.selected);
  items.forEach((i) => i.section.classList.toggle('last-selected', i === chosen[chosen.length - 1]));
  $('#count').textContent = ready ? `${chosen.length} of ${items.length} messages selected` : $('#count').textContent;
  $('#save').disabled = !ready || !chosen.length;

  const matches = {
    all: (i) => i.selected,
    none: (i) => !i.selected,
    ai: (i) => i.selected === (i.message.role === 'assistant'),
    user: (i) => i.selected === (i.message.role === 'user'),
  };
  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.classList.toggle('active', items.length > 0 && items.every(matches[button.dataset.preset]));
  });
}

function applyPreset(preset) {
  items.forEach((item, i) => {
    const role = item.message.role;
    setSelected(i, preset === 'all' || (preset === 'ai' && role === 'assistant') || (preset === 'user' && role === 'user'));
  });
  selectionChanged();
}

document.querySelectorAll('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => applyPreset(button.dataset.preset));
});
window.addEventListener('pointerup', () => { paint = null; });

// ---------- layout options ----------
function applyOptions() {
  sheet.classList.toggle('labels', options.labels);
  sheet.classList.toggle('dividers', options.dividers);
  sheet.classList.toggle('new-page', options.newPage);
  sheet.style.setProperty('--size', `${options.fontSize}pt`);
  const heading = sheet.querySelector('.doc-title');
  if (heading) heading.hidden = !options.heading;

  const numbers = options.numbers
    ? `@bottom-left-corner {
         content: counter(page) "/" counter(pages);
         font: 9pt "Times New Roman", serif;
         white-space: nowrap;
         text-align: left;
         vertical-align: bottom;
         padding: 0 0 7pt 38pt;
       }`
    : '';
  $('#page-style').textContent = `@page { size: A4; margin: 15mm 20mm 18mm; ${numbers} }`;
}

document.querySelectorAll('[data-option]').forEach((input) => {
  const key = input.dataset.option;
  if (input.type === 'checkbox') input.checked = options[key];
  else input.value = options[key];
  input.addEventListener('change', () => {
    options[key] = input.type === 'checkbox' ? input.checked : input.value;
    localStorage.setItem('options', JSON.stringify(options));
    applyOptions();
    if (key === 'fontSize') fitEquations(sheet).then(() => keepTogether(sheet));
  });
});

$('#title').addEventListener('input', () => {
  const title = $('#title').value.trim() || 'ChatGPT chat';
  document.title = title.replace(/[\\/:*?"<>|]+/g, ' '); // becomes the PDF file name
  const heading = sheet.querySelector('.doc-title');
  if (heading) heading.textContent = title;
});

$('#save').addEventListener('click', () => window.print());

$('#raw').addEventListener('click', async () => {
  try {
    const { raw } = await runOnChatTab([null, true]);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    link.download = 'chatgpt-raw-chat.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  } catch (error) {
    showNotice(error.message || String(error));
  }
});

// ---------- building the page ----------
function snippet(message) {
  const text = message.parts
    .map((p) => {
      if (p.type === 'md' && message.role === 'assistant') {
        return p.text.replace(/\{[@#/:][^\n]*\}|<\/?[A-Za-z][\w-]*(?:\s[^<>\n]*)?\/?>/g, ' ');
      }
      if (p.type === 'md') return p.text;
      if (p.type === 'html') return new DOMParser().parseFromString(p.html, 'text/html').body.textContent;
      return p.type === 'file' ? `📎 ${p.name}` : '🖼 image';
    })
    .join(' ');
  return text
    .slice(0, 400)
    .replace(/[#*`|\\]+/g, '')
    .replace(/(^|\s)>(?=\s)/g, '$1') // quote markers only, so "a > b" and <tags> survive
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

function addMessage(message) {
  const index = items.length;
  const who = message.role === 'user' ? 'You' : 'ChatGPT';

  const section = document.createElement('section');
  section.className = `msg ${message.role}`;
  const pick = document.createElement('input');
  pick.type = 'checkbox';
  pick.className = 'pick';
  pick.title = 'Include in PDF (Shift+click for a range)';
  pick.addEventListener('click', (e) => toggle(index, e.shiftKey));
  const role = document.createElement('div');
  role.className = 'role';
  role.textContent = who;
  section.append(pick, role, renderMessage(message));
  sheet.append(section);

  const row = document.createElement('li');
  row.className = message.role;
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.tabIndex = -1;
  const label = document.createElement('span');
  label.className = 'snippet';
  const name = document.createElement('span');
  name.className = 'who';
  name.textContent = message.role === 'user' ? 'You' : 'AI';
  label.append(name, snippet(message));
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.textContent = '➜';
  jump.title = 'Show in preview';
  jump.addEventListener('pointerdown', (e) => e.stopPropagation());
  jump.addEventListener('click', (e) => {
    e.stopPropagation();
    section.scrollIntoView({ block: 'start' });
    section.classList.add('flash');
    setTimeout(() => section.classList.remove('flash'), 1200);
  });
  row.append(box, label, jump);
  row.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    paint = toggle(index, e.shiftKey);
  });
  row.addEventListener('pointerenter', () => {
    if (paint === null) return;
    setSelected(index, paint);
    lastClicked = index;
    selectionChanged();
  });
  // Keyboard users: Space / Enter toggles.
  row.tabIndex = 0;
  row.addEventListener('keydown', (e) => {
    if (e.target === row && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      toggle(index, e.shiftKey);
    }
  });
  list.append(row);

  items.push({ message, section, row, selected: true });
  setSelected(index, true);
}

function showNotice(text) {
  $('#notice').textContent = text;
  $('#notice').hidden = false;
}

async function runOnChatTab(args = []) {
  const tabId = Number(new URLSearchParams(location.search).get('tab'));
  const tab = tabId ? await chrome.tabs.get(tabId).catch(() => null) : null;
  if (!tab || !/^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(tab.url || '')) {
    throw new Error('Open a chat on chatgpt.com, then click the extension icon on that tab.');
  }
  const [injection] = await chrome.scripting.executeScript({ target: { tabId }, func: fetchChat, args });
  const result = injection && injection.result;
  if (!result) throw new Error('Could not read the chat. Reload the ChatGPT tab and try again.');
  if (!result.ok) throw new Error(result.error);
  return result;
}

async function start() {
  applyOptions();
  try {
    const chat = await runOnChatTab();
    if (chat.warning) showNotice(chat.warning);

    $('#title').value = chat.title;
    const heading = document.createElement('h1');
    heading.className = 'doc-title';
    sheet.append(heading);
    $('#title').dispatchEvent(new Event('input'));
    heading.hidden = !options.heading;

    // Build in small batches so a very long chat does not freeze the page.
    let batchStart = performance.now();
    for (const [i, message] of chat.messages.entries()) {
      addMessage(message);
      if (performance.now() - batchStart > 60) {
        $('#count').textContent = `Preparing ${i + 1} of ${chat.messages.length}…`;
        await new Promise((resolve) => setTimeout(resolve));
        batchStart = performance.now();
      }
    }
    $('#count').textContent = 'Drawing diagrams and pictures…';
    await renderDiagrams(sheet);
    await fitEquations(sheet);
    await waitForImages(sheet);
    keepTogether(sheet);
    ready = true;
    selectionChanged();
  } catch (error) {
    $('#count').textContent = 'Nothing to export';
    showNotice(error.message || String(error));
  }
}

start();
