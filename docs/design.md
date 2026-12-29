# Design

```
Claude, GPT or a local model
      │ MCP
kravn-browser mcp            one per conversation
      │ private socket, one JSON per line
kravn-browser                started by the browser
      │ native messaging
Extension                    tabs, permissions, debugger
```

The browser starts its own copy of the program, so it can't reach an open conversation
directly. Each copy opens a socket in a folder only the user can open, and the conversation
connects to the most recent one.

## The chat

```
Side panel    panel.html, one per tab   the Kravn Code panel, unchanged
      │ a port
rooms.js      in background.js          one chat per tab group
      │ native messaging, one connection per chat
kravn-browser                           starts the core and passes its lines
      │ one JSON per line
kravn-core                              the one installed in the editor
```

- **The panel is not a copy of the interface**: it is the compiled one. It only needs
  `acquireVsCodeApi`, which `panel.js` provides.
- **The core comes with the desktop app or the editor's extension**: `chat.rs` uses the most
  recent one, and it connects to the same agent as the other screens. If the panel closes, the
  work goes on: [`agent.md`](https://github.com/kravn-ai/kravn-core/blob/main/docs/agent.md).
- **The panel shows only in its tab group.** Chrome can't hide a window-wide panel in some
  tabs, so each tab has its own. `rooms.js` keeps the core and the conversation of the group.
  It writes down what happens, to show it in the panel of another tab, even halfway through a
  response. A panel that missed something the user did elsewhere reloads when it comes back.
- **Chrome opens a panel only right after the user touches something.** Each touch in a panel
  opens it in the group's other tabs. If Kravn opens a page and the panel can't follow, the
  user stays where they are and gets a button to go there.
- **No folder.** The core always works in one, so the chat gets its own, empty, next to the
  socket. `chat.rs` writes its rules there, and permissions that deny `Bash`, `Edit` and
  `Write`: Kravn applies them to every model. They allow `kravn_browser`, because the
  extension already asks for each site.
- **"This page"**: when a message is sent, the panel notes the visible tab and the core's
  process number. The MCP server sends the numbers of the processes that started it, and the
  extension matches them. From the editor, it is the visible tab of the last window used.
- **Each message says which site the user is on,** so "this project" on GitHub is the repository
  and not a folder. Only the name of the site: the address and the content need its permission.
- **The terminal is not offered,** besides being forbidden: a small model insists on it.
- **A page Kravn opens comes to the front,** because you asked for it to see it. From the app
  or the editor, only the first one also brings the browser forward: later you may be
  writing somewhere else.
- **A closed browser is opened.** `browser_open` starts the last one used and waits for the
  extension. `src/browser.rs` remembers which one it was.
- **Kravn works in its tab without bringing it to the front.** The debugger's focus emulation
  makes the page act as if it were visible, so clicks, scrolling and captures work behind. If the
  user moved to another tab, new pages stay behind too. When a page behind opens another one,
  Chrome shows it and names the visible tab as its opener: the extension goes back to the user's
  tab and takes the real opener from `webNavigation`.
- **The browser accepts up to 1 MB per message**: longer ones travel in pieces.

## Approaches

| Option | Result |
|---|---|
| **A separate MCP server** (chosen) | Kravn already hands `~/.kravn/mcp.json` to every model, so `kravn-code` doesn't change |
| Tools inside `kravn-core` | Permissions could appear in the chat and follow the mode. It changes shared files |
| Playwright MCP | Less work, but Kravn wouldn't control the permissions or the tabs |

Later, moving the tools into `kravn-core` would allow `@browser`, loading them only when
needed, and permissions in the chat. The extension would stay the same.

## Decisions

- **Permission belongs to a site and is checked in the extension**, right before each
  action. If the page moves to another site in the middle, the action is refused.
- **After a jump to a site without permission**, the model gets only its address, without
  the path or the title.
- **The page is read as text with references** (`[e12] botón "Enviar"`), not as an image: it
  works with models that can't see. The reading runs in a space the page can't change.
- **Clicks are real mouse events.** Before each one, it checks that nothing covers the
  element.
- **Page notices are answered at once**, because they freeze the page. Confirmations are
  cancelled unless the model asks to accept them.
- **A tab number of 0 means none**: small models fill in what they don't use.
- **The question appears in the conversation that asked.** Kravn gives the program a socket in
  `KRAVN_HOST`. The extension sends the question, `mcp.rs` passes it to the core and brings
  back the answer, with no time limit. In "No permissions" mode the core answers `once`: the
  action goes ahead and the site is not saved as allowed.
- **Any other program gets a window.** That question waits 40 seconds, then the tool answers and
  the window stays open. We assume Codex cuts each tool at 60.
- **A program with access to your terminal could answer for you** through that socket. It could
  also edit the extension's files, so this adds no new access.
- **No tool runs JavaScript chosen by the model**: it could read passwords and skip the
  other limits.
