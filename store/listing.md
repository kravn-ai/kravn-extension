# Chrome Web Store listing

Everything the Developer Dashboard asks for, ready to paste. The images are in `store/images/`;
`node store/images.mjs` makes them again.

## Store listing

- **Category:** Productivity, Tools.
- **Language:** the short description comes from the extension, in its 13 languages. Paste the
  detailed one in English and Spanish.
- **Store icon:** `extension/icons/128.png`.
- **Screenshots (1280×800):** `1-ask-about-the-page.png`, `2-you-decide-on-each-site.png`,
  `3-choose-the-model.png`.
- **Small promo image (440×280):** `promo-440x280.png`.
- **Website:** `https://kravn.ai`
- **Support:** `https://github.com/kravn-ai/kravn-extension/issues`

### Detailed description, English

```
Ask an AI model about the page in front of you, or ask it to do something there, from Chrome's side panel. You choose the model and you decide on each site.

IT NEEDS THE KRAVN APP
This extension is the browser side of Kravn. It needs the free Kravn app for Mac (Apple Silicon), which you can download from github.com/kravn-ai/kravn-local. Without the app, the panel can't answer.

WHAT YOU CAN DO
• Ask about the page: summarize it, compare options, find a detail
• Have it done for you: open pages, click, fill in forms, scroll
• Check a site you are building: take screenshots and read the console and the network
• Keep one conversation for each group of tabs

THE MODEL YOU WANT
• Claude or GPT, with the account you already have
• A local model with Ollama, so nothing leaves your computer

YOU STAY IN CHARGE
• Kravn asks before reading or acting on each site, and you can say no
• Passwords, card details, codes and captchas are always yours to fill in
• You can pause it at any time, and Chrome shows a notice while it controls a tab

PRIVACY
• We have no servers for this extension: we receive none of your data
• What is read from a page goes only to the model you chose
• No analytics, no ads, no trackers

Open source, Apache 2.0: github.com/kravn-ai/kravn-extension

Kravn is made by AddLayer. It is not affiliated with Anthropic, OpenAI, Ollama or Google.
```

### Detailed description, Spanish

```
Preguntale a un modelo de IA sobre la página que tenés adelante, o pedile que haga algo ahí, desde el panel lateral de Chrome. Vos elegís el modelo y decidís en cada sitio.

NECESITA LA APP DE KRAVN
Esta extensión es la parte de Kravn que va en el navegador. Necesita la app gratuita de Kravn para Mac (Apple Silicon), que se descarga de github.com/kravn-ai/kravn-local. Sin la app, el panel no puede contestar.

QUÉ PODÉS HACER
• Preguntar sobre la página: resumirla, comparar opciones, encontrar un dato
• Pedirle que lo haga: abrir páginas, hacer clic, completar formularios, desplazarse
• Revisar un sitio que estás armando: sacar capturas y leer la consola y la red
• Tener una conversación por cada grupo de pestañas

EL MODELO QUE QUIERAS
• Claude o GPT, con la cuenta que ya tenés
• Un modelo local con Ollama, para que nada salga de tu computadora

VOS TENÉS EL CONTROL
• Kravn pregunta antes de leer o actuar en cada sitio, y podés decir que no
• Las contraseñas, los datos de tarjetas, los códigos y los captchas los completás siempre vos
• Podés pausarlo cuando quieras, y Chrome muestra un aviso mientras controla una pestaña

PRIVACIDAD
• No tenemos servidores para esta extensión: no recibimos ningún dato tuyo
• Lo que se lee de una página va solo al modelo que elegiste
• Sin analítica, sin publicidad, sin rastreadores

Código abierto, Apache 2.0: github.com/kravn-ai/kravn-extension

Kravn es de AddLayer. No está afiliado a Anthropic, OpenAI, Ollama ni Google.
```

## Privacy practices

### Single purpose

```
Kravn lets the user chat, in the side panel, with an AI model they chose about the web page they are viewing, and lets that model read or act on the page with the user's permission.
```

### Permission justifications

| Permission | Text |
|---|---|
| `nativeMessaging` | Connects the side panel with the Kravn app installed on the user's computer, which runs the conversation with the model the user chose. The extension has no server of its own. |
| `debugger` | Reads the page, takes screenshots, clicks and types in the tab the user asked about, and shows its console and network activity when the user is testing a site. It attaches only when the user makes a request and after they allowed that site. Chrome shows its notice meanwhile. |
| `tabs` | Knows which page the user means by "this page", opens the pages they ask for and shows the site's name in the permission question. |
| `webNavigation` | When a page opens another tab, finds out which tab opened it, so the new one joins the right conversation instead of an unrelated tab. |
| `tabGroups` | Keeps the tabs of a conversation in a "Kravn" group, so the user can see which ones it uses. The panel shows only there. |
| `storage` | Saves the sites the user allowed, the panel's preferences and which tabs share a conversation. |
| `alarms` | Reconnects with the Kravn app every 30 seconds if the connection was lost, for example after an update. |
| `sidePanel` | Shows the chat next to the page. It is the extension's interface. |

### Remote code

**No, I am not using remote code.**

```
All the JavaScript and WebAssembly is inside the package. The extension loads no script from the network. The code it runs in a page through the debugger is page.js, included in the package; a model can't send code to run.
```

### Data usage

Mark:

- **Website content:** text and screenshots of the pages the user allows.
- **Web history:** the address of the tab in use and of the ones the user asks to open.
- **Personal communications** and **personally identifiable information:** only if they are on a
  page the user asks about, or in what they write in the chat.

Leave the rest unmarked, and accept the three certifications: it isn't sold, it isn't used for
anything unrelated to the single purpose, and it isn't used for credit.

- **Privacy policy:** `https://github.com/kravn-ai/kravn-extension/blob/main/PRIVACY.md`

## Notes for the reviewer

```
The extension needs the Kravn app for Mac (Apple Silicon): https://github.com/kravn-ai/kravn-local/releases
1. Install the app and open it once. It connects the browser on its own.
2. Open any page, click the Kravn icon and choose a model. Claude and GPT need an account; a local model with Ollama needs none.
3. Ask "what does this page say?". Kravn asks for permission to read the site, in the chat.
```

## First upload

The store gives the extension its identifier, different from the one it has when loaded
unpacked. The Kravn program answers only to the identifiers it knows, so before sending it to
review:

1. Upload `kravn-store-X.zip` and leave it as a draft.
2. In **Package**, choose **View public key**. Put that key in `extension/manifest.json` and the
   item's identifier in `src/install.rs`.
3. Publish a new version of Kravn with that change. Then send the item to review.

## Later versions

A version tag uploads the package and sends it to review, once these exist in the GitHub
repository (**Settings, Secrets and variables, Actions**):

| Name | Kind | Value |
|---|---|---|
| `CHROME_EXTENSION_ID` | Variable | The item's identifier |
| `CHROME_PUBLISHER_ID` | Variable | The publisher's, in the dashboard's **Account** section |
| `CHROME_SERVICE_ACCOUNT` | Secret | The JSON key of a Google Cloud service account, with the Chrome Web Store API enabled and its email added in the dashboard's **Account** section |

Without them that step is skipped. A version with a suffix (`v1.2.0-beta.1`) doesn't go to the store.
