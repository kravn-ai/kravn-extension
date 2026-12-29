# Kravn for the browser

A chat about the page you are looking at, in the browser's side panel, with any Kravn model.
It also lets Kravn Code in the editor use your browser, with the sessions you already have
open. Works with Chrome, Brave, Edge, Vivaldi and Chromium, on macOS only for now. It needs
the Kravn desktop app, or Kravn Code installed in RSCode or VS Code.

## Install

1. Open the Kravn desktop app once: it connects the browser on its own. Without the app,
   build and connect it by hand:

   ```sh
   scripts/build.sh && target/release/kravn-browser install
   ```

2. In the browser, open `chrome://extensions` (`brave://extensions` in Brave), turn on
   **Developer mode**, choose **Load unpacked** and pick the `extension/` folder.
3. With a page open, click the Kravn icon and ask: "what does this page say?".

After updating Kravn, repeat step 1 and reload the extension: the panel and the core
have to be from the same version.

`install` copies the program to `~/Library/Application Support/Kravn Code/browser/`, adds a
connection file to each browser it finds, and adds `kravn_browser` to `~/.kravn/mcp.json`
without touching the other servers. `kravn-browser uninstall` reverses it.

## Two ways to use it

| Where you write | What it works on |
|---|---|
| **The browser's side panel** | The page in front of you, or the ones you ask it to open. It has no project: the terminal and editing are blocked for every model |
| **Kravn Code in the editor** | Your project, and also the browser: "open localhost:3000 and check for errors", "look at the page I have open" |

Click the Kravn icon to open the panel. The tab joins a "Kravn" group, or uses the group it
was in. The panel shows only in that group's tabs, which share one conversation; another
group has another. In a new tab you add to the group, touch the panel first or click the icon.
If Kravn needs an answer while you are elsewhere, the icon shows `!`.

The side panel is the same panel and core as in the editor, with its own saved
conversations. It has one conversation at a time and doesn't use the editor's settings.

## What the models can do

Open tabs, read pages, click, type, press keys, scroll, take screenshots, and see the
console and the network.

- **Tabs:** each conversation uses the tabs it opened, in a "Kravn" group, and the page in
  front of you. It doesn't see the others, and never replaces or closes yours.
- **Permissions:** the chat asks on each site, once to read and once to act. They last until
  you close the browser, unless you choose one of the "always" options.
- **Yours alone:** passwords, card details, one-time codes, captchas and choosing files.
- **To stop it:** "Pause" in the side panel's settings, or "Cancel" in the browser's debugging notice.

## Limits

- The browser shows a debugging notice while Kravn controls a tab.
- It can't read frames from other sites inside a page.
- Permission is per site, not per action: once a model can act on a site, it can also send
  or delete there.
- If two browsers are open, it uses the one opened last.
- With "No permissions", Kravn uses any site without asking. In the other modes it asks for
  each site, and in Kravn Code the model's program may also ask before using each tool.
- Page text is marked as data, not orders. That lowers the risk of a page tricking the
  model; it doesn't remove it.

How it is built: [`docs/design.md`](docs/design.md).

## License

Apache 2.0: [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
