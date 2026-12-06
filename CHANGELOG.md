# Unreleased

## Reported on CachyOS: drag and drop, "Choose file", links in docs
- **"Choose file" buttons did nothing in the app.** Verified in the real Qt app: clicking a file input opens no dialog at all (no window, no chooser event), so every upload, *Add image*, backup import and plugin-from-file button was dead. In the app a click on a file input now asks the app for a native **Open** dialog (`POST /__pick`, Qt `FileDialog` and the Rust shell's `rfd`) and puts the chosen files into the input, so all existing code works unchanged. Same origin check as `/__save`, 200 MB limit, cancel does nothing. `MOSAIC_PICK_FILES` answers with fixed files for tests.
- **Dragging a doc / page / tool onto the board, and other in-app drags, are now driven by the mouse** (`js/dnd.js`) instead of the web view's native drag, which is unreliable in embedded views (notably Linux/Wayland, the CachyOS default). It replays the existing `dragstart` / `dragover` / `drop` handlers, so these keep working: sidebar page → board or sidebar, tool palette → board, Unsorted items, table cards, doc blocks. A ghost follows the pointer, Esc cancels, a drag never also counts as a click. Files dragged in from the desktop still use the browser's own drop. Mouse and pen only; the website keeps the browser's drag.
- **Links in docs.** Fixed: right after adding a link its text stays selected, and clicking it did nothing (the first click was mistaken for text selection). A click now opens the link unless the mouse was dragged or it was a double-click. New: typing or pasting a web address (`https://…` or `www.…`) and pressing Space turns it into a link.
- Verified in the real Qt app (Chromium 102 / QtWebEngine 6.4, run under Xvfb and driven with real X11 mouse events and DevTools): all of the above, plus the earlier fixes. **Wayland itself could not be reproduced here**, so the drag fix is verified to work without native drag but not on Wayland specifically. `tests/qt-e2e/` has these tests; the Rust shell has 8 integration + 5 unit tests, all passing; the C++ app builds.

## Buttons that did nothing (found while fixing Windows and Linux)
- **Icon buttons ignored clicks on their icon or label.** Many handlers read `e.target.dataset`, which is empty on the inner `<svg>`/`<span>`, so the doc toolbar (headings, lists, **PDF / HTML / MD export**), the `/` menu and others only worked when the click hit the button's padding. Clicks on a button's contents now count as clicks on the button (`button *{pointer-events:none}` in `ui.css`).
- **Required-field messages.** Qt WebEngine (Windows, Linux) never draws the browser's "Please fill out this field" bubble, so every form button with a required field (sign in, create account, Create project, Open a link, Supabase keys, passwords…) seemed dead. The message is now drawn in the page (`js/dialogs.js`); the first invalid field is focused and outlined.
- **`alert` / `confirm` / `prompt` are in-page dialogs** (`MosaicDialog`, `js/dialogs.js`). Embedded views can lack them, which silently disabled every delete, rename, restore and "are you sure" button. 30 call sites were converted; backup restore now says **Replace / Merge** instead of "OK / Cancel". Plugins calling `alert()` get the in-page version too (`confirm`/`prompt` cannot be replaced for plugins, they must answer immediately).
- **Renaming a page by double-click never worked**: the first click redraws the sidebar, so the browser never sends a double-click. Double-click/double-tap is now detected by hand, and **F2** renames the focused page.
- **Downloads in the app.** *Export my data* and plugins' `api.download()` used a download link, which does nothing in the app; they now use the native Save dialog (`MosaicSaveFile` in `app.js`).
- **Doc → PDF in the app.** `window.print()` does not exist in the Qt view. In the app, PDF now saves a printable page; open it in a browser and it opens the print dialog (choose *Save as PDF*). The website still prints directly.
- Tested in Chromium (the engine behind Qt WebEngine) against a copy of the app's local server: required-field message, rename/alert/confirm dialogs with no native dialog used, PDF save through `/__save`, and the `/link` flow in the real editor.
- **Not verified:** the Qt app itself on Windows/Linux (no Qt available here), the 32-bit Rust shell's web views, and file pickers (`<input type=file>`), which depend on the Qt web view; tell me if choosing images or backups fails on your machine.

## Links in docs: `/link`
- Type **`/link`** in a doc, then a page name or a web address. A small list appears: pick a page of this project, or press **Enter** for the website, and the block becomes a clickable link.
  - `/link meeting` → choose from the matching pages (Docs, Boards, Tables, Whiteboards, Designs; deleted pages are not offered).
  - `/link example.com` or `/link https://example.com/a` → a link to that website. Text after the address becomes the label: `/link example.com Our site`.
  - **Link** is also in the **`/`** menu. Arrow keys and Enter/Tab choose, Esc closes. `/link` is not a command inside code blocks, and not in read-only projects.
- **Select text → 🔗** now also has **Or find a page…**, so selected text can link to a page as well as a website.
- Clicking a link in a doc opens it: a page link goes to that page (a link to a deleted page says so), a web link opens in your browser. **Alt+click** puts the cursor inside a link so its text can be edited; selecting link text shows the toolbar, where the link can be changed or removed.
- Page links are saved as `<a href="#page=ID" data-pg="ID">`; the doc sanitizer (`cleanH`) now keeps them, and re-saving no longer drops `target`/`rel` on web links. Page links show the page's name as it was when linked.

## Links open in your browser (desktop and mobile app)
- **Terms, Privacy, Report an issue, Docs** and any web link now open in the **system browser** instead of a local copy inside the app. Pages of the website open at the public site (`MOSAIC_SITE` in `config.js`, default `https://zergrjdev.github.io/Mosaic/`), so `legal.html#terms` lands on the right section.
- New app endpoint `POST /__open?url=…` (Qt `AssetServer` and the Rust shell): same-origin check as `/__save`, accepts only `http`, `https` and `mailto` links, refuses everything else. `MOSAIC_OPEN_LOG=<file>` writes the address to a file instead of starting a browser (for tests).
- Android: `platform/android/AndroidManifest.xml` declares `<queries>` for web and mail links (needed on Android 11+).
- Tested: `app.js` bridge, sanitizer and the whole `/link` flow in jsdom (48 checks). **Not tested:** the Qt/C++ and Rust code (no Qt or Rust toolchain was available), the toolbar's page picker (needs a real browser's `execCommand`), and a real browser opening on each platform.

## Editor fixes (whiteboard, docs, notes, text, scrollbars)
- **Whiteboard shapes** are clean by default: new rectangles, ellipses and diamonds have **no fill** and crisp edges. The hand-drawn look is still available as **Sketchy / Very sketchy** in the shape's settings, and **No fill / Solid / Hatch / Cross-hatch** is a real choice (picking a colour turns the fill on). Whiteboard text no longer uses the handwriting font.
- **Docs**: select text and a toolbar appears with bold, italic, underline, strikethrough, code, link, text size, text colour, highlight, clear formatting and **Turn into** (heading, list, to-do, quote, callout, code). It only shows while text is selected; the always-visible row of block types is gone (the `/` menu still inserts every block). Formatting survives pressing Enter in the middle of a block and is kept in the HTML export.
- **Notes can only be created on boards.** Whiteboards and design pages no longer create notes (double-click on a whiteboard adds a text box instead; on a design page it does nothing). Comment cards are unaffected.
- **Text size and colour** now work everywhere: a size box plus A−/A+ (which step from the size you actually see) and a text colour picker with reset. Whiteboards used to force a fixed 21px size, which is why size did nothing there.
- **Scrollbars** are thin and neutral on every platform, instead of Windows' thick grey ones.

## Free AI assistant & MCP plugin (Plugin store, off by default)
- New plugin **Free AI assistant & MCP** in `store-plugins/free-ai-assistant/`. Submit it via Settings → Plugins → Submit a plugin, approve it in the Review queue, then install it from the store. It needs no account and no API key: **Auto** mode uses a local Ollama server if one is running, otherwise the free anonymous Pollinations text service (one small model, about one request per 30 seconds per IP; the plugin paces itself and waits out the limit).
- Chat panel (toolbar **AI** button or the command palette). The assistant can read page names and the open page's text (switch off in settings), and proposes changes (add notes, append doc blocks, add table rows, create pages) that only happen after you press **Apply**.
- **MCP**: connect Streamable HTTP MCP tool servers in the plugin's settings card; every MCP tool call asks first unless you allow read-only tools to run on their own.
- The first message to a cloud service asks you to confirm what will be sent. Custom OpenAI-compatible servers are also supported.

## Plugin store: submit form fixes
- **Submit for review** no longer fails silently: problems are shown (and toasted) under the form, native browser validation popups (invisible in some web views) are off, and database errors are shown in full.
- You can **drop** `manifest.json` and `main.js` anywhere on the page, pick both at once with **Choose files…**, or **paste** the manifest JSON; the id is also read from the code. Drops no longer end up as file cards on the board.

# Mosaic 1.3.1

## Fixes
- Opening a workspace no longer leaves the screen dimmed grey (a stuck fade-in on the side-panel backdrop).
- Docs: the “On this page” list no longer floats over the text on phones using “desktop site”; it only floats beside the page on screens with a mouse.

## Reporting
- New **Report an issue** page (`issues.html`) that opens a pre-filled GitHub issue. It replaces the email contact links on the website, in the app, and in the Terms and Privacy text.

# Mosaic 1.3

## Plugin store (new)
- **Settings → Plugins → Plugin store**: browse approved plugins, install, update and uninstall. Each install shows the permissions and the servers the plugin can contact, with a clear warning. Installed copies are verified against the approved **SHA-256** on install and every start; an edited copy is refused.
- **Anyone with an account can submit a plugin** (guests can browse and install). Submissions start *pending* and are visible only to their author and to reviewers. The form validates the manifest and code, checks the id matches, and shows the automatic scan reviewers will see. Authors follow status and reviewer notes under **My submissions**.
- **Review queue** for the owner and anyone with **Dev tools**: code viewer with flagged lines, an automatic scan (network calls outside `api.fetch`, account/session access, `eval`, direct storage, HTML injection…), the plugin API used, approve / reject / remove with a required reason, and an audit-log entry. Approving needs a tick for "I have read the code".
- Submitted code can never be edited (database trigger), only replaced by a new version. Ids cannot be taken over by someone else.
- **The AI assistant & MCP plugin is no longer built in.** Its Settings tab and bundled folder are gone; it now lives in `store-plugins/ai-assistant/` and is published through the store (`setup/seed-ai-assistant.sql`, or submit and approve it yourself). Wording on About, the home page, the footers and the legal page was updated to match.
- Setup: run `setup/plugin-store.sql` once in the central Supabase.

## Docs
- New **Docs** link in the website navigation and footer, and a **Docs** button in Settings → Plugins (opens inside the app, no website pages). `docs.html` is generated from `PLUGINS.md` (`setup/build-docs.py`) and covers the manifest, permissions, the full plugin API, network rules, writing good plugins, publishing and what reviewers check.

## Clear a Supabase
- **Settings → Storage → Clear…** on each Supabase connection wipes the projects **you own** that are stored there (boards, comments, files) and removes them from your account. Pick which ones, confirm by typing the project id. Projects owned by other people (for example the owner using your Supabase as extra storage) are never offered and never touched.

## Security notes
- Store plugins load from `blob:` URLs, so `script-src` now contains `blob:` (in `app.html`, `_headers` and `src/AssetServer.cpp`).
- Plugins are trusted code. Review is the control; read the code before approving.
- Fixed: the editor defines a global `open()` that shadows `window.open`; the new code uses link clicks instead.

# Mosaic 1.2.1 (second round)

## Guest mode (no account, no internet needed)
- **Continue without an account** on the sign-in screen (for Home and for on-device projects). Guests get a local-only Home, can create, open, rename and delete projects, use Settings and the AI plugin, and make **no** account or Supabase calls at all. Terms are accepted once and remembered on the device.
- Cloud project links still ask guests to sign in. "Sign in or create account" in the menu leaves guest mode; projects made as a guest stay on the device and can be moved to the cloud later (**Move to cloud…**).
- The read-only "public project" banner no longer links to the website; it returns to Discover inside the workspace.

## AI and MCP: any https server
- The Content-Security-Policy now allows **any https host** (plus `http://127.0.0.1` / `localhost`), in `app.html`, `_headers` and `src/AssetServer.cpp`. Plain http to other machines stays blocked.
- To keep that opt-in, a plugin must be allowed to use a server: the built-in provider list needs no approval, any other https server (custom provider, remote Ollama, any MCP server) asks the user **once** and is remembered. Settings → AI & MCP lists approved servers with **Revoke**. New plugin API: `api.network.request / isAllowed / approved / revoke` and the manifest flag `userHosts`.
- **Trade-off, in plain words:** the CSP no longer limits where a script on the page can send data. If you prefer the old behaviour, put the host list back in `connect-src` in those three files.

## Comment threads
Replies, **resolve / reopen**, edit your own comments, **@mentions** (type @ for suggestions; people are notified in the bell), emoji **reactions**, delete a thread together with its replies, filter Open / Resolved / All, and an **All comments** panel (sidebar "Comments (n)", or Ctrl+Shift+P) listing every thread on the project with a jump to the item. Resolved threads stop counting on the item badge. Old comments keep working (extra fields are optional).

## Live cursors and presence
Smooth cursors that fade when idle; a coloured outline and name tag on what other people have **selected**; **cursor chat** (press `/` on a board, others see your message for 6 seconds); **follow** a person's view (zoom and position, across pages) and stop by moving the canvas; a **people panel** (click "N people here"). Incoming cursor data is validated before use.

## Tests that were run for this release
Integration tests (real `app.html` in jsdom with a stubbed backend): sign-in/password reveal, Home header, local project create/open/delete, Discover (load/search/sort/error), owner delete wipe vs keep, guest mode with zero network calls, compression round-trip, palette/F11/focus mode, settings tabs, comment threads, live cursors. Plugin tests against mock OpenAI-style, Claude-style and MCP servers. Not tested: the Qt/QML code (could not be compiled here) and real third-party servers.

# Mosaic 1.2 (first round)

## Workspace
- **Home / Discover repaired.** Home and Discover now sit next to the logo (the header spacer was pushing them to the middle). Both are **inside the workspace**: Discover is rebuilt in the workspace UI (search, sort, refresh, skeleton + error states, "Your public projects" with Unpublish) and never opens the website pages. In the app, there is no link to the website at all; the web build keeps a "Website" item in the account menu.
- **Page delete button.** The tiny "×" is now a 32 px button (44 px on touch) with a hover/focus state. Deleting shows an **Undo** toast; pages still go to the Trash.
- **Show-password button** (eye icon) on every password field: sign in, sign up, change password, Supabase keys, webhooks, AI keys. Auto-hides again after 30 s or when you leave the field.
- **Command palette** (Ctrl+Shift+P): every action, every page, every settings tab, plus commands added by plugins.
- **F11 full screen** (browser and desktop app) and **Shift+F11 focus mode** (hides toolbars; Esc returns). Buttons in the sidebar and on Home. Desktop app: optional *Start in full screen* and *Remember window size and position*.
- Works **offline** with a cached sign-in so on-device projects still open.

## Projects and storage
- **Local-only projects** ("This device only"): never touch Supabase (no rows, no files, no sharing, not even the project name goes to your account). Create from Home, set as default in Settings → Storage, convert either way from the project card (**Move to cloud…** / **Make local-only…**).
- **Delete with an optional Supabase wipe** (owners only): *Delete everywhere* wipes rows, comments and files from Supabase; *Remove from my account only* keeps the data. Type DELETE to confirm; default is configurable. Local projects delete from the device.
- **Compression.** Project data on the device is LZ-compressed (a 63 KB test project became 5 KB; restore points too, and 12 are kept instead of 8). Text-like attachments are gzipped before storing or uploading, `.mosaic` compressed backups (restores like `.json`), ZIP exports deflate JSON/SVG. Settings → Performance shows usage per project, "Compress now" and "Delete restore points".
- Safer loading: if stored data cannot be read it is kept as `mosaic:<id>:damaged` instead of being overwritten.
- Attached files now save through the app's native Save dialog (the old known limit).

## Performance
- Cloud polling drops to about once a minute while live updates are connected and stops while the tab is hidden.
- Image import size and JPEG quality are settings.

## AI assistant & MCP (optional plugin, off by default)
Ollama, Claude, ChatGPT, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI and any OpenAI-compatible server; MCP tool servers over Streamable HTTP; streaming chat panel; built-in project tools with an Allow/Deny card for reads (cloud) and every change. See `PLUGINS.md`.
Plugin API additions: `network` (+ manifest `hosts`), `ui.panel`, `ui.commands`, `project.pages/pageText/search/addPage/appendDoc`.

## Things you must do / know
- The Content-Security-Policy `connect-src` was widened for the AI hosts in **three** places: `app.html`, `_headers`, `src/AssetServer.cpp`. Redeploy all of them.
- `legal.html`, `about.html` and the footers said "no AI inside Mosaic". They now say AI is opt-in. **Please read the legal wording yourself.**
- The native changes (`/__window`, QML window state) could not be compiled in the environment that made this release. Build and try F11 on your Linux machine first.
- Ollama needs `OLLAMA_ORIGINS` to include the app's address (`http://127.0.0.1:38417`); MCP servers need CORS and the `Mcp-Session-Id` header exposed.
