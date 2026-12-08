# Third-party notices

The extension bundles the following libraries in [`extension/vendor`](extension/vendor), so that it never loads code from the internet. Each keeps its own license; the full texts are in [`extension/vendor/licenses`](extension/vendor/licenses).

| Library | Version | License | Used for |
|---|---|---|---|
| [marked](https://github.com/markedjs/marked) | 15.0.12 | [MIT](extension/vendor/licenses/marked.txt) | Markdown |
| [DOMPurify](https://github.com/cure53/DOMPurify) | 3.5.1 | [Apache-2.0 or MPL-2.0](extension/vendor/licenses/dompurify.txt) | Sanitizing HTML and SVG |
| [KaTeX](https://github.com/KaTeX/KaTeX) (including its fonts) | 0.16.47 | [MIT](extension/vendor/licenses/katex.txt) | Math typesetting |
| [highlight.js](https://github.com/highlightjs/highlight.js) (including the GitHub theme) | 11.12.0 | [BSD-3-Clause](extension/vendor/licenses/highlight.js.txt) | Code highlighting |
| [Mermaid](https://github.com/mermaid-js/mermaid) | 11.17.2 | [MIT](extension/vendor/licenses/mermaid.txt) | Diagrams |
| [Lucide](https://github.com/lucide-icons/lucide) | 1.89.0 | [ISC](extension/vendor/licenses/lucide.txt) | Icons |

The Mermaid distribution file includes its own dependencies, which remain under their respective licenses.
