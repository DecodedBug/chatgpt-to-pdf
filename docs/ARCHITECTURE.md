# How it works

```mermaid
flowchart LR
  icon[Toolbar icon] --> page[Export page]
  page -- injects --> fetcher[fetcher.js in the ChatGPT tab]
  fetcher -- reads the conversation --> api[(chatgpt.com)]
  fetcher -- messages --> render[render.js]
  render --> components[components.js]
  components --> expr[expr.js]
  components --> charts[charts.js]
  render --> preview[Preview]
  preview -- window.print --> pdf[PDF]
```

1. `background.js` opens the export page when you click the icon, remembering which tab you came from.
2. `fetcher.js` is injected into that tab. It reads the conversation, follows the branch you are looking at, drops hidden messages and embeds your images. If there is no saved conversation, it falls back to reading the page.
3. `render.js` turns each message into HTML: Markdown, math and code, sanitized.
4. `components.js` handles replies that contain ChatGPT's UI components. It parses them into a tree and builds ordinary, printable elements.
5. The browser's own print engine produces the PDF, so text stays selectable and no PDF library is needed.

## Files

| File | Responsibility |
|---|---|
| `extension/manifest.json` | Extension definition and permissions |
| `extension/background.js` | Opens the export page |
| `extension/export.html`, `export.js`, `app.css` | The export screen: selection and options |
| `extension/fetcher.js` | Reads the conversation. It is injected, so it must stay self-contained |
| `extension/render.js` | Markdown, math, code, diagrams and page breaking |
| `extension/components.js` | ChatGPT's rich components |
| `extension/expr.js` | A small, safe reader for component expressions |
| `extension/charts.js` | Bar, line, area and pie charts as SVG |
| `extension/document.css` | How the PDF looks |
| `extension/vendor/` | Bundled third-party libraries and icons |

## Design decisions

**No `eval`.** Component replies contain expressions such as `questions.filter(...)`. `expr.js` compiles only a limited set of constructs and a fixed list of methods, and cannot reach anything outside the data it is given. Manifest V3 also forbids `eval` on extension pages.

**Raw HTML is never interpreted.** Text such as `<textarea>` in a reply is shown as text. An unclosed tag therefore cannot swallow the rest of the document.

**The preview is the PDF.** What you see on the export page is what gets printed, so there is no second layout engine to keep in sync.

## Adding a component

1. Add its tag name to `KNOWN` in `components.js` (and to `INLINE` if it sits inside a sentence).
2. Handle it in `inline()` or `element()`.
3. Style it in `document.css`.
4. Add a made-up example to `tests/fixtures/demo-chat.js` and an assertion to `tests/export.test.js`.
