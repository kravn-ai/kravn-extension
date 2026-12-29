# Kravn for the browser: guide for agents

A browser extension with a chat about the page, and a small Rust program that connects it
with Kravn's core and models. Read
`docs/design.md` before changing how they talk or the permissions.

## Structure

- `extension/`: what the browser loads. `background.js` has the tools, `page.js` what runs
  inside a page, `permissions.js` the permission for each site. `rooms.js` keeps
  the chat that the tabs of a group share. `panel.js` is the side panel: it
  does for the Kravn Code panel what `extension/main.js` does in the editor.
- `extension/kravn/`: the compiled Kravn Code panel, copied by `scripts/build.sh`. Not in
  git; never edit it here.
- `src/`: the `kravn-browser` program. `mcp.rs` is the model's side, `host.rs` the
  browser's side, `chat.rs` starts the core, `install.rs` the setup, `browser.rs` which
  browser to open when it is closed, `tools.json` what the models see.
- `test/`: full tests, in a separate Chromium.

## Rules

- Never copy or inspect the code of the Anthropic or OpenAI extensions. Use public
  documentation.
- A new tool has to work with every model, and check the site's permission through `use()`.
- The side panel has no project or folder. Work on files belongs to Kravn Code.
- Only the user gives permissions: in the Kravn conversation, or in the extension's own window
  when the program is not Kravn. In "No permissions" mode, Kravn lets each action through.
- If `extension/main.js` in Kravn Code starts handling a new message from the panel, add it
  to `panel.js`, or to `rooms.js` if the other tabs need to know.
- Don't change `key` in `manifest.json`: the extension's identifier comes from it, and
  `src/install.rs` has the same one.
- UI texts go in the thirteen languages of `extension/_locales`. Spanish is the source.
- Documentation in English, code comments in Spanish, plain words.

## Tests

`cargo test`, and after `cargo build`, `node test/tools.mjs`, `node test/tabs.mjs` and `node test/panel.mjs`; they
can run at the same time. `node test/real.mjs` uses the real core with an Ollama model. They
need Playwright's Chromium and don't touch the user's browser or conversations. Don't run `install` as a test: it changes
the user's configuration. Use a temporary `HOME`.
