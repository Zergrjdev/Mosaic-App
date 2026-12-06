//! Loopback HTTP server. Same behaviour and endpoints as the Qt app's AssetServer:
//!   GET  /…                 the embedded web app (strict CSP, same as the site's _headers)
//!   GET  /__app             lets the page detect that it runs inside the app
//!   POST /__save?name=…     "save this file": native Save dialog (the page cannot use <a download>)
//!   GET/POST /__window      full screen and remembered window state
//!   GET  /user-plugins/…    plugins the person drops into the plugins folder
use crate::settings::Settings;
use percent_encoding::percent_decode_str;
use rust_embed::RustEmbed;
use serde_json::{json, Value};
use std::{
    fs, io::Read, path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
};
use tiny_http::{Header, Method, Request, Response, Server};

/// The whole web app, compiled into the executable. Nothing has to be installed next to it.
#[derive(RustEmbed)]
#[folder = "../web/"]
struct Web;

/// Bytes of one embedded web file (used for the window icon).
pub fn asset(path: &str) -> Option<Vec<u8>> { Web::get(path).map(|f| f.data.into_owned()) }

pub const CSP: &str = "default-src 'self'; script-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; \
font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; \
connect-src 'self' https://*.supabase.co wss://*.supabase.co https://discord.com https://discordapp.com https://fonts.googleapis.com http://127.0.0.1:* http://localhost:* https:; \
base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'none'";

const MAX_BODY: u64 = 512 * 1024 * 1024;
const PREFERRED_PORT: u16 = 38417; // same as the Qt app, so the saved sign-in/localStorage origin stays stable

pub struct Shared {
    pub port: u16,
    pub app_version: String,
    pub plugins_dir: PathBuf,
    pub download_dir: PathBuf,
    pub settings: Settings,
    pub fullscreen: AtomicBool,
    /// Set by the window code; asks it to enter/leave full screen. None when there is no window.
    pub on_fullscreen: Mutex<Option<Box<dyn Fn(bool) + Send>>>,
}

/// Tries the preferred port first, then any free one.
pub fn bind() -> Result<(Server, u16), String> {
    bind_on(PREFERRED_PORT)
}
pub fn bind_on(preferred: u16) -> Result<(Server, u16), String> {
    let server = Server::http(("127.0.0.1", preferred))
        .or_else(|_| Server::http(("127.0.0.1", 0)))
        .map_err(|e| e.to_string())?;
    let port = server.server_addr().to_ip().ok_or("no ip address")?.port();
    Ok((server, port))
}

/// Starts answering requests on background threads.
pub fn serve(server: Server, shared: Arc<Shared>) {
    std::thread::spawn(move || {
        for req in server.incoming_requests() {
            let sh = shared.clone();
            std::thread::spawn(move || handle(req, &sh)); // a Save dialog may keep one request open for a while
        }
    });
}

fn header(req: &Request, name: &str) -> Option<String> {
    req.headers().iter().find(|h| h.field.as_str().as_str().eq_ignore_ascii_case(name)).map(|h| h.value.as_str().to_string())
}
fn hdr(name: &str, value: &str) -> Header { Header::from_bytes(name.as_bytes(), value.as_bytes()).unwrap() }

fn respond(req: Request, status: u16, content_type: &str, body: Vec<u8>) {
    let r = Response::from_data(body)
        .with_status_code(status)
        .with_header(hdr("Content-Type", content_type))
        .with_header(hdr("Cache-Control", "no-cache"))
        .with_header(hdr("X-Content-Type-Options", "nosniff"))
        .with_header(hdr("Referrer-Policy", "strict-origin-when-cross-origin"))
        .with_header(hdr("Content-Security-Policy", CSP));
    let _ = req.respond(r); // tiny_http leaves the body out for HEAD requests by itself
}
fn text(req: Request, status: u16, msg: &str) { respond(req, status, "text/plain", msg.as_bytes().to_vec()) }
fn json_resp(req: Request, v: Value) { respond(req, 200, "application/json", v.to_string().into_bytes()) }

pub fn pct_decode(s: &str) -> String { percent_decode_str(s).decode_utf8_lossy().into_owned() }

pub fn query_param(query: &str, key: &str) -> Option<String> {
    query.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
        (pct_decode(k) == key).then(|| pct_decode(v))
    })
}

pub fn safe_file_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or("");
    let cleaned: String = last.chars()
        .map(|c| if (c as u32) < 0x20 || "<>:\"/\\|?*".contains(c) { '_' } else { c })
        .collect();
    let n: String = cleaned.trim().chars().take(120).collect();
    if n.is_empty() { "mosaic-export".into() } else { n }
}

pub fn content_type_for(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "webmanifest" => "application/json; charset=utf-8",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "svg" => "image/svg+xml",
        "woff2" => "font/woff2",
        "webp" => "image/webp",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// Must come from our own page: right Origin and a custom header, which other websites cannot add
/// without a CORS preflight that this server never answers.
fn from_our_page(req: &Request, port: u16) -> bool {
    let origin = header(req, "origin").unwrap_or_default();
    header(req, "x-mosaic").as_deref() == Some("1")
        && (origin == format!("http://127.0.0.1:{port}") || origin == format!("http://localhost:{port}"))
}

fn handle(mut req: Request, sh: &Shared) {
    // Only answer requests addressed to the loopback origin (blocks DNS-rebinding tricks).
    let host = header(&req, "host").unwrap_or_default().to_lowercase();
    if host != format!("127.0.0.1:{}", sh.port) && host != format!("localhost:{}", sh.port) {
        return text(req, 403, "Forbidden");
    }
    let method = req.method().clone();
    let url = req.url().to_string();
    if std::env::var_os("MOSAIC_LOG").is_some() { eprintln!("[mosaic] {method} {url}"); }
    let (path_q, _) = url.split_once('#').unwrap_or((url.as_str(), ""));
    let (raw_path, query) = path_q.split_once('?').unwrap_or((path_q, ""));

    if method == Method::Post && raw_path == "/__save" {
        return handle_save(req, sh, query);
    }
    if method == Method::Post && raw_path == "/__pick" {
        return handle_pick(req, sh, query);
    }
    if method == Method::Post && raw_path == "/__open" {
        return handle_open(req, sh, query);
    }
    if raw_path == "/__window" {
        return handle_window(req, sh, &method, query);
    }
    if method != Method::Get && method != Method::Head {
        // drain nothing: the body of a rejected request is never read
        let _ = req.as_reader().read(&mut [0u8; 0]);
        return text(req, 405, "Method not allowed");
    }
    if raw_path == "/__app" {
        return json_resp(req, json!({"app": true, "version": sh.app_version, "pluginsDir": sh.plugins_dir.to_string_lossy()}));
    }
    if let Some(rel) = raw_path.strip_prefix("/user-plugins/") {
        return handle_plugins(req, &sh.plugins_dir, &pct_decode(rel));
    }

    let mut path = pct_decode(raw_path);
    if path.is_empty() || path == "/" { path = "/index.html".into(); }
    if path.contains("..") || path.contains('\\') || !path.starts_with('/') {
        return text(req, 400, "Bad request");
    }
    match Web::get(&path[1..]) {
        Some(f) => respond(req, 200, content_type_for(&path), f.data.into_owned()),
        None => text(req, 404, "Not found"),
    }
}

fn handle_plugins(req: Request, dir: &Path, rel: &str) {
    if rel == "index.json" { // every sub-folder that has a valid manifest.json
        let mut names: Vec<String> = fs::read_dir(dir).map(|rd| rd.flatten()
            .filter(|e| e.path().is_dir())
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| !n.starts_with('.')).collect()).unwrap_or_default();
        names.sort();
        let mut list = Vec::new();
        for d in names {
            let Ok(t) = fs::read_to_string(dir.join(&d).join("manifest.json")) else { continue };
            let Ok(mut m) = serde_json::from_str::<Value>(&t) else { continue };
            let entry = m.get("entry").and_then(Value::as_str).unwrap_or("").to_string();
            if !m.is_object() || entry.is_empty() || entry.contains("..") || entry.starts_with('/') { continue; }
            m["entry"] = json!(format!("{d}/{entry}"));
            list.push(m);
        }
        return json_resp(req, Value::Array(list));
    }
    const OK: [&str; 7] = ["js", "json", "css", "png", "svg", "txt", "md"];
    let ext_ok = rel.rsplit_once('.').map(|(_, e)| OK.contains(&e.to_ascii_lowercase().as_str())).unwrap_or(false);
    let segs_ok = !rel.is_empty() && rel.split('/').all(|s| !s.is_empty() && !s.starts_with('.') && !s.contains('\\'));
    match (ext_ok && segs_ok).then(|| fs::read(dir.join(rel)).ok()).flatten() {
        Some(bytes) => respond(req, 200, content_type_for(rel), bytes),
        None => text(req, 404, "Not found"),
    }
}

fn handle_window(req: Request, sh: &Shared, method: &Method, query: &str) {
    if header(&req, "x-mosaic").as_deref() != Some("1") { return text(req, 403, "Forbidden"); }
    if *method == Method::Get {
        return json_resp(req, json!({
            "fullscreen": sh.fullscreen.load(Ordering::Relaxed),
            "startFullscreen": sh.settings.start_full_screen(),
            "remember": sh.settings.remember(),
        }));
    }
    if *method != Method::Post { return text(req, 405, "Forbidden"); }
    if !from_our_page(&req, sh.port) { return text(req, 403, "Forbidden"); }
    let on = query_param(query, "v").as_deref() == Some("1");
    match query_param(query, "cmd").as_deref() {
        Some("fullscreen") => {
            if let Some(f) = sh.on_fullscreen.lock().unwrap().as_ref() { f(on); }
            sh.fullscreen.store(on, Ordering::Relaxed);
        }
        Some("startFullscreen") => sh.settings.set_bool("startFullScreen", on),
        Some("remember") => sh.settings.set_bool("remember", on),
        _ => return text(req, 400, "Unknown command"),
    }
    text(req, 200, "ok")
}

/// File extensions for an `<input accept="…">` value: ".png", "image/*", "application/json" and so on.
pub fn accept_extensions(accept: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for t in accept.split(',') {
        let t = t.trim().to_ascii_lowercase();
        let add: Vec<&str> = if let Some(e) = t.strip_prefix('.') {
            if !e.is_empty() && e.len() <= 10 && e.chars().all(|c| c.is_ascii_alphanumeric()) { vec![e] } else { vec![] }
        } else {
            match t.as_str() {
                "image/*" => vec!["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "ico", "tif", "tiff", "heic"],
                "video/*" => vec!["mp4", "webm", "mov", "mkv", "avi", "m4v"],
                "audio/*" => vec!["mp3", "wav", "ogg", "m4a", "flac", "aac"],
                "text/*" => vec!["txt", "md", "csv", "html", "css", "js", "json", "xml"],
                "image/png" => vec!["png"], "image/jpeg" => vec!["jpg", "jpeg"], "image/gif" => vec!["gif"],
                "image/webp" => vec!["webp"], "image/svg+xml" => vec!["svg"],
                "application/json" => vec!["json"], "application/pdf" => vec!["pdf"], "application/zip" => vec!["zip"],
                "text/plain" => vec!["txt"], "text/csv" => vec!["csv"], "text/markdown" => vec!["md"], "text/html" => vec!["html", "htm"],
                _ => vec![],
            }
        };
        for e in add { if !out.iter().any(|x| x == e) { out.push(e.to_string()); } }
    }
    out
}

/// A file's type from its name, so the page can tell images from other files.
pub fn mime_for(name: &str) -> &'static str {
    match name.rsplit('.').next().map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("png") => "image/png", Some("jpg") | Some("jpeg") => "image/jpeg", Some("gif") => "image/gif",
        Some("webp") => "image/webp", Some("svg") => "image/svg+xml", Some("bmp") => "image/bmp", Some("avif") => "image/avif",
        Some("ico") => "image/x-icon", Some("json") => "application/json", Some("pdf") => "application/pdf",
        Some("zip") => "application/zip", Some("txt") => "text/plain", Some("md") => "text/markdown", Some("csv") => "text/csv",
        Some("html") | Some("htm") => "text/html", Some("css") => "text/css", Some("js") => "text/javascript",
        Some("mp4") => "video/mp4", Some("webm") => "video/webm", Some("mp3") => "audio/mpeg", Some("wav") => "audio/wav",
        _ => "application/octet-stream",
    }
}

pub fn base64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

const MAX_PICK: u64 = 200 * 1024 * 1024;

/// POST /__pick?accept=…&multiple=1  lets the page choose files with a native Open dialog (the web view shows none).
/// Answers a JSON list of { name, type, data (base64) }, or 409 when the person cancels.
fn handle_pick(req: Request, sh: &Shared, query: &str) {
    if !from_our_page(&req, sh.port) { return text(req, 403, "Forbidden"); }
    let multiple = query_param(query, "multiple").as_deref() == Some("1");
    let exts = accept_extensions(&query_param(query, "accept").unwrap_or_default());
    // Automation / testing: answer with these files (separated by |) instead of asking.
    let paths: Vec<std::path::PathBuf> = if let Some(list) = std::env::var("MOSAIC_PICK_FILES").ok().filter(|l| !l.is_empty()) {
        list.split('|').filter(|p| !p.is_empty()).map(std::path::PathBuf::from).collect()
    } else {
        let mut d = rfd::FileDialog::new().set_title("Choose file").set_directory(&sh.download_dir);
        if !exts.is_empty() { d = d.add_filter("Supported files", &exts); }
        if multiple { d.pick_files().unwrap_or_default() } else { d.pick_file().into_iter().collect() }
    };
    if paths.is_empty() { return text(req, 409, "cancelled"); }
    let (mut total, mut out) = (0u64, Vec::new());
    for p in paths {
        let Ok(data) = fs::read(&p) else { return text(req, 500, "failed") };
        total += data.len() as u64;
        if total > MAX_PICK { return text(req, 413, "Too large"); }
        let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        out.push(serde_json::json!({ "type": mime_for(&name), "name": name, "data": base64(&data) }));
    }
    json_resp(req, Value::Array(out))
}

/// Only web links and mail links may be handed to the system browser.
pub fn openable_url(raw: &str) -> Option<String> {
    let t = raw.trim();
    if t.is_empty() || t.len() > 4096 || t.chars().any(|c| c.is_control() || c.is_whitespace()) { return None; }
    let lower = t.to_ascii_lowercase();
    let web = lower.strip_prefix("https://").or_else(|| lower.strip_prefix("http://"));
    if let Some(rest) = web {
        let host = rest.split(|c| c == '/' || c == '?' || c == '#').next().unwrap_or("");
        return (!host.is_empty() && !host.starts_with('@')).then(|| t.to_string());
    }
    lower.strip_prefix("mailto:").filter(|r| !r.is_empty()).map(|_| t.to_string())
}

/// POST /__open?url=…  opens a link in the system browser (Terms, Privacy, Docs, links inside docs).
fn handle_open(req: Request, sh: &Shared, query: &str) {
    if !from_our_page(&req, sh.port) { return text(req, 403, "Forbidden"); }
    let Some(url) = query_param(query, "url").and_then(|u| openable_url(&u)) else { return text(req, 400, "Not a web link") };
    // Automation / testing: write the address to a file instead of starting a browser.
    if let Some(log) = std::env::var_os("MOSAIC_OPEN_LOG").filter(|p| !p.is_empty()) {
        use std::io::Write;
        let ok = fs::OpenOptions::new().create(true).append(true).open(log).and_then(|mut f| writeln!(f, "{url}")).is_ok();
        return text(req, if ok { 200 } else { 500 }, if ok { "opened" } else { "failed" });
    }
    let ok = opener::open(&url).is_ok();
    text(req, if ok { 200 } else { 500 }, if ok { "opened" } else { "failed" })
}

fn handle_save(mut req: Request, sh: &Shared, query: &str) {
    if !from_our_page(&req, sh.port) { return text(req, 403, "Forbidden"); }
    let name = safe_file_name(&query_param(query, "name").unwrap_or_default());
    if req.body_length().map(|n| n as u64 > MAX_BODY).unwrap_or(false) { return text(req, 413, "Too large"); }
    let mut body = Vec::new();
    if req.as_reader().take(MAX_BODY + 1).read_to_end(&mut body).is_err() || body.len() as u64 > MAX_BODY {
        return text(req, 413, "Too large");
    }

    // Automation / testing: save straight into a folder instead of asking.
    if let Some(dir) = std::env::var_os("MOSAIC_AUTOSAVE_DIR").filter(|d| !d.is_empty()) {
        let ok = fs::create_dir_all(&dir).and_then(|_| fs::write(Path::new(&dir).join(&name), &body)).is_ok();
        return text(req, if ok { 200 } else { 500 }, if ok { "saved" } else { "failed" });
    }
    let picked = rfd::FileDialog::new().set_title("Save export")
        .set_directory(&sh.download_dir).set_file_name(&name).save_file();
    match picked {
        None => text(req, 409, "cancelled"),
        Some(p) => {
            let ok = fs::write(p, &body).is_ok();
            text(req, if ok { 200 } else { 500 }, if ok { "saved" } else { "failed" })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn file_names_are_made_safe() {
        assert_eq!(safe_file_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_file_name("a<b>:c|d?.png"), "a_b__c_d_.png");
        assert_eq!(safe_file_name("  "), "mosaic-export");
        assert_eq!(safe_file_name("C:\\x\\y.txt"), "y.txt");
        assert_eq!(safe_file_name(&"a".repeat(300)).len(), 120);
    }
    #[test]
    fn pick_helpers() {
        assert_eq!(accept_extensions("image/*,.json"), ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "ico", "tif", "tiff", "heic", "json"]);
        assert_eq!(accept_extensions(".PNG, .png ,application/pdf"), ["png", "pdf"]);
        assert!(accept_extensions("").is_empty() && accept_extensions("nonsense/type,.bad name,.").is_empty());
        assert_eq!(mime_for("A.JPG"), "image/jpeg");
        assert_eq!(mime_for("backup.json"), "application/json");
        assert_eq!(mime_for("noext"), "application/octet-stream");
        assert_eq!((base64(b""), base64(b"f"), base64(b"fo"), base64(b"foo"), base64(b"foob")), ("".to_string(), "Zg==".to_string(), "Zm8=".to_string(), "Zm9v".to_string(), "Zm9vYg==".to_string()));
    }
    #[test]
    fn only_web_and_mail_links_open() {
        assert_eq!(openable_url("https://example.com/a?b=c#d").as_deref(), Some("https://example.com/a?b=c#d"));
        assert_eq!(openable_url("HTTP://localhost:3000").as_deref(), Some("HTTP://localhost:3000"));
        assert_eq!(openable_url("mailto:a@b.co").as_deref(), Some("mailto:a@b.co"));
        for bad in ["", "file:///etc/passwd", "javascript:alert(1)", "https://", "https:///x", "data:text/html,hi", "ftp://x.org", "https://a b.com", "calc.exe", "mailto:"] {
            assert_eq!(openable_url(bad), None, "{bad}");
        }
    }
    #[test]
    fn query_and_types() {
        assert_eq!(query_param("name=my%20file.png&v=1", "name").as_deref(), Some("my file.png"));
        assert_eq!(query_param("cmd=fullscreen", "v"), None);
        assert_eq!(content_type_for("/a/b.WOFF2"), "font/woff2");
        assert_eq!(content_type_for("/x.unknown"), "application/octet-stream");
    }
}
