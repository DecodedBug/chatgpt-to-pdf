# Contributing

Thanks for helping. Bug reports, fixes and support for new ChatGPT components are all welcome.

## Never share real conversations

Do not commit, attach or paste anyone's real chat, including your own, unless you have read all of it and are happy for it to be public. Raw chat data contains everything typed in that conversation. Test data in this repository is made up, and must stay that way.

## Reporting a bug

[Open an issue](https://github.com/DecodedBug/chatgpt-to-pdf/issues/new/choose) with:

- your browser and version,
- what you expected and what the PDF showed (a cropped screenshot helps),
- if you can, a prompt that makes ChatGPT produce the same kind of content in a new chat.

## Setting up

You need Node.js 22.12 or newer for the tests. The extension itself has no build step.

```bash
git clone https://github.com/DecodedBug/chatgpt-to-pdf.git
cd chatgpt-to-pdf
npm install
npm test
```

Load the `extension` folder with **Load unpacked** (see the [README](README.md#install)). After a change, reload the extension and your ChatGPT tab.

To run the tests with a Chrome you already have, set `CHROME_PATH` to its executable.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Keep the change focused. Match the style of the code around it: plain JavaScript, no framework, no bundler.
3. Add or update a test. For rendering changes, add the case to `tests/fixtures/demo-chat.js` using made-up content.
4. Run `npm test`.
5. Open a pull request that says what was wrong and how you checked the fix.

## Ground rules for the code

- **Nothing from a chat may run as code.** Component expressions go through `extension/expr.js`, never `eval` or `Function`. All HTML and SVG goes through DOMPurify.
- **Never drop content silently.** If something cannot be rendered, keep its text or show a short note.
- **No remote code and no new permissions** without a clear reason, explained in the pull request.
- Libraries are vendored in `extension/vendor`. Record their version and license in `THIRD_PARTY_NOTICES.md`.

Please also read the [code of conduct](CODE_OF_CONDUCT.md).
