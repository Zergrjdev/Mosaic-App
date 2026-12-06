# Tests that drive the real Qt app

These start nothing themselves: they connect to a running Mosaic (Qt) app through QtWebEngine's DevTools port, so they test the same
web view that Windows and Linux users get. Playwright cannot attach to QtWebEngine, so `cdp.py` is a tiny DevTools client.

```sh
# 1. build the app (see the main README), then run it headless with test hooks
export QT_QPA_PLATFORM=xcb DISPLAY=:99 QTWEBENGINE_REMOTE_DEBUGGING=9222 QTWEBENGINE_CHROMIUM_FLAGS='--no-sandbox --disable-gpu'
export MOSAIC_AUTOSAVE_DIR=/tmp/saves          # "Save as" writes here instead of showing a dialog
export MOSAIC_OPEN_LOG=/tmp/open.log           # opened links are appended here instead of starting a browser
export MOSAIC_PICK_FILES='/tmp/pic.png|/tmp/notes.json'   # "Choose file" answers with these instead of showing a dialog
Xvfb :99 -screen 0 1400x900x24 & ./build/Mosaic &

# 2. run a test (pip install websockets)
python3 test_basics.py          # required-field message, links, rename, dialogs, PDF save, /link
python3 test_drag_and_drop.py   # sidebar page / tool palette -> board
python3 test_doc_links.py       # add, auto-create, click and double-click links in a doc
python3 test_file_picker.py     # <input type=file> and Add image
```
`test_basics.py` expects a first run (it clears the app's stored state). The Rust shell can serve the same web app for browser tests:
`cd shell-rs && MOSAIC_AUTOSAVE_DIR=/tmp/saves MOSAIC_OPEN_LOG=/tmp/open.log cargo run --example serve`.
