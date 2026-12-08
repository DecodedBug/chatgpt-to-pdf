# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use **[Report a vulnerability](https://github.com/DecodedBug/chatgpt-to-pdf/security/advisories/new)** on the repository's Security tab, which is private.

Include what you found, how to reproduce it with made-up data, and what it would allow.

## Supported versions

Fixes are made on the latest version.

## What matters most here

The extension runs with access to your ChatGPT session, so these are the most important areas:

- anything that lets the content of a chat execute code,
- anything that sends data, especially the login token, anywhere other than `chatgpt.com`,
- anything that exports content the user cannot see in the chat, such as hidden instructions.
