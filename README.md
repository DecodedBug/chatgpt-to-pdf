<div align="center">

<img src="extension/icons/128.png" width="96" alt="">

# ChatGPT to PDF

**Save a whole ChatGPT conversation, or only the messages you pick, as a clean, readable PDF.**

[![CI](https://github.com/DecodedBug/chatgpt-to-pdf/actions/workflows/ci.yml/badge.svg)](https://github.com/DecodedBug/chatgpt-to-pdf/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Manifest V3](https://img.shields.io/badge/manifest-v3-green.svg)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

For Chrome, Brave and other Chromium browsers · No account · No server · No tracking

<img src="docs/images/export-screen.png" width="860" alt="The export screen: message list on the left, page preview on the right">

</div>

## Why

Printing a ChatGPT page usually cuts off long chats, mangles equations and drags the whole interface along. This extension reads the conversation itself and lays it out as a document you can study from.

## Features

- **Complete chats, however long.** The conversation is read from ChatGPT's own data, not from what happens to be on screen.
- **Pick exactly what you want.** Click, drag across or Shift+click messages, or use **All**, **AI only**, **Mine only** and **None**.
- **Math and code done properly.** LaTeX is typeset with KaTeX, wide equations are scaled to fit, and code is syntax highlighted.
- **ChatGPT's rich replies.** Cards, grids, tables, timelines, checklists, quizzes, charts, Mermaid diagrams, SVG drawings and images are turned into printable layout.
- **Your choices are kept.** Saved quiz answers and ticked tasks appear as you left them.
- **Document-style output.** A4, serif type, optional page numbers, title, speaker labels, dividers and adjustable font size.

<table>
  <tr>
    <td width="68%" valign="top"><img src="docs/images/components.png" alt="Cards, a flow diagram, a quiz and a checklist in the export preview"></td>
    <td width="32%" valign="top"><img src="docs/images/layout-options.png" alt="Layout options panel"></td>
  </tr>
</table>

## Install

The extension is not in a web store, so you load it from this repository. It takes about a minute.

1. [Download the ZIP](https://github.com/DecodedBug/chatgpt-to-pdf/archive/refs/heads/main.zip) and unpack it, or clone the repository:
   ```bash
   git clone https://github.com/DecodedBug/chatgpt-to-pdf.git
   ```
2. Open `brave://extensions` or `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the **`extension`** folder.
5. Pin the icon to your toolbar.

Use Chrome or Brave based on Chromium 131 or newer; older versions do not print the page numbers.

**Updating:** pull or download the new version, press the reload button on the extension's card, then reload your ChatGPT tab.

## Use

1. Open a chat on [chatgpt.com](https://chatgpt.com).
2. Click the extension icon. The export screen opens in a new tab.
3. Choose the messages and layout you want.
4. Click **Save as PDF**, and pick **Save as PDF** as the destination in the print window.

> [!TIP]
> If you see two sets of page numbers, open **More settings** in the print window and untick **Headers and footers**.

## Privacy

- There is no server, analytics or tracking. Everything is processed in your browser.
- The chat is requested from `chatgpt.com` using the session you are already signed in to. Your login token is used only for requests to `chatgpt.com` and is never stored.
- Pictures are loaded from wherever the reply points (usually OpenAI's image servers), as they would be on ChatGPT itself.
- The only permission is `scripting`, plus access to ChatGPT's domains.

**Save raw chat data** (under Layout options) writes the full conversation to a file on your computer for debugging. Treat it as private: it contains everything you typed in that chat.

## Limitations

A PDF is a static page, so interactive content is shown in a fixed form:

| In ChatGPT | In the PDF |
|---|---|
| Tabs and switchable panels | Every panel, labelled with its option |
| Popovers | Shown opened |
| Sliders, inputs, dropdowns, checklists | Their current values |
| Quizzes you have not submitted | Questions only, without answers |
| Maps | A list of places |
| Charts | Redrawn, so styling differs slightly |

Also worth knowing:

- It relies on ChatGPT's internal, undocumented API. A change on OpenAI's side can break it. Please [open an issue](https://github.com/DecodedBug/chatgpt-to-pdf/issues) if that happens.
- Shared and temporary chats are read from the screen, so very long ones may be incomplete. The extension warns you when it does this.
- For edited or regenerated messages, only the version currently shown is exported.
- Uploaded documents appear as file names. Their contents are not included.

## Development

No build step: the `extension` folder is what the browser runs.

```bash
npm install      # test tools only
npm test         # unit and end-to-end tests
npm run screenshots
```

See [CONTRIBUTING.md](CONTRIBUTING.md) to get started and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it works.

## Credits

Built with [marked](https://github.com/markedjs/marked), [DOMPurify](https://github.com/cure53/DOMPurify), [KaTeX](https://katex.org), [highlight.js](https://highlightjs.org), [Mermaid](https://mermaid.js.org) and [Lucide](https://lucide.dev) icons. See [third-party notices](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE) © DecodedBug

---

<sub>This is an independent project. It is not affiliated with, endorsed by or sponsored by OpenAI. "ChatGPT" is a trademark of OpenAI.</sub>
