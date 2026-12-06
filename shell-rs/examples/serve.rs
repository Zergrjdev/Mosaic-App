//! Serves the embedded web app exactly like the desktop shell does, without opening a window.
//! For browser tests:  MOSAIC_AUTOSAVE_DIR=/tmp/saves MOSAIC_OPEN_LOG=/tmp/open.log cargo run --example serve
//! (saves go to that folder and opened links are appended to that file instead of showing a dialog or starting a browser).
use mosaic_shell::{server, settings::Settings};
use std::{fs, path::PathBuf, sync::{atomic::AtomicBool, Arc, Mutex}};

fn main() {
    let (srv, port) = server::bind_on(38417).expect("port 38417 is busy");
    let dir = PathBuf::from(std::env::var("MOSAIC_TEST_DIR").unwrap_or_else(|_| "/tmp/mosaic-serve".into()));
    fs::create_dir_all(dir.join("plugins")).unwrap();
    let sh = Arc::new(server::Shared {
        port, app_version: "test".into(), plugins_dir: dir.join("plugins"), download_dir: dir.clone(),
        settings: Settings::load(dir.join("settings.json")),
        fullscreen: AtomicBool::new(false), on_fullscreen: Mutex::new(None),
    });
    server::serve(srv, sh);
    println!("serving the Mosaic web app on http://127.0.0.1:{port}/app.html");
    loop { std::thread::park(); }
}
