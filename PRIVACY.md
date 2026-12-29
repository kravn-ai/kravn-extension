# Privacy policy of Kravn for the browser

Last updated: December 29, 2026. Published by AddLayer.

Kravn for the browser is a side panel where you chat with an AI model about the page in front
of you. AddLayer runs no server for it: **we receive none of your data**, and there are no
analytics, ads or trackers.

## What it uses, and when

| Data | When | Why |
|---|---|---|
| The name of the site you are on (for example, `github.com`) | When you send a message | So the model knows what you mean by "this page" |
| The page's address, text, screenshots, console and network activity | When a model needs it and you allowed that site | To answer you or do what you asked |
| Clicks, typing and scrolling done by the model | When you allowed it to act on that site | To do what you asked |
| What you write and attach in the chat | When you send it | To answer you |

Kravn asks before a model reads or acts on each site. You choose whether that lasts until you
close the browser or always. If you turn on **No permissions**, it doesn't ask.

Kravn never fills in passwords, card details, one-time codes or captchas: you do.

## Where it goes

The extension talks only to the Kravn program installed on your computer. That program sends
your message, and what was read from the page, to **the model you chose**:

- **Claude** (Anthropic) or **GPT** (OpenAI), with your own account and under their terms.
- **A local model** (Ollama): nothing leaves your computer. Ollama's cloud models are the
  exception: those run on its servers.

It is not sent to anyone else, sold, used for ads, or used to decide on credit or loans.

## What is stored

- **In the browser:** the sites you allowed, the panel's preferences and which tabs share a
  conversation.
- **On your computer:** your conversations, in `~/Library/Application Support/Kravn Code/`.
  You can delete each one in the panel. Uninstalling the extension does not delete them.

## Limited use

The use of information received from Google APIs, and of any data from your browser, follows
the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including its Limited Use requirements.

## Questions

Open an issue at <https://github.com/kravn-ai/kravn-extension/issues>. If this policy changes,
the new version is published here, with its date.
