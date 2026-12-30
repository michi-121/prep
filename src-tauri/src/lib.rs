//! Prep: tray, global hotkey, the two windows, and every command the UI
//! may call. The UI is local-only; nothing here loads remote content.

mod ask;
mod chat;
mod claude;
mod db;
mod dragout;
mod export;
mod extract;
mod history;
mod imports;
mod imports_app;
mod materials;
mod old_extension;
mod packs;
mod print;
mod progress;
mod runner;
mod runs;
mod settings;
mod share;
mod site;
mod tabs;
mod taskicon;
mod titlebar;
mod tree;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{Map, Value as Json};
use tauri::image::Image;
use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, DragDropEvent, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, State, Url, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;

use chat::{Chats, Which};
use materials::{Material, Materials};
use packs::{NewPack, PackEntry};
use runner::{Current, Runner};
use settings::{OverlayPref, Settings};

const MAIN: &str = "main";
const OVERLAY: &str = "overlay";
/// Passed to ourselves by the login item, so a login start stays in the tray.
const AUTOSTART_FLAG: &str = "--hidden";
const DOWNLOAD_PAGE: &str = "https://github.com/michi-121/prep/releases/latest";
const LATEST_RELEASE: &str = "https://api.github.com/repos/michi-121/prep/releases/latest";
/// The recent releases, for the notes of every version an update skips over.
const RECENT_RELEASES: &str = "https://api.github.com/repos/michi-121/prep/releases?per_page=20";
/// What a link in the UI may open in the default browser: a host, and the
/// path it has to be at or under ("" for the whole site). Everything else is
/// refused, and the webviews themselves never navigate away from the app.
const LINKS: &[(&str, &str)] = &[("claude.com", ""), ("github.com", "/michi-121/prep")];
/// The Vite server's port: also in vite.config.ts and tauri.conf.json.
const DEV_PORT: u16 = 1450;

struct AppState {
    settings: Mutex<Settings>,
    /// Whether the overlay is meant to be up (it can still be visible while
    /// it plays its exit), and a counter that tells one open or close from
    /// the next.
    overlay_open: AtomicBool,
    overlay_gen: AtomicU64,
    /// When the overlay was last opened, so a focus blip right after it
    /// appears isn't taken for a click elsewhere (see [`OVERLAY_BLUR_GRACE`]).
    overlay_opened_at: Mutex<Option<Instant>>,
    /// The overlay page's height and the zoom it is shown at.
    overlay_geom: Mutex<OverlayGeom>,
    hide_on_blur: AtomicBool,
    topmost_watch: Arc<AtomicBool>,
    /// Held while pack folders, their rows or the packs folder setting
    /// change, so a rescan never sees half of a change.
    packs_lock: Mutex<()>,
    /// Files for the next new pack, in New pack and in the overlay's Drop
    /// mode: two lists, so one never takes the other's files.
    materials: Mutex<Materials>,
    overlay_materials: Mutex<Materials>,
    /// Folders and ZIP files dropped on New pack, to choose files from.
    tree: Mutex<tree::Tree>,
    /// Makes the PDFs.
    printer: print::Printer,
    /// Makes the packs, one after another.
    runner: Runner,
    /// Answers questions about packs, also while it does.
    chats: Chats,
    /// "Making … · 3/5" in the tray menu, while a run is going.
    tray_run: Mutex<Option<MenuItem<Wry>>>,
    http: reqwest::Client,
}

// ---- windows ----------------------------------------------------------------

/// WebView2 options for every window, the same for all of them: they share one
/// WebView2 environment, which refuses windows asking for different options.
/// wry's defaults, plus WebView2's occlusion throttling turned off: a panel
/// shown over the main window was taken for covered and froze on the first
/// frame of its entrance. Hidden windows are still throttled. No
/// component downloads either (ad filter, speech recognition, some 40 MB per
/// app): these windows show only the app's own pages. Unused off Windows.
const BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-component-update";

/// The app's own pages only. In dev that is the Vite server; in a build it is
/// Tauri's asset protocol (tauri://localhost on macOS, http(s)://tauri.localhost
/// on Windows).
fn is_app_url(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => true,
        "http" | "https" => match url.host_str() {
            Some("tauri.localhost") => true,
            Some("localhost") => cfg!(debug_assertions) && url.port() == Some(DEV_PORT),
            _ => false,
        },
        _ => false,
    }
}

// Both windows keep Tauri's own drag-drop handling: dropped course materials
// reach Rust as paths (materials_drag), and no command takes one from a page.

fn build_main(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
        .title("Prep")
        .inner_size(1080.0, 780.0)
        .min_inner_size(720.0, 520.0)
        .center()
        .visible(false)
        .additional_browser_args(BROWSER_ARGS)
        .on_navigation(|url| is_app_url(url))
        // No popups: window.open and target=_blank open nothing.
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build()
}

fn build_overlay(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    WebviewWindowBuilder::new(app, OVERLAY, WebviewUrl::App("overlay.html".into()))
        .title("Prep overlay")
        .inner_size(OVERLAY_W, OVERLAY_H)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .center()
        .visible(false)
        .additional_browser_args(BROWSER_ARGS)
        .on_navigation(|url| is_app_url(url))
        // No popups: window.open and target=_blank open nothing.
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build()
}

/// The hidden window a guide is printed from (print.rs), as wide as A4.
fn build_print(app: &AppHandle, label: &str) -> tauri::Result<WebviewWindow> {
    WebviewWindowBuilder::new(app, label, WebviewUrl::App("print.html".into()))
        .title("Prep")
        .inner_size(794.0, 1123.0)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .additional_browser_args(BROWSER_ARGS)
        .on_navigation(|url| is_app_url(url))
        // No popups: window.open and target=_blank open nothing.
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build()
}

fn show_main(app: &AppHandle) {
    // For tests beside someone who is using the computer.
    #[cfg(debug_assertions)]
    if std::env::var_os("PREP_DEV_HIDDEN").is_some() {
        return;
    }
    if let Some(win) = app.get_webview_window(MAIN) {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

// ---- the overlay's size ------------------------------------------------------
//
// The page is laid out OVERLAY_W CSS px wide and tells Rust how tall its
// content is (overlay_fit). The window is that content times a zoom that
// follows the screen it opens on, so the panel takes about the same share of
// a laptop and of a big monitor, and it is never shorter than its content:
// when the content would not fit the screen at that zoom, the zoom gives way.
// The webview is zoomed by the same factor, so text, buttons and answers all
// grow together.

/// The overlay page's width in CSS px (the panel plus the 6 px round it).
const OVERLAY_W: f64 = 480.0;
/// Its height until the page has measured itself.
const OVERLAY_H: f64 = 400.0;
/// Usable screen height (logical px) at which the overlay is shown at 1:1.
const OVERLAY_BASE_SCREEN_H: f64 = 820.0;
/// Share of the usable screen the overlay may take at most.
const OVERLAY_MAX_SHARE: f64 = 0.9;
/// Below this the text gets too small to read; past it the panel scrolls.
const OVERLAY_MIN_ZOOM: f64 = 0.7;

#[derive(Debug, Clone, Copy)]
struct OverlayGeom {
    /// The page's content height in CSS px.
    content_h: f64,
    /// The zoom the webview was last set to.
    zoom: f64,
}

/// Settings > overlay size, as a factor on the screen's own zoom.
fn size_factor(size: &str) -> f64 {
    match size {
        "small" => 0.85,
        "large" => 1.2,
        _ => 1.0,
    }
}

/// Zoom and logical window size for content `content_h` CSS px tall on a
/// usable screen area of `area_w` x `area_h` logical px.
fn overlay_layout(area_w: f64, area_h: f64, factor: f64, content_h: f64) -> (f64, f64, f64) {
    let auto = (area_h / OVERLAY_BASE_SCREEN_H).clamp(1.0, 1.5);
    let fits = (area_h * OVERLAY_MAX_SHARE / content_h).min(area_w * OVERLAY_MAX_SHARE / OVERLAY_W);
    let zoom = (auto * factor).min(fits).max(OVERLAY_MIN_ZOOM);
    // Two decimals, so a pixel more of content does not re-zoom the page.
    let zoom = (zoom * 100.0).floor() / 100.0;
    (zoom, OVERLAY_W * zoom, (content_h * zoom).min(area_h))
}

fn monitor_under_cursor(app: &AppHandle) -> Option<Monitor> {
    app.cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
}

/// Size the overlay for its content on the screen it is on, or, with
/// `place`, move it to the screen under the mouse and centre it there. Without
/// `place` the top edge stays where it is (the header never jumps) unless
/// the window would run off the bottom of the screen.
fn fit_overlay(app: &AppHandle, win: &WebviewWindow, place: bool) {
    let monitor = if place { monitor_under_cursor(app) } else { None }
        .or_else(|| win.current_monitor().ok().flatten())
        .or_else(|| win.primary_monitor().ok().flatten());
    let Some(m) = monitor else { return };
    let state = app.state::<AppState>();
    let factor = size_factor(&state.settings.lock().unwrap().overlay_size);
    let work = m.work_area();
    let scale = m.scale_factor();
    let (ax, ay) = (work.position.x, work.position.y);
    let (aw, ah) = (work.size.width as i32, work.size.height as i32);

    let mut geom = state.overlay_geom.lock().unwrap();
    let (zoom, w, h) = overlay_layout(aw as f64 / scale, ah as f64 / scale, factor, geom.content_h);
    if place {
        // Onto that screen first: a screen with another scale factor rescales
        // the window as it arrives, and the size below must come after that.
        let _ = win.set_position(PhysicalPosition::new(ax, ay));
    }
    if (zoom - geom.zoom).abs() > f64::EPSILON {
        if win.set_zoom(zoom).is_ok() {
            geom.zoom = zoom;
        }
    }
    drop(geom);
    // Rounded up, so the page is never a fraction of a pixel short.
    let (pw, ph) = ((w * scale).round() as i32, (h * scale).ceil() as i32);
    let _ = win.set_size(PhysicalSize::new(pw as u32, ph as u32));

    let (x, y) = if place {
        // A little above centre reads as "in front of you" rather than "in the way".
        (ax + (aw - pw) / 2, ay + (ah - ph) * 2 / 5)
    } else {
        let Ok(at) = win.outer_position() else { return };
        (at.x, at.y.min(ay + ah - ph).max(ay))
    };
    let _ = win.set_position(PhysicalPosition::new(x, y));
}

// The overlay animates in and out in the page. Closing tells the page to
// play its exit, and the window is hidden only once the panel is gone, so
// the frame the next show starts from is empty: a window shown with its old
// frame, then animated from nothing, is what flickered.

/// Longest the page may take to answer "overlay-close" before the window is
/// hidden anyway.
const OVERLAY_CLOSE_GRACE: Duration = Duration::from_millis(600);

/// How long after opening a lost focus doesn't count as a click elsewhere.
/// Windows can hand focus back for a moment just after the overlay appears
/// (a fullscreen game taking it back, WebView2 settling), and hiding on that
/// played the exit where the user had asked for the overlay.
const OVERLAY_BLUR_GRACE: Duration = Duration::from_millis(400);

fn open_overlay(app: &AppHandle) {
    let Some(win) = app.get_webview_window(OVERLAY) else { return };
    let state = app.state::<AppState>();
    let gen = state.overlay_gen.fetch_add(1, Ordering::SeqCst) + 1;
    state.overlay_open.store(true, Ordering::SeqCst);
    *state.overlay_opened_at.lock().unwrap() = Some(Instant::now());
    // Still visible means it is mid-exit: turn it around where it stands.
    if !win.is_visible().unwrap_or(false) {
        fit_overlay(app, &win, true);
        let _ = win.show();
        // Once more now it is shown: a hidden window can take a new screen's
        // scale factor only as it appears. The panel is not drawn yet.
        fit_overlay(app, &win, true);
    }
    let _ = win.set_focus();
    let _ = win.emit("overlay-open", gen);
}

fn close_overlay(app: &AppHandle) {
    let state = app.state::<AppState>();
    if !state.overlay_open.swap(false, Ordering::SeqCst) {
        return;
    }
    let gen = state.overlay_gen.fetch_add(1, Ordering::SeqCst) + 1;
    let Some(win) = app.get_webview_window(OVERLAY) else { return };
    let _ = win.emit("overlay-close", gen);
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(OVERLAY_CLOSE_GRACE);
        finish_close(&app, gen);
    });
}

/// Hide the window, unless the overlay was opened again since close `gen`.
fn finish_close(app: &AppHandle, gen: u64) {
    let state = app.state::<AppState>();
    if state.overlay_gen.load(Ordering::SeqCst) == gen && !state.overlay_open.load(Ordering::SeqCst) {
        if let Some(win) = app.get_webview_window(OVERLAY) {
            let _ = win.hide();
        }
    }
}

/// The hotkey: close the overlay only when it is up and in front. Up but not
/// focused (behind a fullscreen app, or focus went elsewhere) brings it
/// forward instead, so the press the user meant as "show it" never closes it.
fn toggle_overlay(app: &AppHandle) {
    let in_front = app
        .get_webview_window(OVERLAY)
        .is_some_and(|w| w.is_focused().unwrap_or(false));
    if app.state::<AppState>().overlay_open.load(Ordering::SeqCst) && in_front {
        close_overlay(app);
    } else {
        open_overlay(app);
    }
}

fn spawn_topmost_watch(app: AppHandle, flag: Arc<AtomicBool>) {
    // Fullscreen apps take HWND_TOPMOST back when they regain focus; asserting
    // it on an interval brings the overlay back on top within a beat.
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(750));
        if flag.load(Ordering::Relaxed) {
            if let Some(win) = app.get_webview_window(OVERLAY) {
                if win.is_visible().unwrap_or(false) {
                    let _ = win.set_always_on_top(true);
                }
            }
        }
    });
}

// ---- tray -------------------------------------------------------------------

/// The tray's menu, with the run going on and Cancel when there is one.
fn tray_menu(app: &AppHandle, run: Option<&MenuItem<Wry>>, unmade: bool) -> tauri::Result<Menu<Wry>> {
    let open = MenuItem::with_id(app, "open", "Open Prep", true, None::<&str>)?;
    let new_pack = MenuItem::with_id(app, "new", "New pack…", true, None::<&str>)?;
    let practise = MenuItem::with_id(app, "practise", "Practise", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let stop = MenuItem::with_id(app, "cancel-run", "Stop for now", true, None::<&str>)?;
    let discard = MenuItem::with_id(app, "discard-run", "Cancel this pack…", true, None::<&str>)?;
    let run_sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let mut items: Vec<&dyn IsMenuItem<Wry>> = vec![&open, &new_pack, &practise, &sep];
    if let Some(run) = run {
        items.push(run);
        items.push(&stop);
        if unmade {
            items.push(&discard);
        }
        items.push(&run_sep);
    }
    items.push(&quit);
    Menu::with_items(app, &items)
}

/// At most `max` characters.
fn shorten(text: &str, max: usize) -> String {
    match text.char_indices().nth(max) {
        Some((cut, _)) => format!("{}…", text[..cut].trim_end()),
        None => text.to_owned(),
    }
}

/// "Recht · 3/5" once Claude has a task list, "Recht" before.
fn run_label(now: &Current) -> String {
    let title = shorten(&now.title, 40);
    match now.progress.position() {
        Some((at, all)) => format!("{title} · {at}/{all}"),
        None => title,
    }
}

/// Show the run going on, or that there is none, in the tray.
fn update_tray_run(app: &AppHandle, now: Option<&Current>) {
    let Some(tray) = app.tray_by_id("tray") else { return };
    let state = app.state::<AppState>();
    let mut item = state.tray_run.lock().unwrap();
    // A single "&" would underline the next letter.
    let text = now.map(|now| format!("Making {}", run_label(now).replace('&', "&&")));
    let shown = match (&text, item.as_ref()) {
        (None, None) => Ok(()),
        (Some(text), Some(item)) => item.set_text(text),
        _ => (|| {
            let next = text.map(|text| MenuItem::with_id(app, "open-run", text, true, None::<&str>)).transpose()?;
            tray.set_menu(Some(tray_menu(app, next.as_ref(), now.is_some_and(|n| n.unmade))?))?;
            *item = next;
            Ok(())
        })(),
    };
    // Windows cuts a longer one off.
    let tip = now.map_or("Prep".into(), |now| shorten(&format!("Prep – {}: {}", run_label(now), now.progress.step), 120));
    if let Err(e) = shown.and_then(|()| tray.set_tooltip(Some(tip))) {
        eprintln!("{e}");
    }
}

/// Quit, after asking when that would stop a run. The main window asks: in a
/// native dialog Enter means its first button, and Esc its second, so one of
/// them would quit.
fn quit(app: &AppHandle) {
    let Some(now) = app.state::<AppState>().runner.current() else { return app.exit(0) };
    show_main(app);
    let _ = app.emit_to(MAIN, "ask-quit", shorten(&now.title, 80));
}

/// The answer to "ask-quit" was yes.
#[tauri::command]
fn quit_app(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    app.exit(0);
    Ok(())
}

/// Stop the run going on, from the tray.
fn cancel_current(app: &AppHandle) {
    let Some(now) = app.state::<AppState>().runner.current() else { return };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = cancel_run(app, now.run_id).await {
            eprintln!("{e}");
        }
    });
}

/// Black and see-through (tray.svg), or white for a dark taskbar.
fn tray_icon(white: bool) -> tauri::Result<Image<'static>> {
    let icon = Image::from_bytes(include_bytes!("../tray.png"))?;
    let mut rgba = icon.rgba().to_vec();
    if white {
        rgba.chunks_exact_mut(4).for_each(|px| px[..3].fill(255));
    }
    Ok(Image::new_owned(rgba, icon.width(), icon.height()))
}

/// Windows has a mode of its own for the taskbar, which can differ from the
/// one for apps. Dark when it doesn't say, as Windows itself.
#[cfg(windows)]
fn dark_taskbar() -> bool {
    windows_registry::CURRENT_USER
        .open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|key| key.get_u32("SystemUsesLightTheme"))
        .map_or(true, |light| light == 0)
}

/// macOS colours a template icon itself.
#[cfg(not(windows))]
fn dark_taskbar() -> bool {
    false
}

/// How often the taskbar's mode is looked at: no window hears of it.
#[cfg(windows)]
const TASKBAR_POLL: Duration = Duration::from_secs(5);

#[cfg(windows)]
fn spawn_taskbar_watch(app: AppHandle) {
    thread::spawn(move || {
        let mut shown = None;
        loop {
            let dark = dark_taskbar();
            if shown != Some(dark) {
                let set = tray_icon(dark).and_then(|icon| match app.tray_by_id("tray") {
                    Some(tray) => tray.set_icon(Some(icon)),
                    None => Ok(()),
                });
                match set {
                    Ok(()) => shown = Some(dark),
                    Err(e) => eprintln!("{e}"),
                }
            }
            thread::sleep(TASKBAR_POLL);
        }
    });
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = tray_menu(app, None, false)?;
    TrayIconBuilder::with_id("tray")
        .icon_templated(tray_icon(dark_taskbar())?)
        .tooltip("Prep")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "new" => navigate_main(app, "/packs/new"),
            "practise" => open_practise(app),
            "open-run" => {
                if let Some(now) = app.state::<AppState>().runner.current() {
                    navigate_main(app, &format!("/packs/{}", now.pack_id));
                }
            }
            "cancel-run" => cancel_current(app),
            // The pack's screen asks first.
            "discard-run" => {
                if let Some(now) = app.state::<AppState>().runner.current() {
                    navigate_main(app, &format!("/packs/{}?cancel=1", now.pack_id));
                }
            }
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// The overlay in its Practise mode, whatever mode it was left in.
fn open_practise(app: &AppHandle) {
    if let Err(e) = change_settings(app, |s| s.with(OverlayPref::OverlayMode("practise".into()))) {
        eprintln!("{e}");
    }
    open_overlay(app);
}

fn navigate_main(app: &AppHandle, route: &str) {
    show_main(app);
    if let Some(win) = app.get_webview_window(MAIN) {
        let _ = win.emit("navigate", route);
    }
}

// ---- hotkey -----------------------------------------------------------------

fn register_hotkey(app: &AppHandle, accelerator: &str) -> Result<(), String> {
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    gs.register(accelerator)
        .map_err(|e| format!("Could not use {accelerator}: {e}"))
}

/// Commands that touch files, settings, runs or updates answer the main
/// window only, so a page in the overlay could not use them even if it were
/// somehow running someone else's script. The overlay gets only what its
/// modes need: a pack's exercises and guide to read, its own list of dropped files and
/// a new pack from them, and ending a run. What Claude is told always comes
/// from the main window.
fn main_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == MAIN {
        Ok(())
    } else {
        Err("Not available in this window.".into())
    }
}

// ---- commands: database -------------------------------------------------------

fn db_conn(app: &AppHandle) -> Arc<Mutex<rusqlite::Connection>> {
    app.state::<db::Db>().0.clone()
}

#[tauri::command]
async fn db_select(app: AppHandle, sql: String, params: Vec<Json>) -> Result<Vec<Map<String, Json>>, String> {
    let conn = db_conn(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let conn = conn.lock().map_err(|_| "Database lock poisoned")?;
        db::select(&conn, &sql, &params)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn db_batch(app: AppHandle, statements: Vec<db::Stmt>) -> Result<Vec<db::ExecResult>, String> {
    let conn = db_conn(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let mut conn = conn.lock().map_err(|_| "Database lock poisoned")?;
        db::batch(&mut conn, &statements)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn backups_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|d| d.join("backups")).map_err(|e| e.to_string())
}

/// Snapshot the database into the backups folder and keep the newest `keep`.
/// `stamp` is YYYYMMDD-HHMMSS in the user's local time, from the UI.
#[tauri::command]
async fn backup_now(app: AppHandle, window: WebviewWindow, stamp: String) -> Result<String, String> {
    main_only(&window)?;
    let ok = stamp.len() == 15
        && stamp.as_bytes()[8] == b'-'
        && stamp.chars().enumerate().all(|(i, c)| i == 8 || c.is_ascii_digit());
    if !ok {
        return Err("Bad backup stamp".into());
    }
    let dir = backups_dir(&app)?;
    let keep = app.state::<AppState>().settings.lock().unwrap().backups_kept as usize;
    let conn = db_conn(&app);
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let dest = dir.join(format!("prep-{stamp}.db"));
        {
            let conn = conn.lock().map_err(|_| "Database lock poisoned")?;
            db::backup_to(&conn, &dest)?;
        }
        let mut files: Vec<PathBuf> = std::fs::read_dir(&dir)
            .map_err(|e| e.to_string())?
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .map_or(false, |n| n.starts_with("prep-") && n.ends_with(".db"))
            })
            .collect();
        files.sort();
        let excess = files.len().saturating_sub(keep);
        for old in files.into_iter().take(excess) {
            let _ = std::fs::remove_file(old);
        }
        Ok(dest.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---- commands: files ----------------------------------------------------------

#[tauri::command]
fn open_data_folder(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    app.opener()
        .open_path(dir.display().to_string(), None::<&str>)
        .map_err(|e| e.to_string())
}

// ---- commands: packs (packs.rs) --------------------------------------------------

/// The packs folder: the one chosen, or Documents/Prep.
fn packs_root(app: &AppHandle) -> Result<PathBuf, String> {
    let chosen = app.state::<AppState>().settings.lock().unwrap().packs_dir.clone();
    match chosen {
        Some(dir) => Ok(dir.into()),
        None => app.path().document_dir().map(|d| d.join(packs::DEFAULT_DIR)).map_err(|e| e.to_string()),
    }
}

/// Both windows read their data again.
fn announce_data_change(app: &AppHandle) {
    let _ = app.emit("data-changed", serde_json::json!({ "from": "rust" }));
}

/// Run `work` off the main thread on the database and the packs folder.
async fn on_packs<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&AppHandle, &Mutex<rusqlite::Connection>, &Path) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || work(&app, &db_conn(&app), &packs_root(&app)?))
        .await
        .map_err(|e| e.to_string())?
}

/// The same, with nothing else changing packs meanwhile.
async fn change_packs<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&AppHandle, &Mutex<rusqlite::Connection>, &Path) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let _lock = state.packs_lock.lock().map_err(|_| "Packs lock poisoned")?;
        // Read under the lock: a move changes it.
        work(&app, &db_conn(&app), &packs_root(&app)?)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Look for new, renamed, copied and missing pack folders. The main window
/// asks at start and whenever it gets the focus.
#[tauri::command]
async fn rescan_packs(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    if change_packs(&app, |_, conn, root| packs::rescan(conn, root)).await? {
        announce_data_change(&app);
    }
    Ok(())
}

/// Make a pack from the job and the files in the window's list. Returns its
/// id. For the overlay, the main window then starts its first run ("make-pack"
/// in background.ts): the texts for Claude come only from there.
#[tauri::command]
async fn create_pack(app: AppHandle, window: WebviewWindow, pack: NewPack) -> Result<String, String> {
    let sources = pack.sources.clone();
    let files = materials_of(&app, window.label())?.imports(&sources)?;
    let id = change_packs(&app, move |_, conn, root| packs::create(conn, root, pack.request(), &files)).await?;
    materials_of(&app, window.label())?.remove_all(&sources);
    announce_data_change(&app);
    if window.label() == OVERLAY {
        let _ = app.emit_to(MAIN, "make-pack", &id);
    }
    Ok(id)
}

/// The bicycle fixture as a finished pack, to have something real to show
/// without a run. Development builds only.
#[cfg(debug_assertions)]
#[tauri::command]
async fn load_example_pack(app: AppHandle, window: WebviewWindow) -> Result<String, String> {
    main_only(&window)?;
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("../fixtures/bicycles");
    let id = change_packs(&app, move |_, conn, root| packs::create_example(conn, root, &fixture)).await?;
    announce_data_change(&app);
    Ok(id)
}

#[tauri::command]
async fn pack_files(app: AppHandle, window: WebviewWindow, id: String) -> Result<Vec<PackEntry>, String> {
    main_only(&window)?;
    on_packs(&app, move |_, conn, root| packs::list_files(&packs::pack_dir(conn, root, &id)?)).await
}

/// A file's bytes; the page decodes text itself.
#[tauri::command]
async fn read_pack_file(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    rel: String,
) -> Result<tauri::ipc::Response, String> {
    main_only(&window)?;
    on_packs(&app, move |_, conn, root| packs::read_file(&packs::pack_dir(conn, root, &id)?, &rel))
        .await
        .map(tauri::ipc::Response::new)
}

/// A pack's exercises, for the overlay. None when the pack has none. With
/// `read_guide`, all the overlay reads of a pack's files.
#[tauri::command]
async fn read_exercises(app: AppHandle, id: String) -> Result<Option<String>, String> {
    on_packs(&app, move |_, conn, root| packs::read_exercises(&packs::pack_dir(conn, root, &id)?)).await
}

/// A pack's study guide and what it covers, for the overlay.
#[tauri::command]
async fn read_guide(app: AppHandle, id: String) -> Result<packs::Guide, String> {
    on_packs(&app, move |_, conn, root| packs::read_guide(&packs::pack_dir(conn, root, &id)?)).await
}

/// The folder to the recycle bin, the pack and its scores out of the list.
#[tauri::command]
async fn delete_pack(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    main_only(&window)?;
    let done = change_packs(&app, move |app, conn, root| {
        runs::refuse_while_running(conn, Some(&id))?;
        app.state::<AppState>().chats.end(Which::Pack(&id))?;
        packs::delete(conn, root, &id, packs::to_trash)
    })
    .await;
    // Its run may have been what the others waited for.
    app.state::<AppState>().runner.look();
    // Also after an error: it looked for changed folders first.
    announce_data_change(&app);
    done
}

/// Show a file in Explorer or Finder; without one, open the pack's folder.
#[tauri::command]
async fn reveal_in_folder(app: AppHandle, window: WebviewWindow, id: String, rel: Option<String>) -> Result<(), String> {
    main_only(&window)?;
    on_packs(&app, move |app, conn, root| {
        let dir = packs::pack_dir(conn, root, &id)?;
        match rel {
            Some(rel) => app.opener().reveal_item_in_dir(packs::find_file(&dir, &rel)?.path),
            None => app.opener().open_path(dir.display().to_string(), None::<&str>),
        }
        .map_err(|e| e.to_string())
    })
    .await
}

/// Open a document in its usual program.
#[tauri::command]
async fn open_file(app: AppHandle, window: WebviewWindow, id: String, rel: String) -> Result<(), String> {
    main_only(&window)?;
    on_packs(&app, move |app, conn, root| {
        let file = packs::find_openable(&packs::pack_dir(conn, root, &id)?, &rel)?;
        app.opener().open_path(file.display().to_string(), None::<&str>).map_err(|e| e.to_string())
    })
    .await
}

// ---- commands: exports (export.rs, print.rs) -----------------------------------------

/// Put an export into the pack's export folder. Returns its place in the pack.
async fn save_export(app: &AppHandle, id: String, name: String, bytes: Vec<u8>) -> Result<String, String> {
    let saved = change_packs(app, move |_, conn, root| {
        runs::refuse_while_running(conn, Some(&id))?;
        export::save(&packs::pack_dir(conn, root, &id)?, &name, &bytes)
    })
    .await?;
    announce_data_change(app);
    Ok(saved)
}

/// The colours chosen in Settings, which PDFs and exported pages take too.
fn colorway(app: &AppHandle) -> String {
    app.state::<AppState>().settings.lock().unwrap().colorway.clone()
}

/// A pack's study guide as a PDF. None where the system's print panel takes over.
async fn print_guide(
    app: &AppHandle,
    id: &str,
    title: String,
    subject: String,
    language: String,
) -> Result<Option<Vec<u8>>, String> {
    let id = id.to_owned();
    let guide = on_packs(app, move |_, conn, root| {
        runs::refuse_while_running(conn, Some(&id))?;
        packs::read_outputs(&packs::pack_dir(conn, root, &id)?)?
            .guide
            .ok_or_else(|| "This pack has no study guide.".to_string())
    })
    .await?;
    let page = print::Page { title, subject, language, guide, colorway: colorway(app) };
    // Without the packs lock: laying out a long guide takes a while.
    off_main(app, move |app| app.state::<AppState>().printer.print(app, page, build_print)).await
}

/// The study guide as a PDF in the export folder. None where the system's
/// print panel takes over.
#[tauri::command]
async fn export_pdf(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    name: String,
    title: String,
    subject: String,
    language: String,
) -> Result<Option<String>, String> {
    main_only(&window)?;
    match print_guide(&app, &id, title, subject, language).await? {
        Some(bytes) => save_export(&app, id, export::file_name(&name, "pdf"), bytes).await.map(Some),
        None => Ok(None),
    }
}

/// Change a pack's title, subject and exam date. Not while Claude works on
/// it: it reads them then.
#[tauri::command]
async fn edit_pack(app: AppHandle, window: WebviewWindow, id: String, details: packs::Details) -> Result<(), String> {
    main_only(&window)?;
    change_packs(&app, move |_, conn, root| {
        runs::refuse_while_running(conn, Some(&id))?;
        packs::edit(conn, root, &id, details)
    })
    .await?;
    announce_data_change(&app);
    Ok(())
}

/// Keep a file Claude wrote in a chat, after a click: in the pack, or where
/// a native dialog says. Its name; None when that was cancelled.
#[tauri::command]
async fn save_chat_file(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    name: String,
    text: String,
    in_pack: bool,
) -> Result<Option<String>, String> {
    main_only(&window)?;
    let name = export::own_name(&name, &text)?;
    if in_pack {
        let saved = change_packs(&app, move |_, conn, root| {
            export::keep(&packs::pack_dir(conn, root, &id)?, &name, text.as_bytes())
        })
        .await?;
        announce_data_change(&app);
        return Ok(Some(saved));
    }
    let dialog = app.dialog().file().set_parent(&window).set_title("Save the file").set_file_name(&name);
    off_main(&app, move |_| {
        let Some(file) = dialog.blocking_save_file() else { return Ok(None) };
        let path = file.into_path().map_err(|e| e.to_string())?;
        std::fs::write(&path, text).map_err(|e| format!("Could not write {name}: {e}"))?;
        Ok(Some(name))
    })
    .await
}

/// The same for a Markdown file, as a PDF in the pack. None where the
/// system's print panel takes over.
#[tauri::command]
async fn save_chat_pdf(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    name: String,
    text: String,
    language: String,
) -> Result<Option<String>, String> {
    main_only(&window)?;
    let name = export::own_name(&name, &text)?;
    let title = name.strip_suffix(".md").ok_or("Only a Markdown file can become a PDF.")?.to_owned();
    let page = print::Page { title: title.clone(), subject: String::new(), language, guide: text, colorway: colorway(&app) };
    let printed = off_main(&app, move |app| app.state::<AppState>().printer.print(app, page, build_print)).await?;
    let Some(bytes) = printed else { return Ok(None) };
    let saved = change_packs(&app, move |_, conn, root| {
        export::keep(&packs::pack_dir(conn, root, &id)?, &export::file_name(&title, "pdf"), &bytes)
    })
    .await?;
    announce_data_change(&app);
    Ok(Some(saved))
}

/// A copy of one of a pack's files, where a native dialog says. False when
/// it was cancelled.
#[tauri::command]
async fn save_file_copy(app: AppHandle, window: WebviewWindow, id: String, rel: String) -> Result<bool, String> {
    main_only(&window)?;
    let file = on_packs(&app, move |_, conn, root| packs::find_file(&packs::pack_dir(conn, root, &id)?, &rel)).await?;
    if !file.real.is_file() {
        return Err("That is not a file.".into());
    }
    let name = file.real.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let dialog = app.dialog().file().set_parent(&window).set_title("Save a copy").set_file_name(&name);
    off_main(&app, move |_| {
        let Some(to) = dialog.blocking_save_file() else { return Ok(false) };
        let to = to.into_path().map_err(|e| e.to_string())?;
        std::fs::copy(&file.real, &to).map_err(|e| format!("Could not save {name}: {e}"))?;
        Ok(true)
    })
    .await
}

/// The exercises as one web page, which the main window puts together.
#[tauri::command]
async fn export_html(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    name: String,
    html: String,
) -> Result<String, String> {
    main_only(&window)?;
    save_export(&app, id, export::file_name(&name, "html"), html.into_bytes()).await
}

/// The glossary as a file for Flashcards, where a native dialog says. False
/// when it was cancelled.
#[tauri::command]
async fn export_cards(app: AppHandle, window: WebviewWindow, name: String, json: String) -> Result<bool, String> {
    main_only(&window)?;
    let dialog = app
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Save the cards for Flashcards")
        .set_file_name(export::file_name(&name, "json"))
        .add_filter("Flashcards", &["json"]);
    off_main(&app, move |_| {
        let Some(file) = dialog.blocking_save_file() else { return Ok(false) };
        let path = file.into_path().map_err(|e| e.to_string())?;
        std::fs::write(&path, json).map_err(|e| format!("Could not write {}: {e}", path.display()))?;
        Ok(true)
    })
    .await
}

/// A whole pack as one file, where a native dialog says. False when it was
/// cancelled.
#[tauri::command]
async fn save_pack_file(app: AppHandle, window: WebviewWindow, id: String) -> Result<bool, String> {
    main_only(&window)?;
    let pack = id.clone();
    let title = on_packs(&app, move |_, conn, root| {
        // Again under the lock below: a run can start while the dialog is open.
        runs::refuse_while_running(conn, Some(&pack))?;
        Ok(packs::read_pack_file(&packs::pack_dir(conn, root, &pack)?)?.title)
    })
    .await?;
    let dialog = app
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Save the pack")
        .set_file_name(export::file_name(&title, share::EXTENSION))
        .add_filter("Prep pack", &[share::EXTENSION]);
    let picked = off_main(&app, move |_| {
        dialog.blocking_save_file().map(|to| to.into_path()).transpose().map_err(|e| e.to_string())
    })
    .await?;
    let Some(to) = picked else { return Ok(false) };
    change_packs(&app, move |_, conn, root| {
        runs::refuse_while_running(conn, Some(&id))?;
        share::write(&packs::pack_dir(conn, root, &id)?, &to)
    })
    .await?;
    Ok(true)
}

/// Where the files that packs are dragged out as are made.
fn drag_out_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_cache_dir().map_err(|e| e.to_string())?.join("drag-out"))
}

#[derive(Serialize)]
struct PackDrag {
    /// Names the files, for the two commands below.
    key: String,
    /// One of dragout::KINDS, as Settings has it.
    kind: String,
    /// They are there, from an earlier drag.
    ready: bool,
}

/// What a pack would be dragged out as now.
#[tauri::command]
async fn pack_drag(app: AppHandle, window: WebviewWindow, id: String) -> Result<PackDrag, String> {
    main_only(&window)?;
    on_packs(&app, move |app, conn, root| {
        let Settings { drag_out: kind, shuffle_options: shuffle, colorway, .. } =
            app.state::<AppState>().settings.lock().unwrap().clone();
        let key = dragout::key(&packs::pack_dir(conn, root, &id)?, &id, &kind, shuffle, &colorway)?;
        let ready = dragout::is_ready(&drag_out_dir(app)?, &key);
        Ok(PackDrag { key, kind, ready })
    })
    .await
}

#[derive(serde::Deserialize)]
struct PdfPart {
    name: String,
    title: String,
    subject: String,
    language: String,
}

#[derive(serde::Deserialize)]
struct HtmlPart {
    name: String,
    html: String,
}

/// Make a pack's study guide and exercises as files to drag out, as
/// `export_pdf` and `export_html` do.
#[tauri::command]
async fn make_drag_files(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    key: String,
    pdf: Option<PdfPart>,
    html: Option<HtmlPart>,
) -> Result<(), String> {
    main_only(&window)?;
    let mut files = Vec::new();
    if let Some(PdfPart { name, title, subject, language }) = pdf {
        if let Some(bytes) = print_guide(&app, &id, title, subject, language).await? {
            files.push((export::file_name(&name, "pdf"), bytes));
        }
    }
    if let Some(HtmlPart { name, html }) = html {
        files.push((export::file_name(&name, "html"), html.into_bytes()));
    }
    off_main(&app, move |app| {
        let dir = drag_out_dir(app)?;
        dragout::tidy(&dir);
        dragout::make(&dir, &key, |to| {
            files.iter().try_for_each(|(name, bytes)| {
                std::fs::write(to.join(name), bytes).map_err(|e| format!("Could not write {name}: {e}"))
            })
        })
    })
    .await
}

/// Make a pack's `.preppack` to drag out.
#[tauri::command]
async fn make_drag_pack(app: AppHandle, window: WebviewWindow, id: String, key: String) -> Result<(), String> {
    main_only(&window)?;
    change_packs(&app, move |app, conn, root| {
        runs::refuse_while_running(conn, Some(&id))?;
        let pack = packs::pack_dir(conn, root, &id)?;
        let name = export::file_name(&packs::read_pack_file(&pack)?.title, share::EXTENSION);
        let dir = drag_out_dir(app)?;
        dragout::tidy(&dir);
        dragout::make(&dir, &key, |to| share::write(&pack, &to.join(name)))
    })
    .await
}

/// Drag the files with this key out of the window. Resolves when the drag is
/// over.
#[tauri::command]
async fn drag_pack_out(app: AppHandle, window: WebviewWindow, key: String) -> Result<(), String> {
    main_only(&window)?;
    start_file_drag(&window, dragout::find(&drag_out_dir(&app)?, &key)?).await
}

/// Drag one of a pack's files out of the window, as a copy. Resolves when the
/// drag is over.
#[tauri::command]
async fn drag_file_out(app: AppHandle, window: WebviewWindow, id: String, rel: String) -> Result<(), String> {
    main_only(&window)?;
    let file = on_packs(&app, move |_, conn, root| packs::find_file(&packs::pack_dir(conn, root, &id)?, &rel)).await?;
    if !file.real.is_file() {
        return Err("That is not a file.".into());
    }
    start_file_drag(&window, vec![file.real]).await
}

/// Let the system drag files, as copies. Nothing happens when the button was
/// let go before the drag could start.
#[cfg(any(windows, target_os = "macos"))]
async fn start_file_drag(window: &WebviewWindow, paths: Vec<PathBuf>) -> Result<(), String> {
    /// Events go on during a drag, so another one could start in it.
    static DRAGGING: AtomicBool = AtomicBool::new(false);

    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let target = window.clone();
    let drag = move || {
        if !dragout::button_held() || DRAGGING.swap(true, Ordering::SeqCst) {
            let _ = tx.send(Ok(()));
            return;
        }
        let done = tx.clone();
        let started = drag::start_drag(
            &target,
            drag::DragItem::Files(paths),
            drag::Image::Raw(include_bytes!("../icons/128x128.png").to_vec()),
            move |_, _| {
                DRAGGING.store(false, Ordering::SeqCst);
                let _ = done.send(Ok(()));
            },
            drag::Options::default(),
        );
        if let Err(e) = started {
            DRAGGING.store(false, Ordering::SeqCst);
            let _ = tx.send(Err(format!("Could not start the drag: {e}")));
        }
    };
    // It has to start on the main thread. On Windows it stays there to its end.
    window.run_on_main_thread(move || dragout::outside_handler(drag)).map_err(|e| e.to_string())?;
    // macOS tells later.
    tauri::async_runtime::spawn_blocking(move || rx.recv())
        .await
        .map_err(|e| e.to_string())?
        .map_err(|_| "Could not start the drag.".to_string())?
}

#[cfg(not(any(windows, target_os = "macos")))]
async fn start_file_drag(_window: &WebviewWindow, _paths: Vec<PathBuf>) -> Result<(), String> {
    Err("Files can't be dragged out on this system.".into())
}

/// Add a pack from such a file, picked in a native dialog. Its id, or None
/// when it was cancelled.
#[tauri::command]
async fn open_pack_file(app: AppHandle, window: WebviewWindow) -> Result<Option<String>, String> {
    main_only(&window)?;
    let dialog = app
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Open a pack")
        .add_filter("Prep pack", &[share::EXTENSION]);
    let picked = off_main(&app, move |_| {
        dialog.blocking_pick_file().map(|from| from.into_path()).transpose().map_err(|e| e.to_string())
    })
    .await?;
    let Some(from) = picked else { return Ok(None) };
    let id = change_packs(&app, move |_, conn, root| share::read(conn, root, &from)).await?;
    announce_data_change(&app);
    Ok(Some(id))
}

#[derive(Serialize)]
struct DroppedPacks {
    /// The packs that were added.
    ids: Vec<String>,
    /// Why some were not.
    problems: Vec<String>,
    /// Other files were dropped too: `stage_dropped` takes those.
    others: bool,
}

/// Add the packs in the pack files just dropped on the main window.
#[tauri::command]
async fn open_dropped_packs(app: AppHandle, window: WebviewWindow) -> Result<DroppedPacks, String> {
    main_only(&window)?;
    let (files, others) = materials_of(&app, MAIN)?.take_dropped_packs();
    let mut opened = DroppedPacks { ids: Vec::new(), problems: Vec::new(), others };
    // Without any, there is no need to wait for the lock.
    if files.is_empty() {
        return Ok(opened);
    }
    let opened = change_packs(&app, move |_, conn, root| {
        for from in files {
            let name = from.file_name().unwrap_or_default().to_string_lossy().into_owned();
            match share::read(conn, root, &from) {
                Ok(id) => opened.ids.push(id),
                Err(e) => opened.problems.push(format!("{name}: {e}")),
            }
        }
        Ok(opened)
    })
    .await?;
    if !opened.ids.is_empty() {
        announce_data_change(&app);
    }
    Ok(opened)
}

/// Open an exported web page in the browser.
#[tauri::command]
async fn open_export(app: AppHandle, window: WebviewWindow, id: String, rel: String) -> Result<(), String> {
    main_only(&window)?;
    on_packs(&app, move |app, conn, root| {
        let page = export::find_page(&packs::pack_dir(conn, root, &id)?, &rel)?;
        app.opener().open_path(page.display().to_string(), None::<&str>).map_err(|e| e.to_string())
    })
    .await
}

/// What the window that asks is to print. Any other window gets nothing.
#[tauri::command]
fn print_page(window: WebviewWindow, state: State<'_, AppState>) -> Result<print::Page, String> {
    state.printer.page(window.label())
}

/// That window is laid out, or why it can't be.
#[tauri::command]
fn print_ready(window: WebviewWindow, state: State<'_, AppState>, problem: Option<String>) {
    state.printer.ready(window.label(), problem);
}

#[tauri::command]
async fn open_packs_folder(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    on_packs(&app, |app, _, root| {
        std::fs::create_dir_all(root).map_err(|e| format!("Could not make {}: {e}", root.display()))?;
        app.opener().open_path(root.display().to_string(), None::<&str>).map_err(|e| e.to_string())
    })
    .await
}

/// Move every pack to a folder picked in a native dialog, and use that one
/// from now on. None when the dialog was cancelled.
#[tauri::command]
async fn move_packs_folder(app: AppHandle, window: WebviewWindow) -> Result<Option<packs::Moved>, String> {
    main_only(&window)?;
    // Again under the lock below: a run can start while the dialog is open.
    runs::refuse_while_running(&db_conn(&app), None)?;
    // Before the lock is taken: a dialog can stay open for long.
    let picked = on_packs(&app, move |app, _, root| {
        let mut dialog = app.dialog().file().set_parent(&window).set_title("Move your packs to");
        if root.is_dir() {
            dialog = dialog.set_directory(root);
        }
        dialog.blocking_pick_folder().map(|to| to.into_path()).transpose().map_err(|e| e.to_string())
    })
    .await?;
    let Some(to) = picked else { return Ok(None) };
    let done = change_packs(&app, move |app, conn, root| {
        runs::refuse_while_running(conn, None)?;
        app.state::<AppState>().chats.end(Which::All)?;
        let dir = to.to_str().ok_or("Prep can't use a folder with that name.")?.to_owned();
        let use_it = || change_settings(app, |s| Settings { packs_dir: Some(dir), ..s }).map(|_| ());
        let moved = packs::move_all(root, &to, use_it, packs::to_trash)?;
        // It may have had packs already. They have moved: failing to look
        // for those is no reason to say it went wrong.
        if let Err(e) = packs::rescan(conn, &to) {
            eprintln!("{e}");
        }
        Ok(Some(moved))
    })
    .await;
    announce_data_change(&app);
    done
}

// ---- commands: runs (runs.rs, runner.rs) -------------------------------------------

/// Queue a run on a pack. The page gives what to say to Claude, never a path
/// or a flag. Returns the run's id.
#[tauri::command]
async fn start_run(
    app: AppHandle,
    window: WebviewWindow,
    pack_id: String,
    kind: String,
    texts: runs::Texts,
) -> Result<String, String> {
    main_only(&window)?;
    let logs = runner::logs_dir(&app)?;
    let id = change_packs(&app, move |_, conn, root| runs::add(conn, root, &logs, &pack_id, &kind, &texts)).await?;
    app.state::<AppState>().runner.look();
    announce_data_change(&app);
    Ok(id)
}

/// Keep a pack that has been made as it is now, and queue a run that changes
/// it ("revise") or makes it anew ("generate"). Returns the run's id.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn change_pack(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    kind: String,
    change: history::Change,
    languages: Option<history::Languages>,
    texts: runs::Texts,
) -> Result<String, String> {
    main_only(&window)?;
    let logs = runner::logs_dir(&app)?;
    let done = change_packs(&app, move |_, conn, root| {
        history::change(conn, root, &logs, &id, &kind, change, languages, &texts)
    })
    .await;
    app.state::<AppState>().runner.look();
    announce_data_change(&app);
    done
}

/// The last change to a pack, when it can be undone.
#[tauri::command]
async fn last_change(app: AppHandle, window: WebviewWindow, id: String) -> Result<Option<history::Entry>, String> {
    main_only(&window)?;
    on_packs(&app, move |_, conn, root| Ok(history::latest(&packs::pack_dir(conn, root, &id)?))).await
}

/// Undo it. `at` says which one the user was asked about.
#[tauri::command]
async fn undo_change(app: AppHandle, window: WebviewWindow, id: String, at: String) -> Result<(), String> {
    main_only(&window)?;
    let done = change_packs(&app, move |_, conn, root| history::undo(conn, root, &id, &at)).await;
    announce_data_change(&app);
    done
}

/// Stop a run, or take it out of the queue. The overlay may do this too.
#[tauri::command]
async fn cancel_run(app: AppHandle, id: String) -> Result<(), String> {
    change_packs(&app, move |app, conn, _| {
        // A running one ends by itself a moment later, and says so then.
        if !app.state::<AppState>().runner.cancel(&id) {
            runs::cancel(conn, &id)?;
        }
        Ok(())
    })
    .await?;
    app.state::<AppState>().runner.look();
    announce_data_change(&app);
    Ok(())
}

/// Cancel completely: stop Claude and throw the pack away (to the recycle
/// bin). Refused once the pack has been made.
#[tauri::command]
async fn discard_pack(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    main_only(&window)?;
    let done = off_main(&app, move |app| runner::discard(app, &id)).await;
    app.state::<AppState>().runner.look();
    announce_data_change(&app);
    done
}

/// The run going on; its changes come as "run-progress".
#[tauri::command]
fn current_run(state: State<'_, AppState>) -> Option<Current> {
    state.runner.current()
}

/// The job and what Claude wrote, for the check.
#[tauri::command]
async fn read_pack_outputs(app: AppHandle, window: WebviewWindow, id: String) -> Result<packs::RawPack, String> {
    main_only(&window)?;
    on_packs(&app, move |_, conn, root| packs::read_outputs(&packs::pack_dir(conn, root, &id)?)).await
}

/// What the check of a finished run found (docs/RUNNER.md §4).
#[tauri::command]
async fn finish_check(app: AppHandle, window: WebviewWindow, id: String, report: runs::Report) -> Result<(), String> {
    main_only(&window)?;
    let logs = runner::logs_dir(&app)?;
    let rounds = app.state::<AppState>().settings.lock().unwrap().repair_rounds;
    let (run, checked) =
        change_packs(&app, move |_, conn, root| runs::finish_check(conn, root, &logs, &id, report, rounds)).await?;
    app.state::<AppState>().runner.look();
    announce_data_change(&app);
    match checked {
        runs::Checked::Ready => runner::notify(&app, &run, "is ready."),
        runs::Checked::Review => runner::notify(&app, &run, "is made, but needs a look."),
        runs::Checked::Repairing => {}
    }
    Ok(())
}

/// The check of a finished run could not be done.
#[tauri::command]
async fn fail_check(app: AppHandle, window: WebviewWindow, id: String, why: String) -> Result<(), String> {
    main_only(&window)?;
    change_packs(&app, move |_, conn, _| runs::fail_check(conn, &id, &why)).await?;
    app.state::<AppState>().runner.look();
    announce_data_change(&app);
    Ok(())
}

/// Show the log of a run in Explorer or Finder.
#[tauri::command]
async fn show_run_log(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    main_only(&window)?;
    let logs = runner::logs_dir(&app)?;
    on_packs(&app, move |app, conn, _| {
        let path = runs::log_path(conn, &logs, &id)?;
        app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
    })
    .await
}

// ---- commands: chats (chat.rs) -------------------------------------------------------

/// Ask Claude about a pack. As for a run, the page gives what to say, never a
/// path, a flag or a session. Returns the chat; the answer comes as
/// "chat-progress".
#[tauri::command]
async fn ask_chat(app: AppHandle, window: WebviewWindow, question: chat::Question) -> Result<String, String> {
    main_only(&window)?;
    change_packs(&app, move |app, conn, root| chat::ask(app, conn, root, question)).await
}

/// The answers being written.
#[tauri::command]
fn live_chats(window: WebviewWindow, state: State<'_, AppState>) -> Result<Vec<chat::Live>, String> {
    main_only(&window)?;
    Ok(state.chats.live())
}

/// Stop an answer and keep what there is of it.
#[tauri::command]
fn stop_chat(window: WebviewWindow, state: State<'_, AppState>, id: String) -> Result<(), String> {
    main_only(&window)?;
    state.chats.stop(&id);
    Ok(())
}

#[tauri::command]
async fn rename_chat(app: AppHandle, window: WebviewWindow, id: String, title: String) -> Result<(), String> {
    main_only(&window)?;
    off_main(&app, move |app| chat::rename(&db_conn(app), &id, &title)).await
}

#[tauri::command]
async fn delete_chat(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    main_only(&window)?;
    // With the lock, so no question starts between the two.
    change_packs(&app, move |app, conn, _| {
        app.state::<AppState>().chats.end(Which::Chat(&id))?;
        chat::delete(conn, &id)
    })
    .await
}

/// Run `work` off the main thread: starting a program takes a moment.
async fn off_main<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&AppHandle) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || work(&app)).await.map_err(|e| e.to_string())?
}

/// Claude Code's version and whether it is signed in. Uses no tokens.
#[tauri::command]
async fn claude_status(app: AppHandle, window: WebviewWindow) -> Result<claude::Status, String> {
    main_only(&window)?;
    off_main(&app, |app| {
        let s = app.state::<AppState>().settings.lock().unwrap().clone();
        Ok(claude::status(s.claude_path.as_deref(), s.use_env_sign_in))
    })
    .await
}

/// Let Claude answer once. Costs a few tokens.
#[tauri::command]
async fn test_claude(app: AppHandle, window: WebviewWindow) -> Result<runner::Tested, String> {
    main_only(&window)?;
    off_main(&app, runner::test).await
}

/// Pick the Claude Code program in a native dialog. It has to answer as one.
/// False when the dialog was cancelled.
#[tauri::command]
async fn choose_claude(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    main_only(&window)?;
    off_main(&app, move |app| {
        let mut dialog = app.dialog().file().set_parent(&window).set_title("Choose Claude Code");
        if cfg!(windows) {
            dialog = dialog.add_filter("Claude Code", &["exe", "cmd"]);
        }
        let Some(file) = dialog.blocking_pick_file() else { return Ok(false) };
        let file = file.into_path().map_err(|e| e.to_string())?;
        claude::check_version(&file)?;
        let path = file.to_str().ok_or("Prep can't use a program with that name.")?.to_owned();
        change_settings(app, |s| Settings { claude_path: Some(path), ..s })?;
        Ok(true)
    })
    .await
}

/// Look for Claude Code in its usual places again.
#[tauri::command]
fn find_claude(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    change_settings(&app, |s| Settings { claude_path: None, ..s }).map(|_| ())
}

// ---- commands: files for a new pack (materials.rs) ---------------------------------

/// The list of the window that asks; other windows have none.
fn materials_of<'a>(app: &'a AppHandle, label: &str) -> Result<MutexGuard<'a, Materials>, String> {
    let state = app.state::<AppState>().inner();
    match label {
        MAIN => Ok(state.materials.lock().unwrap()),
        OVERLAY => Ok(state.overlay_materials.lock().unwrap()),
        _ => Err("Not available in this window.".into()),
    }
}

/// Files dragged over a window, and dropped on it. Their paths stay here
/// until a screen of that window that takes files asks for them
/// (`stage_dropped`, `open_dropped_packs`).
fn materials_drag(window: &tauri::Window, event: &DragDropEvent) {
    let (app, label) = (window.app_handle(), window.label());
    let own = |paths: &[PathBuf]| drag_out_dir(app).is_ok_and(|dir| dragout::is_own(&dir, paths));
    match event {
        // A pack dragged out and back in is no new one. A folder in the
        // library may take it (packDrag.ts).
        DragDropEvent::Enter { paths, .. } if own(paths) => {}
        DragDropEvent::Drop { paths, position } if own(paths) => {
            // macOS already counts as the page does.
            let scale = if cfg!(target_os = "macos") { 1.0 } else { window.scale_factor().unwrap_or(1.0) };
            let _ = app.emit_to(label, "pack-back", (position.x / scale, position.y / scale));
        }
        // Dragged text has no paths.
        DragDropEvent::Enter { paths, .. } if !paths.is_empty() => {
            let _ = app.emit_to(label, "materials-drag", true);
        }
        DragDropEvent::Drop { paths, .. } => {
            let _ = app.emit_to(label, "materials-drag", false);
            if paths.is_empty() {
                return;
            }
            if let Ok(mut list) = materials_of(app, label) {
                list.drop_files(paths.clone());
                drop(list);
                let _ = app.emit_to(label, "materials-dropped", ());
            }
        }
        DragDropEvent::Leave => {
            let _ = app.emit_to(label, "materials-drag", false);
        }
        _ => {}
    }
}

#[derive(Serialize)]
struct Staged {
    files: Vec<Material>,
    /// Why some files were not added.
    problems: Vec<String>,
    /// What dropped folders and ZIP files have in them, to choose from.
    tree: Vec<tree::Entry>,
}

/// Add the files `look` finds (with `materials::look` or `look_pasted`) to the
/// list, off the main thread: Word files are read for it.
async fn stage(
    app: &AppHandle,
    label: &str,
    look: impl FnOnce(&AppHandle) -> Result<(Vec<Material>, Vec<String>), String> + Send + 'static,
) -> Result<Staged, String> {
    // Before a dialog opens for a window that has no list.
    drop(materials_of(app, label)?);
    let (app, label) = (app.clone(), label.to_owned());
    tauri::async_runtime::spawn_blocking(move || {
        let (files, mut problems) = look(&app)?;
        let mut list = materials_of(&app, &label)?;
        problems.extend(list.add(files));
        Ok(Staged { files: list.list(), problems, tree: Vec::new() })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Add files picked in a native dialog.
#[tauri::command]
async fn pick_materials(app: AppHandle, window: WebviewWindow) -> Result<Staged, String> {
    let label = window.label().to_owned();
    stage(&app, &label, move |app| {
        let picked = app
            .dialog()
            .file()
            .set_parent(&window)
            .set_title("Add course materials")
            .add_filter("Course materials", materials::TYPES)
            .blocking_pick_files();
        let paths = picked.unwrap_or_default().into_iter().map(|f| f.into_path().map_err(|e| e.to_string()));
        Ok(materials::look(paths.collect::<Result<_, _>>()?))
    })
    .await
}

/// Look into folders and ZIP files; the user then chooses from what is in them.
async fn show_trees(app: &AppHandle, staged: &mut Staged, trees: Vec<PathBuf>) -> Result<(), String> {
    let (found, problems) = off_main(app, move |_| Ok(tree::look(&trees))).await?;
    staged.problems.extend(problems);
    staged.tree = app.state::<AppState>().tree.lock().unwrap().set(found);
    Ok(())
}

/// Pick folders in a native dialog, to choose files from as from dropped ones.
#[tauri::command]
async fn pick_folders(app: AppHandle, window: WebviewWindow) -> Result<Staged, String> {
    main_only(&window)?;
    let picked = off_main(&app, move |app| {
        let dialog = app.dialog().file().set_parent(&window).set_title("Add folders");
        let picked = dialog.blocking_pick_folders().unwrap_or_default();
        picked.into_iter().map(|f| f.into_path().map_err(|e| e.to_string())).collect::<Result<Vec<_>, _>>()
    })
    .await?;
    let files = materials_of(&app, MAIN)?.list();
    let mut staged = Staged { files, problems: Vec::new(), tree: Vec::new() };
    // Cancelled: what is being chosen from stays.
    if !picked.is_empty() {
        show_trees(&app, &mut staged, picked).await?;
    }
    Ok(staged)
}

/// Add the files just dropped on the window.
#[tauri::command]
async fn stage_dropped(app: AppHandle, window: WebviewWindow) -> Result<Staged, String> {
    let paths = materials_of(&app, window.label())?.take_dropped();
    // Only New pack has room to choose from them. The overlay says so.
    let (trees, files): (Vec<_>, Vec<_>) = paths.into_iter().partition(|p| tree::is_tree(p));
    let mut staged = stage(&app, window.label(), move |_| Ok(materials::look(files))).await?;
    if trees.is_empty() {
        return Ok(staged);
    }
    if window.label() != MAIN {
        staged.problems.push("Folders and ZIP files can be dropped on New pack in the main window.".into());
        return Ok(staged);
    }
    show_trees(&app, &mut staged, trees).await?;
    Ok(staged)
}

/// Add the files chosen from dropped folders and ZIP files, by their ids.
#[tauri::command]
async fn stage_from_tree(app: AppHandle, window: WebviewWindow, ids: Vec<u64>) -> Result<Staged, String> {
    main_only(&window)?;
    stage(&app, MAIN, move |app| {
        let room = materials_of(app, MAIN)?.room();
        // Before anything is unpacked, and not just some of them.
        if ids.len() > room {
            return Err(format!("New pack has room for {room} more. Choose fewer."));
        }
        let chosen = app.state::<AppState>().tree.lock().unwrap().choose(&ids)?;
        Ok(tree::materials_from(chosen, &pasted_dir(app)?.join(MAIN)))
    })
    .await
}

/// Add a file pasted into the window: its bytes, and its name in a header, as
/// JSON because a header takes only ASCII.
#[tauri::command]
async fn stage_pasted(
    app: AppHandle,
    window: WebviewWindow,
    request: tauri::ipc::Request<'_>,
) -> Result<Staged, String> {
    let name = request.headers().get("x-name").and_then(|name| serde_json::from_slice::<String>(name.as_bytes()).ok());
    let (Some(name), tauri::ipc::InvokeBody::Raw(bytes)) = (name, request.body()) else {
        return Err("Could not read what was pasted.".into());
    };
    let (bytes, label) = (bytes.clone(), window.label().to_owned());
    stage(&app, window.label(), move |app| {
        // Each window has its own list, and so its own copies.
        Ok(materials::look_pasted(&pasted_dir(app)?.join(label), &name, &bytes))
    })
    .await
}

/// Where pasted files are until their pack is made.
fn pasted_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_cache_dir().map_err(|e| e.to_string())?.join("pasted"))
}

#[tauri::command]
fn staged_materials(app: AppHandle, window: WebviewWindow) -> Result<Vec<Material>, String> {
    Ok(materials_of(&app, window.label())?.list())
}

#[tauri::command]
fn unstage_material(app: AppHandle, window: WebviewWindow, id: u64) -> Result<Vec<Material>, String> {
    let mut list = materials_of(&app, window.label())?;
    list.remove(id);
    Ok(list.list())
}

/// A PDF in the list, for the page to count its pages and read its first text.
#[tauri::command]
async fn staged_pdf(app: AppHandle, window: WebviewWindow, id: u64) -> Result<tauri::ipc::Response, String> {
    let path = materials_of(&app, window.label())?.pdf(id)?;
    tauri::async_runtime::spawn_blocking(move || std::fs::read(path).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
        .map(tauri::ipc::Response::new)
}

// ---- commands: settings & system -------------------------------------------------

/// Change the settings, store them and tell both windows. The lock is held
/// throughout, so two changes at once can't undo each other.
fn change_settings(app: &AppHandle, change: impl FnOnce(Settings) -> Settings) -> Result<Settings, String> {
    let state = app.state::<AppState>();
    let next = {
        let mut current = state.settings.lock().unwrap();
        let next = change(current.clone());
        if next == *current {
            return Ok(next);
        }
        settings::store(app, &next)?;
        *current = next.clone();
        next
    };
    let _ = app.emit("settings-changed", &next);
    Ok(next)
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Settings {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
fn save_settings(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    settings: Settings,
) -> Result<Settings, String> {
    main_only(&window)?;
    let wanted = settings.sanitized();
    let prev = state.settings.lock().unwrap().clone();
    if wanted.hotkey != prev.hotkey {
        if let Err(e) = register_hotkey(&app, &wanted.hotkey) {
            // Put the old one back so the overlay stays reachable.
            let _ = register_hotkey(&app, &prev.hotkey);
            return Err(e);
        }
    }
    let saved = change_settings(&app, |current| {
        let mut next = wanted.clone();
        // Only their own commands change these, so the UI can't.
        next.keep_own_fields(&current);
        next
    });
    let next = match saved {
        Ok(next) => next,
        Err(e) => {
            let _ = register_hotkey(&app, &prev.hotkey);
            return Err(e);
        }
    };
    state.hide_on_blur.store(next.overlay_hide_on_blur, Ordering::Relaxed);
    state.topmost_watch.store(next.overlay_topmost_watch, Ordering::Relaxed);
    if next.overlay_size != prev.overlay_size {
        if let Some(win) = app.get_webview_window(OVERLAY) {
            if win.is_visible().unwrap_or(false) {
                fit_overlay(&app, &win, false);
            }
        }
    }
    Ok(next)
}

/// Start with the computer: changes the login item and remembers the choice,
/// so launch can put it back if an installer removes it. Returns the OS state.
#[tauri::command]
fn set_autostart(app: AppHandle, window: WebviewWindow, on: bool) -> Result<bool, String> {
    main_only(&window)?;
    set_login_item(&app, on)?;
    change_settings(&app, |s| Settings { autostart: Some(on), ..s })?;
    Ok(app.autolaunch().is_enabled().unwrap_or(on))
}

/// The overlay's pack or mode. Both windows make these choices, so this one is
/// open to the overlay; `OverlayPref` can name nothing else.
#[tauri::command]
fn set_overlay_pref(app: AppHandle, pref: OverlayPref) -> Result<Settings, String> {
    change_settings(&app, |s| s.with(pref))
}

/// Release the hotkey while the Settings recorder listens for a new one.
#[tauri::command]
fn suspend_hotkey(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    app.global_shortcut().unregister_all().map_err(|e| e.to_string())
}

#[tauri::command]
fn resume_hotkey(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let hotkey = state.settings.lock().unwrap().hotkey.clone();
    register_hotkey(&app, &hotkey)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    data_dir: String,
    packs_dir: String,
    platform: &'static str,
    /// A development build: Settings offers the example pack.
    dev: bool,
}

#[tauri::command]
fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        data_dir: app.path().app_data_dir().map(|d| d.display().to_string()).unwrap_or_default(),
        packs_dir: packs_root(&app).map(|d| d.display().to_string()).unwrap_or_default(),
        platform: if cfg!(target_os = "macos") { "macos" } else if cfg!(windows) { "windows" } else { "linux" },
        dev: cfg!(debug_assertions),
    }
}

/// Whether a link is on the list: https, nothing but the host in front of the
/// path, and at or under the listed path ("/michi-121/prep-evil" is neither).
fn link_allowed(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && LINKS.iter().any(|(host, path)| {
            url.host_str() == Some(*host)
                && url.path().strip_prefix(path).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
        })
}

#[tauri::command]
fn open_link(app: AppHandle, url: String) -> Result<(), String> {
    let parsed = Url::parse(&url).map_err(|_| "Not a link".to_string())?;
    if !link_allowed(&parsed) {
        return Err("That link is not on the allowed list.".into());
    }
    app.opener().open_url(parsed.as_str(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_download_page(app: AppHandle) -> Result<(), String> {
    app.opener().open_url(DOWNLOAD_PAGE, None::<&str>).map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    current: String,
    latest: Option<String>,
    newer: bool,
    /// The release's notes: its CHANGELOG section, as the release job writes it.
    notes: Option<String>,
    /// Every version the update brings, newest first, with its notes: more
    /// than one when this install is several versions behind.
    missed: Vec<ReleaseNotes>,
}

#[derive(Serialize, Debug, PartialEq)]
struct ReleaseNotes {
    version: String,
    notes: String,
}

/// The most versions and characters per version listed before an update.
const MISSED_MAX: usize = 10;
const NOTES_MAX_CHARS: usize = 8000;

fn release_notes(body: &Json) -> Option<String> {
    body.get("body")
        .and_then(Json::as_str)
        .map(|b| b.chars().take(NOTES_MAX_CHARS).collect::<String>())
        .filter(|b| !b.trim().is_empty())
}

/// From GitHub's list of releases: the published ones after `current` up to
/// and including `latest`, newest first.
fn missed_releases(list: &Json, current: &str, latest: &str) -> Vec<ReleaseNotes> {
    let (Some(c), Some(l)) = (parse_version(current), parse_version(latest)) else {
        return Vec::new();
    };
    let mut found: Vec<((u64, u64, u64), ReleaseNotes)> = list
        .as_array()
        .map(|a| a.as_slice())
        .unwrap_or_default()
        .iter()
        .filter(|r| !r.get("draft").and_then(Json::as_bool).unwrap_or(false))
        .filter(|r| !r.get("prerelease").and_then(Json::as_bool).unwrap_or(false))
        .filter_map(|r| {
            let version = release_version(r)?;
            let v = parse_version(&version)?;
            (v > c && v <= l).then(|| (v, ReleaseNotes { version, notes: release_notes(r).unwrap_or_default() }))
        })
        .collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.dedup_by(|a, b| a.0 == b.0);
    found.into_iter().take(MISSED_MAX).map(|(_, r)| r).collect()
}

fn parse_version(v: &str) -> Option<(u64, u64, u64)> {
    let mut it = v.trim().trim_start_matches('v').split('.').map(|p| p.parse::<u64>().ok());
    Some((it.next()??, it.next()??, it.next()??))
}

/// The version in a GitHub release answer ("tag_name": "v1.2.3" gives "1.2.3").
fn release_version(body: &Json) -> Option<String> {
    let tag = body.get("tag_name")?.as_str()?.trim();
    let v = tag.strip_prefix('v').unwrap_or(tag);
    (v.len() <= 20 && parse_version(v).is_some()).then(|| v.to_string())
}

/// Ask GitHub for the newest published release of this app. Only its version
/// is read; installing is always the user's own download.
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    let http = app.state::<AppState>().http.clone();
    let res = http
        .get(LATEST_RELEASE)
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|_| "Could not reach GitHub".to_string())?;
    if res.status() == reqwest::StatusCode::NOT_FOUND {
        return Err("GitHub shows no public release yet".into());
    }
    if !res.status().is_success() {
        return Err(format!("GitHub answered {}", res.status()));
    }
    let body: Json = res.json().await.map_err(|_| "Unexpected answer".to_string())?;
    let latest = release_version(&body);
    let newer = match (&latest, parse_version(&current)) {
        (Some(l), Some(c)) => parse_version(l).map_or(false, |l| l > c),
        _ => false,
    };
    let notes = release_notes(&body);
    let mut missed = Vec::new();
    if let (true, Some(l)) = (newer, &latest) {
        // Best effort: without the list, the newest release's notes still show.
        if let Ok(res) = http
            .get(RECENT_RELEASES)
            .header("Accept", "application/vnd.github+json")
            .timeout(Duration::from_secs(10))
            .send()
            .await
        {
            if res.status().is_success() {
                if let Ok(list) = res.json::<Json>().await {
                    missed = missed_releases(&list, &current, l);
                }
            }
        }
        if missed.is_empty() {
            missed.push(ReleaseNotes { version: l.clone(), notes: notes.clone().unwrap_or_default() });
        }
    }
    Ok(UpdateInfo { current, latest, newer, notes, missed })
}

/// Whether the app was built with the release key's public half
/// (tauri.conf.json, plugins.updater.pubkey): without it no update can be
/// checked, so none is installed.
fn has_updater_key(plugins: &std::collections::HashMap<String, Json>) -> bool {
    plugins
        .get("updater")
        .and_then(|u| u.get("pubkey"))
        .and_then(Json::as_str)
        .is_some_and(|k| !k.trim().is_empty())
}

/// Download the newest release, check its signature against the key built
/// into this app (tauri.conf.json, plugins.updater.pubkey), install it and
/// restart. The installer comes from the app, not a browser, so Windows does
/// not ask about it the way it does a download; the signature is what makes
/// that safe: anything not signed with the release key is refused. Progress
/// goes out as "update-progress" (0-100, or -1 while the size is unknown).
#[tauri::command]
async fn install_update(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    use tauri_plugin_updater::UpdaterExt;
    // Installing ends Prep, and the run with it.
    runs::refuse_while_running(&db_conn(&app), None)?;
    if !has_updater_key(&app.config().plugins.0) {
        return Err("This version of Prep can't install updates by itself.".into());
    }
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| format!("Could not check for the update: {e}"))?
        .ok_or("There is no newer version to install.")?;
    let mut done: usize = 0;
    let progress = app.clone();
    update
        .download_and_install(
            move |chunk, total| {
                done += chunk;
                let pct = total.map_or(-1, |t| if t == 0 { -1 } else { (done as u64 * 100 / t) as i64 });
                let _ = progress.emit("update-progress", pct);
            },
            || {},
        )
        .await
        .map_err(|e| format!("Could not install the update: {e}"))?;
    app.restart();
}

/// The main window showed "What's new" up to `version` (or it was the first
/// start): remember it, so the card shows only what comes after.
#[tauri::command]
fn mark_version_seen(app: AppHandle, window: WebviewWindow, version: String) -> Result<Settings, String> {
    main_only(&window)?;
    if !settings::is_version(&version) {
        return Err("Not a version".into());
    }
    change_settings(&app, |s| Settings { last_seen_version: version, ..s })
}

#[tauri::command]
fn show_overlay(app: AppHandle) {
    if !app.state::<AppState>().overlay_open.load(Ordering::SeqCst) {
        open_overlay(&app);
    }
}

#[tauri::command]
fn hide_overlay(app: AppHandle) {
    close_overlay(&app);
}

/// The page finished the exit of close `gen`.
#[tauri::command]
fn overlay_closed(app: AppHandle, gen: u64) {
    finish_close(&app, gen);
}

/// The overlay page's content is `height` CSS px tall: size the window to it.
#[tauri::command]
fn overlay_fit(app: AppHandle, window: WebviewWindow, height: f64) -> Result<(), String> {
    if window.label() != OVERLAY {
        return Err("only the overlay sizes itself".into());
    }
    if !height.is_finite() {
        return Ok(());
    }
    app.state::<AppState>().overlay_geom.lock().unwrap().content_h = height.clamp(120.0, 4000.0);
    if window.is_visible().unwrap_or(false) {
        fit_overlay(&app, &window, false);
    }
    Ok(())
}

/// For a page that loads after the hotkey: is the overlay up, and since when.
#[tauri::command]
fn overlay_state(state: State<'_, AppState>) -> (bool, u64) {
    (
        state.overlay_open.load(Ordering::SeqCst),
        state.overlay_gen.load(Ordering::SeqCst),
    )
}

#[tauri::command]
fn open_main(app: AppHandle, route: Option<String>) {
    match route {
        Some(r) if r.starts_with('/') && r.len() < 200 => navigate_main(&app, &r),
        _ => show_main(&app),
    }
    close_overlay(&app);
}

// ---- start with the computer ----------------------------------------------

/// Whether the app's login item exists at all, on or off. Windows keeps "off
/// in Task Manager" apart from "not there"; elsewhere they are the same.
#[cfg(windows)]
fn login_item_registered(app: &AppHandle, _on: bool) -> bool {
    windows_registry::CURRENT_USER
        .open(r"Software\Microsoft\Windows\CurrentVersion\Run")
        .and_then(|key| key.get_string(&app.package_info().name))
        .is_ok()
}

#[cfg(not(windows))]
fn login_item_registered(_app: &AppHandle, on: bool) -> bool {
    on
}

fn set_login_item(app: &AppHandle, on: bool) -> Result<(), String> {
    // The entry is named after the product, not the identifier: a dev build
    // would point the installed app's entry at itself.
    if cfg!(debug_assertions) {
        return Err("A development build does not start with the computer.".into());
    }
    let launcher = app.autolaunch();
    let done = if on { launcher.enable() } else { launcher.disable() };
    done.map_err(|e| format!("Could not change the login item: {e}"))
}

/// At launch: put the login item back if an installer removed it, and point
/// it at this executable. Returns what the stored choice should now be.
fn sync_login_item(app: &AppHandle, stored: Option<bool>) -> bool {
    let on = app.autolaunch().is_enabled().unwrap_or(false);
    if cfg!(debug_assertions) {
        return stored.unwrap_or(on);
    }
    let want = settings::autostart_wanted(stored, on, login_item_registered(app, on));
    if want {
        // Also re-points an entry left at an older executable.
        if let Err(e) = set_login_item(app, true) {
            eprintln!("{e}");
        }
    }
    want
}

/// Whether a start shows the main window. The login item starts the app in the
/// tray ("--hidden"), except the first time a new version runs: an update
/// restarts the app with the old process's arguments, so an app that had been
/// started at sign-in would come back hidden and look as if it had not opened.
fn shows_window_at_start(hidden: bool, last_run: &str, running: &str) -> bool {
    !hidden || last_run != running
}

/// Why Prep can't start: no window is there yet to say it.
fn tell_before_exit(text: &str) {
    eprintln!("{text}");
    #[cfg(windows)]
    {
        // Tests must not open anything.
        #[cfg(debug_assertions)]
        if std::env::var_os("PREP_DEV_HIDDEN").is_some() {
            return;
        }
        use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};
        let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let (text, title) = (wide(text), wide("Prep can't start"));
        unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_OK | MB_ICONERROR) };
    }
}

// ---- run ----------------------------------------------------------------------

pub fn run() {
    let builder = tauri::Builder::default()
        // single-instance must be registered first.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| show_main(app)))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_overlay(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_FLAG]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init());
    #[cfg(not(windows))]
    let builder = builder.plugin(tauri_plugin_notification::init());
    let commands: Box<dyn Fn(tauri::ipc::Invoke<Wry>) -> bool + Send + Sync> = Box::new(tauri::generate_handler![
            titlebar::tint_title_bar,
            db_select,
            db_batch,
            backup_now,
            open_data_folder,
            rescan_packs,
            create_pack,
            #[cfg(debug_assertions)]
            load_example_pack,
            pack_files,
            read_pack_file,
            read_exercises,
            read_guide,
            delete_pack,
            reveal_in_folder,
            open_file,
            export_pdf,
            edit_pack,
            save_chat_file,
            save_chat_pdf,
            save_file_copy,
            export_html,
            export_cards,
            save_pack_file,
            open_pack_file,
            pack_drag,
            make_drag_files,
            make_drag_pack,
            drag_pack_out,
            drag_file_out,
            open_export,
            print_page,
            print_ready,
            open_packs_folder,
            move_packs_folder,
            start_run,
            change_pack,
            last_change,
            undo_change,
            cancel_run,
            discard_pack,
            current_run,
            read_pack_outputs,
            finish_check,
            fail_check,
            show_run_log,
            ask_chat,
            live_chats,
            stop_chat,
            rename_chat,
            delete_chat,
            claude_status,
            test_claude,
            choose_claude,
            find_claude,
            quit_app,
            pick_materials,
            pick_folders,
            stage_dropped,
            stage_from_tree,
            stage_pasted,
            open_dropped_packs,
            staged_materials,
            unstage_material,
            staged_pdf,
            get_settings,
            save_settings,
            set_autostart,
            set_overlay_pref,
            suspend_hotkey,
            resume_hotkey,
            app_info,
            open_link,
            open_download_page,
            check_update,
            install_update,
            mark_version_seen,
            show_overlay,
            hide_overlay,
            overlay_closed,
            overlay_fit,
            overlay_state,
            open_main,
            imports_app::list_imports,
            imports_app::delete_imports,
            imports_app::stage_imports,
            imports_app::site_ask,
            imports_app::site_answer,
            imports_app::site_stop_ask,
            imports_app::site_save,
            site::site_open,
            site::site_get,
            site::site_wait,
            site::site_forget,
            tabs::tabs_show,
            tabs::tabs_follow,
            tabs::tabs_state,
            tabs::tabs_new,
            tabs::tabs_select,
            tabs::tabs_close,
            tabs::tabs_go,
            tabs::tabs_move,
            tabs::tabs_panel,
            tabs::tabs_ready
        ]);
    let app = builder
        .invoke_handler(move |invoke| {
            // Websites are in tabs, which can't call anything (tabs.rs). This
            // is for the windows around them: the profile's, and the
            // browser's, which has only what it needs.
            let label = invoke.message.webview_ref().label();
            if site::is_site(label) || (tabs::is_browser(label) && !tabs::may_call(invoke.message.command())) {
                invoke.resolver.reject("Not available in this window.");
                return true;
            }
            commands(invoke)
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Focused(false) if window.label() == OVERLAY => {
                let state = window.state::<AppState>();
                // Dragging a file starts with a click in another window, so
                // Drop mode has to stay for it.
                if !state.hide_on_blur.load(Ordering::Relaxed)
                    || state.settings.lock().unwrap().overlay_mode == "drop"
                {
                    return;
                }
                let just_opened = state
                    .overlay_opened_at
                    .lock()
                    .unwrap()
                    .is_some_and(|t| t.elapsed() < OVERLAY_BLUR_GRACE);
                if just_opened {
                    // A blip, not a click elsewhere: take the focus back.
                    let _ = window.set_focus();
                } else {
                    close_overlay(window.app_handle());
                }
            }
            WindowEvent::DragDrop(event) => materials_drag(window, event),
            // Closing the main window keeps the app in the tray.
            WindowEvent::CloseRequested { api, .. } if window.label() == MAIN => {
                api.prevent_close();
                let _ = window.hide();
            }
            // Some sign-ins end with it.
            WindowEvent::CloseRequested { api, .. } if site::is_site(window.label()) => api.prevent_close(),
            WindowEvent::CloseRequested { api, .. } if tabs::is_browser(window.label()) => {
                api.prevent_close();
                tabs::closed(window.app_handle());
            }
            WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } if tabs::is_browser(window.label()) => {
                tabs::lay_out(window.app_handle());
            }
            _ => {}
        })
        .setup(|app| {
            let handle = app.handle().clone();

            let data_dir = app.path().app_data_dir()?;
            // Version 1.1.0 copied the data here and puts this in it. Once it is
            // gone, the data is this version's, and no copy replaces it.
            let _ = std::fs::remove_file(data_dir.join("waiting-for-new-version"));
            let mut prefs = settings::load(&handle);
            let opened =
                db::open(&db::path_in(&data_dir), &backups_dir(&handle)?, &settings::path(&handle)?, &prefs.last_run_version);
            let conn = opened.map_err(|e| {
                tell_before_exit(&e);
                format!("database: {e}")
            })?;
            app.manage(db::Db(Arc::new(Mutex::new(conn))));

            let want = sync_login_item(&handle, prefs.autostart);
            let running = handle.package_info().version.to_string();
            let show = shows_window_at_start(std::env::args().any(|a| a == AUTOSTART_FLAG), &prefs.last_run_version, &running);
            if prefs.last_run_version != running {
                taskicon::refresh(app.config().product_name.as_deref());
            }
            if prefs.autostart != Some(want) || prefs.last_run_version != running {
                prefs.autostart = Some(want);
                prefs.last_run_version = running;
                let _ = settings::store(&handle, &prefs);
            }
            let topmost = Arc::new(AtomicBool::new(prefs.overlay_topmost_watch));
            app.manage(AppState {
                hide_on_blur: AtomicBool::new(prefs.overlay_hide_on_blur),
                topmost_watch: topmost.clone(),
                packs_lock: Mutex::new(()),
                materials: Mutex::new(Materials::default()),
                overlay_materials: Mutex::new(Materials::default()),
                tree: Mutex::new(tree::Tree::default()),
                printer: print::Printer::default(),
                runner: Runner::default(),
                chats: Chats::default(),
                tray_run: Mutex::new(None),
                settings: Mutex::new(prefs.clone()),
                overlay_open: AtomicBool::new(false),
                overlay_gen: AtomicU64::new(0),
                overlay_opened_at: Mutex::new(None),
                overlay_geom: Mutex::new(OverlayGeom { content_h: OVERLAY_H, zoom: 1.0 }),
                http: reqwest::Client::builder()
                    .user_agent(concat!("Prep/", env!("CARGO_PKG_VERSION")))
                    .https_only(true)
                    .build()?,
            });

            app.manage(site::Sites::new()?);
            app.manage(tabs::Browser::default());

            // The lists of materials start empty.
            if let Ok(dir) = pasted_dir(&handle) {
                let _ = std::fs::remove_dir_all(dir);
            }
            if let Ok(dir) = drag_out_dir(&handle) {
                dragout::tidy(&dir);
            }

            // For tests, which can't drag files: these count as just dropped,
            // and "materials-dropped" then makes a screen take them.
            #[cfg(debug_assertions)]
            if let Some(paths) = std::env::var_os("PREP_DEV_DROP") {
                let paths: Vec<PathBuf> = std::env::split_paths(&paths).collect();
                let state = app.state::<AppState>();
                state.materials.lock().unwrap().drop_files(paths.clone());
                state.overlay_materials.lock().unwrap().drop_files(paths);
            }

            build_main(&handle)?;
            build_overlay(&handle)?;
            build_tray(&handle)?;
            #[cfg(windows)]
            spawn_taskbar_watch(handle.clone());
            spawn_topmost_watch(handle.clone(), topmost);
            runner::start(handle.clone());
            chat::tidy(&handle);
            // It never stops a start. What it couldn't remove, it tries again next time.
            if let Err(e) = imports_app::start(&handle) {
                eprintln!("web imports: {e}");
            }

            if let Err(e) = register_hotkey(&handle, &prefs.hotkey) {
                eprintln!("{e}; falling back to {}", settings::DEFAULT_HOTKEY);
                let _ = register_hotkey(&handle, settings::DEFAULT_HOTKEY);
            }

            if show {
                show_main(&handle);
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Prep");

    app.run(|app, event| match event {
        tauri::RunEvent::Exit => {
            let state = app.state::<AppState>();
            state.runner.quit();
            state.chats.quit();
            imports_app::quit(app);
        }
        // macOS: clicking the Dock icon with no window showing.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { has_visible_windows: false, .. } => show_main(app),
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_start_after_an_update_shows_the_window_even_from_the_login_item() {
        // Opened by hand: always.
        assert!(shows_window_at_start(false, "1.7.0", "1.7.0"));
        // At sign-in, same version as last time: stays in the tray.
        assert!(!shows_window_at_start(true, "1.7.0", "1.7.0"));
        // Restarted by the updater with the old "--hidden": shows, once.
        assert!(shows_window_at_start(true, "1.7.0", "1.7.1"));
        // From a version that did not keep this yet.
        assert!(shows_window_at_start(true, "", "1.7.1"));
    }

    #[test]
    fn an_update_lists_every_version_it_brings_newest_first() {
        let list = serde_json::json!([
            { "tag_name": "v1.4.0", "body": "### Added\n- four" },
            { "tag_name": "v1.5.0-rc", "body": "nope" },
            { "tag_name": "v1.3.0", "body": "### Fixed\n- three", "prerelease": true },
            { "tag_name": "v1.2.0", "body": "### Fixed\n- two" },
            { "tag_name": "v1.3.1", "body": "", "draft": true },
            { "tag_name": "v1.3.0", "body": "### Added\n- three" },
            { "tag_name": "v1.1.0", "body": "### Added\n- one" },
            { "tag_name": "v1.5.0", "body": "### Added\n- after latest" },
        ]);
        let got = missed_releases(&list, "1.1.0", "1.4.0");
        let versions: Vec<&str> = got.iter().map(|r| r.version.as_str()).collect();
        assert_eq!(versions, ["1.4.0", "1.3.0", "1.2.0"]);
        assert_eq!(got[1].notes, "### Added\n- three");
        assert!(missed_releases(&list, "1.4.0", "1.4.0").is_empty());
        assert!(missed_releases(&serde_json::json!({ "message": "rate limited" }), "1.1.0", "1.4.0").is_empty());
    }

    #[test]
    fn a_long_way_behind_lists_the_newest_ten() {
        let list: Vec<Json> = (1..=15).map(|m| serde_json::json!({ "tag_name": format!("v1.{m}.0"), "body": "x" })).collect();
        let got = missed_releases(&Json::Array(list), "1.0.0", "1.15.0");
        assert_eq!(got.len(), MISSED_MAX);
        assert_eq!(got[0].version, "1.15.0");
        assert_eq!(got[9].version, "1.6.0");
    }

    #[test]
    fn the_tray_icon_keeps_its_shape_in_both_colours() {
        let (black, white) = (tray_icon(false).unwrap(), tray_icon(true).unwrap());
        assert_eq!((black.width(), black.height()), (64, 64));
        let alpha = |icon: &Image| icon.rgba().chunks_exact(4).map(|px| px[3]).collect::<Vec<_>>();
        assert_eq!(alpha(&black), alpha(&white));
        assert!(alpha(&black).contains(&0) && alpha(&black).contains(&255));
        assert!(black.rgba().chunks_exact(4).all(|px| px[..3] == [0; 3]));
        assert!(white.rgba().chunks_exact(4).all(|px| px[..3] == [255; 3]));
    }

    #[test]
    fn the_tray_shows_where_the_run_is() {
        let mut now = Current {
            run_id: "r".into(),
            pack_id: "p".into(),
            title: "Versicherungen".into(),
            unmade: true,
            started_at: 0,
            progress: Default::default(),
        };
        assert_eq!(run_label(&now), "Versicherungen");
        let task = |id: &str, status: &str| progress::Task { id: id.into(), subject: "x".into(), status: status.into() };
        now.progress.tasks = vec![task("1", "completed"), task("2", "in_progress"), task("3", "pending")];
        assert_eq!(run_label(&now), "Versicherungen · 2/3");
        now.title = "ü".repeat(60);
        assert_eq!(run_label(&now), format!("{}… · 2/3", "ü".repeat(40)));
    }

    #[test]
    fn the_overlay_grows_with_the_screen() {
        // A laptop at 150 % (1280 x 800 logical, taskbar off): 1:1.
        let (z, w, h) = overlay_layout(1280.0, 752.0, 1.0, 300.0);
        assert_eq!((z, w, h), (1.0, 480.0, 300.0));
        // A 24" 1080p screen at 100 %: about a quarter bigger.
        let (z, w, _) = overlay_layout(1920.0, 1032.0, 1.0, 300.0);
        assert_eq!(z, 1.25);
        assert_eq!(w, 600.0);
        // Never more than 1.5 on its own.
        assert_eq!(overlay_layout(3840.0, 2100.0, 1.0, 300.0).0, 1.5);
        // The size setting scales on top of that.
        assert_eq!(overlay_layout(1920.0, 1032.0, size_factor("large"), 300.0).0, 1.51);
        assert_eq!(overlay_layout(1280.0, 752.0, size_factor("small"), 300.0).0, 0.85);
    }

    #[test]
    fn the_overlay_is_never_shorter_than_its_content() {
        // Fits: the window is exactly the content.
        let (z, _, h) = overlay_layout(1920.0, 1032.0, 1.2, 500.0);
        assert!(h >= 500.0 * z - 0.001 && h <= 1032.0 * OVERLAY_MAX_SHARE);
        // Too tall for the screen at that zoom: the zoom gives way, all of it shows.
        let (z, _, h) = overlay_layout(1280.0, 720.0, 1.0, 700.0);
        assert!(z < 1.0);
        assert!((h - 700.0 * z).abs() < 0.001 && h <= 720.0 * OVERLAY_MAX_SHARE);
        // A narrow screen holds the width back too.
        let (_, w, _) = overlay_layout(500.0, 900.0, 1.0, 300.0);
        assert!(w <= 450.0);
        // Absurdly tall content: the zoom stops at the floor and the window at the screen.
        let (z, _, h) = overlay_layout(1280.0, 752.0, 1.0, 4000.0);
        assert_eq!(z, OVERLAY_MIN_ZOOM);
        assert_eq!(h, 752.0);
    }

    #[test]
    fn release_version_reads_the_tag() {
        assert_eq!(release_version(&serde_json::json!({"tag_name": "v0.2.0"})).as_deref(), Some("0.2.0"));
        assert_eq!(release_version(&serde_json::json!({"tag_name": "0.2.0"})).as_deref(), Some("0.2.0"));
        assert_eq!(release_version(&serde_json::json!({"tag_name": "nightly"})), None);
        assert_eq!(release_version(&serde_json::json!({})), None);
    }

    #[test]
    fn only_the_apps_own_pages_load() {
        assert!(is_app_url(&Url::parse("tauri://localhost/index.html").unwrap()));
        assert!(is_app_url(&Url::parse("http://tauri.localhost/overlay.html").unwrap()));
        assert!(!is_app_url(&Url::parse("https://evil.example/").unwrap()));
        assert!(!is_app_url(&Url::parse("file:///C:/Windows/win.ini").unwrap()));
        assert!(!is_app_url(&Url::parse("http://localhost:8080/").unwrap()));
    }

    #[test]
    fn links_open_only_on_the_listed_pages() {
        let ok = |u: &str| link_allowed(&Url::parse(u).unwrap());
        assert!(ok("https://claude.com/claude-code"));
        assert!(ok("https://claude.com/"));
        assert!(ok("https://github.com/michi-121/prep"));
        assert!(ok("https://github.com/michi-121/prep/releases/latest"));
        assert!(!ok("http://claude.com/claude-code"));
        assert!(!ok("https://claude.com.evil.example/"));
        assert!(!ok("https://evil.claude.com/"));
        assert!(!ok("https://claude.com@evil.example/"));
        assert!(!ok("https://user@claude.com/"));
        assert!(!ok("https://claude.com:8443/"));
        assert!(!ok("https://github.com/"));
        assert!(!ok("https://github.com/michi-121/prep-evil"));
        assert!(!ok("https://github.com/michi-121/prep/../../someone/else"));
        assert!(!ok("file:///C:/Windows/win.ini"));
    }

    #[test]
    fn updates_install_only_with_a_release_key() {
        let plugins = |json: &str| serde_json::from_str::<std::collections::HashMap<String, Json>>(json).unwrap();
        assert!(has_updater_key(&plugins(r#"{"updater":{"pubkey":"abc"}}"#)));
        assert!(!has_updater_key(&plugins(r#"{"updater":{"pubkey":" "}}"#)));
        assert!(!has_updater_key(&plugins(r#"{"updater":{}}"#)));
        assert!(!has_updater_key(&plugins("{}")));
    }

    #[test]
    fn versions_compare_numerically() {
        assert!(parse_version("0.10.0") > parse_version("0.9.9"));
        assert_eq!(parse_version("v1.2.3"), Some((1, 2, 3)));
        assert_eq!(parse_version("1.2"), None);
    }
}
