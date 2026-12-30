//! Prep's browser (docs/SITES.md): a window with tabs, an address bar and the
//! chat beside the page.
//!
//! The window is one of ours (browser.html): it draws everything but the
//! pages. Each tab's page is a web view of its own on top of it, made with wry
//! and not with Tauri. So it has no way to call Prep, and Tauri still takes
//! the window for an ordinary one. Where pages are is worked out here, so none
//! can cover the address bar.
//!
//! The tabs share the profile of site.rs, whose downloads use their sign-ins.
//! In the search tab, the pages of a search can be watched, and those that only
//! show something with scripts are read. It never leaves the named website.
//!
//! The web views live on the main thread (`VIEWS`). wry handles other events
//! while it makes one, so `VIEWS` is never borrowed during a call into wry.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::{oneshot, Notify};
use tokio::time::{sleep, timeout, timeout_at, Instant};
use wry::dpi::{LogicalPosition, LogicalSize};
use wry::{NewWindowResponse, PageLoadEvent, PermissionResponse, Rect, WebContext, WebView, WebViewBuilder};

use crate::site::{self, Sites};
use crate::{is_app_url, main_only, MAIN};

const LABEL: &str = "browser";
/// All that its window may call. It never starts anything with Claude by
/// itself: that goes through the main window, as events.
const COMMANDS: &[&str] =
    &["get_settings", "tabs_state", "tabs_new", "tabs_select", "tabs_close", "tabs_go", "tabs_move", "tabs_panel", "tabs_ready", "tint_title_bar"];
/// The tabs and the address bar above the page, and the chat beside it.
const BAR: f64 = 92.0;
const PANEL: f64 = 380.0;
const MAX_TABS: usize = 12;
const MAX_TITLE: usize = 200;
/// How long a page of a search may load when it is only watched, and when it
/// is read.
const WATCH: Duration = Duration::from_secs(4);
const READ: Duration = Duration::from_secs(12);
/// With less text than this, a page is still loading (needsBrowser in parse.ts).
const ENOUGH: usize = 200;
/// In UTF-16 units there, in bytes of JSON here.
const READ_PAGE: &str = "((h) => h.length > 5000000 ? '' : h)(document.documentElement.outerHTML)";
const MAX_PAGE: usize = 20 * 1024 * 1024;
/// For the window to draw itself before it is shown, or it would flash white.
const DRAW: Duration = Duration::from_secs(2);
/// How long it goes away for: .br in browser.css.
const LEAVE: Duration = Duration::from_millis(200);
/// A light that runs down a page that was read. It comes after reading, so it is
/// never part of what was read. Only styles set by script work on every page.
const SWEEP: &str = r"(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const light = document.createElement('div');
  Object.assign(light.style, {
    position: 'fixed', zIndex: '2147483647', left: '0', right: '0', top: '-34vh', height: '34vh', pointerEvents: 'none',
    background: 'linear-gradient(rgba(139, 98, 160, 0), rgba(139, 98, 160, 0.26))', borderBottom: '2px solid rgba(139, 98, 160, 0.75)',
  });
  document.documentElement.append(light);
  const gone = () => light.remove();
  light.animate([{ transform: 'none' }, { transform: 'translateY(136vh)' }], { duration: 950, easing: 'cubic-bezier(0.45, 0, 0.4, 1)' })
    .finished.then(gone, gone);
})()";

thread_local! {
    static VIEWS: RefCell<HashMap<u32, Rc<WebView>>> = RefCell::default();
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Tab {
    id: u32,
    /// Where the pages of a search are shown.
    search: bool,
    /// Of the page that is there, never of one that has only been asked for.
    /// Empty when there is none.
    url: String,
    /// What the page calls itself: it can be anything.
    title: String,
    loading: bool,
    /// Something was asked for, and there is no page yet.
    starting: bool,
    back: bool,
    forward: bool,
    /// The last page that loaded to its end.
    #[serde(skip)]
    loaded: Option<Url>,
    /// There was a page. Before that, its web view is only white.
    #[serde(skip)]
    drawn: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct State {
    tabs: Vec<Tab>,
    active: Option<u32>,
    /// Whether the chat is there.
    panel: bool,
    bar: f64,
    width: f64,
    /// The window is there. It comes and goes with this.
    open: bool,
    #[serde(skip)]
    last_id: u32,
}

impl Default for State {
    fn default() -> Self {
        Self { tabs: Vec::new(), active: None, panel: true, bar: BAR, width: PANEL, open: false, last_id: 0 }
    }
}

impl State {
    fn tab(&mut self, id: u32) -> Option<&mut Tab> {
        self.tabs.iter_mut().find(|t| t.id == id)
    }

    /// A new tab in front; None when there are too many. Ids are never used again.
    fn add(&mut self) -> Option<u32> {
        if self.tabs.iter().filter(|t| !t.search).count() >= MAX_TABS {
            return None;
        }
        self.last_id += 1;
        self.tabs.push(Tab { id: self.last_id, ..Tab::default() });
        self.active = Some(self.last_id);
        self.active
    }

    /// The search's tab, always the first. It only comes to the front when asked to.
    fn search(&mut self) -> u32 {
        if let Some(tab) = self.tabs.iter().find(|t| t.search) {
            return tab.id;
        }
        self.last_id += 1;
        self.tabs.insert(0, Tab { id: self.last_id, search: true, ..Tab::default() });
        self.last_id
    }

    /// An empty tab of the user's, in front: the browser opens with one, and
    /// it may be behind the search's. Else a new one.
    fn empty(&mut self) -> Option<u32> {
        let is_empty = |t: &&Tab| !t.search && !t.starting && t.url.is_empty();
        let found = self.tabs.iter().filter(is_empty).max_by_key(|t| Some(t.id) == self.active).map(|t| t.id);
        if found.is_none() {
            return self.add();
        }
        self.active = found;
        found
    }

    /// Whether it was closed. The search's tab stays.
    fn close(&mut self, id: u32) -> bool {
        let Some(at) = self.tabs.iter().position(|t| t.id == id && !t.search) else { return false };
        self.tabs.remove(at);
        if self.active == Some(id) {
            // The one that is in its place now, else the last.
            self.active = self.tabs.get(at).or(self.tabs.last()).map(|t| t.id);
        }
        if self.tabs.is_empty() {
            self.add();
        }
        true
    }
}

#[derive(Default)]
pub struct Browser {
    state: Mutex<State>,
    /// A page was loaded, or a tab is gone.
    changed: Notify,
    /// The window has drawn itself.
    ready: AtomicBool,
    /// Held while the window or a web view is made, so there is only one.
    making: tokio::sync::Mutex<()>,
    /// One page of a search at a time.
    following: tokio::sync::Mutex<()>,
}

impl Browser {
    fn with<T>(&self, work: impl FnOnce(&mut State) -> T) -> T {
        // Nothing in there can be half done.
        work(&mut self.state.lock().unwrap_or_else(|e| e.into_inner()))
    }
}

pub fn is_browser(label: &str) -> bool {
    label == LABEL
}

/// Whether its window may call this.
pub fn may_call(command: &str) -> bool {
    COMMANDS.contains(&command)
}

fn browser_only(window: &WebviewWindow) -> Result<(), String> {
    if is_browser(window.label()) {
        Ok(())
    } else {
        Err("Not available in this window.".into())
    }
}

/// On one line, not too long, and with nothing that turns the text round.
fn plain(title: &str) -> String {
    let turns = |c: char| matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
    let flat = title.chars().map(|c| if c.is_control() { ' ' } else { c });
    flat.filter(|&c| !turns(c)).take(MAX_TITLE).collect::<String>().trim().to_owned()
}

/// What is shown as a page's address: nothing for the empty page.
fn shown(url: &str) -> String {
    if url.starts_with("about:") { String::new() } else { url.to_owned() }
}

fn without_fragment(url: &Url) -> Url {
    let mut url = url.clone();
    url.set_fragment(None);
    url
}

/// What a tab may open. The search's stays on the website that is searched.
fn may_open(app: &AppHandle, is_search: bool, url: &Url) -> bool {
    site::may_show(url) && (!is_search || url.scheme() == "about" || app.state::<Sites>().is_named(url))
}

// ---- the main thread ----------------------------------------------------------------

async fn on_main<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&AppHandle) -> T + Send + 'static,
) -> Result<T, String> {
    let (done, result) = oneshot::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || drop(done.send(work(&handle)))).map_err(|_| "internal")?;
    result.await.map_err(|_| "internal".into())
}

/// Only on the main thread; elsewhere there are none.
fn view(id: u32) -> Option<Rc<WebView>> {
    VIEWS.with(|views| views.borrow().get(&id).cloned())
}

fn tell(app: &AppHandle) {
    let state = app.state::<Browser>().with(|s| s.clone());
    let _ = app.emit_to(LABEL, "tabs-changed", state);
}

/// Change a tab, with where its web view really is, and tell the window.
fn update(app: &AppHandle, id: u32, change: impl FnOnce(&mut Tab)) {
    let browser = app.state::<Browser>();
    let now = view(id).map(|v| (v.url(), v.can_go_back(), v.can_go_forward()));
    browser.with(|s| {
        let Some(tab) = s.tab(id) else { return };
        if let Some((url, back, forward)) = now {
            tab.url = url.map(|u| shown(&u)).unwrap_or_default();
            tab.back = back.unwrap_or(false);
            tab.forward = forward.unwrap_or(false);
        }
        change(tab);
    });
    browser.changed.notify_waiters();
    tell(app);
}

/// Put each page where it belongs: only the tab in front is there. On the main thread.
pub fn lay_out(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else { return };
    let size = size.to_logical::<f64>(scale);
    let (front, panel) = app.state::<Browser>().with(|s| {
        let front = s.tabs.iter().find(|t| s.open && t.drawn && Some(t.id) == s.active);
        (front.map(|t| t.id), s.panel)
    });
    let (width, height) = (size.width - if panel { PANEL } else { 0.0 }, size.height - BAR);
    let views: Vec<_> = VIEWS.with(|all| all.borrow().iter().map(|(id, v)| (*id, v.clone())).collect());
    for (id, view) in views {
        // Minimised, it has no size.
        if width >= 1.0 && height >= 1.0 {
            let _ = view.set_bounds(Rect {
                position: LogicalPosition::new(0.0, BAR).into(),
                size: LogicalSize::new(width, height).into(),
            });
        }
        let _ = view.set_visible(front == Some(id));
    }
}

/// Take web views away whose tabs are gone. On the main thread, and never
/// from inside one's own event.
fn sweep(app: &AppHandle) {
    let ids: Vec<u32> = app.state::<Browser>().with(|s| s.tabs.iter().map(|t| t.id).collect());
    let gone: Vec<_> = VIEWS.with(|views| {
        let mut views = views.borrow_mut();
        let old: Vec<u32> = views.keys().filter(|id| !ids.contains(id)).copied().collect();
        old.iter().filter_map(|id| views.remove(id)).collect()
    });
    drop(gone);
    app.state::<Browser>().changed.notify_waiters();
}

/// After tabs were added, closed or chosen.
async fn refresh(app: &AppHandle) -> Result<(), String> {
    on_main(app, |app| {
        sweep(app);
        lay_out(app);
        tell(app);
    })
    .await
}

fn build_view(app: &AppHandle, window: &WebviewWindow, id: u32, is_search: bool, url: &Url) -> Result<WebView, String> {
    let failed = |e: &dyn std::fmt::Display| {
        eprintln!("browser tab: {e}");
        "internal".to_string()
    };
    let mut context = WebContext::new(Some(site::data_dir(app).map_err(|e| failed(&e))?));
    let (nav, popup, titled, loads, files) = (app.clone(), app.clone(), app.clone(), app.clone(), app.clone());
    let builder = WebViewBuilder::new_with_web_context(&mut context)
        .with_url(url.as_str())
        .with_visible(false)
        .with_focused(false)
        .with_autoplay(false)
        .with_hotkeys_zoom(true)
        .with_back_forward_navigation_gestures(true)
        .with_devtools(cfg!(debug_assertions))
        .with_bounds(Rect { position: LogicalPosition::new(0.0, BAR).into(), size: LogicalSize::new(800.0, 600.0).into() })
        // No camera, microphone, place or notifications.
        .with_permission_handler(|_| PermissionResponse::Deny)
        .with_navigation_handler(move |url| Url::parse(&url).is_ok_and(|url| may_open(&nav, is_search, &url)))
        // They become tabs, but only from the page the user is looking at.
        .with_new_window_req_handler(move |url, _| {
            let in_front = popup.state::<Browser>().with(|s| s.open && s.active == Some(id));
            let url = Url::parse(&url).ok().filter(|u| matches!(u.scheme(), "http" | "https") && site::may_show(u));
            if let Some(url) = url.filter(|_| in_front && !is_search) {
                let app = popup.clone();
                // Not from inside the browser's own event.
                tauri::async_runtime::spawn(async move {
                    if let Some(id) = app.state::<Browser>().with(State::add) {
                        let _ = open(&app, id, url).await;
                    }
                });
            }
            NewWindowResponse::Deny
        })
        .with_download_started_handler(move |_, _| {
            let _ = files.emit_to(LABEL, "tabs-download", ());
            // What was asked for was a file, so no page comes.
            update(&files, id, |tab| tab.starting = false);
            false
        })
        .with_document_title_changed_handler(move |title| update(&titled, id, |tab| tab.title = plain(&title)))
        // Both come once the page has changed, not when it is asked for.
        .with_on_page_load_handler(move |event, url| {
            update(&loads, id, |tab| {
                tab.url = shown(&url);
                tab.loading = matches!(event, PageLoadEvent::Started);
                tab.loaded = if tab.loading { None } else { Url::parse(&url).ok() };
                tab.starting = false;
                tab.drawn = true;
            });
            lay_out(&loads);
        });
    // As for the window of site.rs, or they would not share its sign-ins.
    #[cfg(windows)]
    let builder = {
        use wry::WebViewBuilderExtWindows;
        let profile: String = site::PROFILE.iter().map(|b| format!("{b:02x}")).collect();
        builder.with_additional_browser_args(site::BROWSER_ARGS).with_profile_name(profile)
    };
    #[cfg(target_os = "macos")]
    let builder = {
        use wry::WebViewBuilderExtDarwin;
        builder.with_data_store_identifier(site::PROFILE)
    };
    let view = builder.build_as_child(window).map_err(|e| failed(&e))?;
    // Without it, the search has no tab.
    #[cfg(windows)]
    if is_search {
        refuse_elsewhere(app, &view).map_err(|e| failed(&e))?;
    }
    Ok(view)
}

/// Answer requests of the search's tab for pages of other websites, also in
/// frames, before they are sent. The navigation handler alone is too late:
/// WebView2 sends the request while it asks, and only doesn't show the page.
#[cfg(windows)]
fn refuse_elsewhere(app: &AppHandle, view: &WebView) -> windows_core::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT;
    use webview2_com::{take_pwstr, WebResourceRequestedEventHandler};
    use windows_core::{w, PWSTR};
    use wry::WebViewExtWindows;

    let (app, env, webview) = (app.clone(), view.environment(), view.webview());
    let answer = WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        unsafe {
            let mut uri = PWSTR::null();
            args.Request()?.Uri(&mut uri)?;
            if !Url::parse(&take_pwstr(uri)).is_ok_and(|url| may_open(&app, true, &url)) {
                args.SetResponse(&env.CreateWebResourceResponse(None, 403, w!("Forbidden"), w!(""))?)?;
            }
        }
        Ok(())
    }));
    unsafe {
        webview.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT)?;
        webview.add_WebResourceRequested(&answer, &mut 0)
    }
}

// ---- the window ---------------------------------------------------------------------

/// The window, hidden when it is new.
async fn window(app: &AppHandle) -> Result<WebviewWindow, String> {
    // Before the tabs: its profile is the one they use.
    site::window(app).await?;
    let browser = app.state::<Browser>();
    let _one = browser.making.lock().await;
    if let Some(window) = app.get_webview_window(LABEL) {
        return Ok(window);
    }
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("browser.html".into()))
        .title("Prep browser")
        .inner_size(1280.0, 860.0)
        .min_inner_size(860.0, 520.0)
        .center()
        .visible(false)
        .additional_browser_args(crate::BROWSER_ARGS)
        // Files dropped here are the website's, not materials.
        .disable_drag_drop_handler()
        .on_navigation(is_app_url)
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build()
        .map_err(|e| {
            eprintln!("browser window: {e}");
            "internal".into()
        })
}

/// Open an address in a tab.
async fn open(app: &AppHandle, id: u32, url: Url) -> Result<(), String> {
    let window = window(app).await?;
    let browser = app.state::<Browser>();
    let _one = browser.making.lock().await;
    // At once: making the first web view takes a moment.
    browser.with(|s| {
        if let Some(tab) = s.tab(id) {
            tab.starting = !tab.drawn;
        }
    });
    tell(app);
    on_main(app, move |app| {
        // It can be closed by now.
        let Some(is_search) = app.state::<Browser>().with(|s| s.tab(id).map(|t| t.search)) else { return Ok(()) };
        if !may_open(app, is_search, &url) {
            return Err("forbidden".to_string());
        }
        match view(id) {
            Some(view) => view.load_url(url.as_str()).map_err(|_| "internal")?,
            None => {
                let made = Rc::new(build_view(app, &window, id, is_search, &url)?);
                VIEWS.with(|views| views.borrow_mut().insert(id, made));
            }
        }
        sweep(app);
        lay_out(app);
        tell(app);
        Ok(())
    })
    .await?
}

async fn show(app: &AppHandle, window: &WebviewWindow) -> Result<(), String> {
    let browser = app.state::<Browser>();
    let end = Instant::now() + DRAW;
    while !browser.ready.load(Ordering::Relaxed) && Instant::now() < end {
        sleep(Duration::from_millis(15)).await;
    }
    browser.with(|s| s.open = true);
    // For tests beside someone who is using the computer.
    #[cfg(debug_assertions)]
    if std::env::var_os("PREP_DEV_HIDDEN").is_some() {
        return Ok(());
    }
    let _ = window.unminimize();
    window.show().and_then(|()| window.set_focus()).map_err(|_| "internal".into())
}

/// Close all tabs, so nothing goes on in them. An open window gets an empty one.
pub async fn close_all(app: &AppHandle) -> Result<(), String> {
    let browser = app.state::<Browser>();
    // A web view that is being made is there after this.
    let _one = browser.making.lock().await;
    browser.with(|s| {
        s.tabs.clear();
        s.active = None;
        if s.open {
            s.add();
        }
    });
    refresh(app).await
}

/// The user closed it. A search goes on, also one that waited for a sign-in.
pub fn closed(app: &AppHandle) {
    let app = app.clone();
    // Not from inside the window's own event.
    tauri::async_runtime::spawn(async move {
        app.state::<Browser>().with(|s| s.open = false);
        // The pages go at once, and what is around them leaves.
        let _ = refresh(&app).await;
        if motion(&app) != "off" {
            sleep(LEAVE).await;
        }
        // It was opened again meanwhile.
        if app.state::<Browser>().with(|s| s.open) {
            return;
        }
        if let Some(window) = app.get_webview_window(LABEL) {
            let _ = window.hide();
        }
        let _ = close_all(&app).await;
        let _ = app.emit_to(MAIN, "site-closed", ());
    });
}

/// Settings → Motion.
fn motion(app: &AppHandle) -> String {
    let settings = &app.state::<crate::AppState>().settings;
    settings.lock().map(|s| s.motion.clone()).unwrap_or_default()
}

/// Show that this page was read, if the user is looking at it.
async fn sweep_light(app: &AppHandle, id: u32) {
    if motion(app) != "full" || !app.state::<Browser>().with(|s| s.open && s.active == Some(id)) {
        return;
    }
    let _ = on_main(app, move |_| view(id).map(|v| v.evaluate_script(SWEEP))).await;
}

/// Whether the user is in Prep, so that a window may come up by itself.
fn is_in_prep(app: &AppHandle) -> bool {
    #[cfg(debug_assertions)]
    if std::env::var_os("PREP_DEV_HIDDEN").is_some() {
        return true;
    }
    app.get_webview_window(MAIN).is_some_and(|w| w.is_focused().unwrap_or(false))
}

// ---- reading ------------------------------------------------------------------------

/// What a script on the page says. The page can have changed what that is.
async fn ask_page<T: DeserializeOwned>(app: &AppHandle, id: u32, script: &'static str) -> Option<T> {
    let (done, answer) = oneshot::channel::<String>();
    let done = Mutex::new(Some(done));
    let asked = on_main(app, move |_| {
        view(id)?
            .evaluate_script_with_callback(script, move |json| {
                if let Some(done) = done.lock().ok().and_then(|mut d| d.take()) {
                    let _ = done.send(json);
                }
            })
            .ok()
    });
    asked.await.ok()??;
    // A page that hangs never answers.
    let json = timeout(Duration::from_secs(3), answer).await.ok()?.ok()?;
    if json.len() > MAX_PAGE { None } else { serde_json::from_str(&json).ok() }
}

/// Until this page is there to its end. False when it isn't, or another one is.
async fn wait_for(app: &AppHandle, id: u32, url: &Url, end: Instant) -> bool {
    let browser = app.state::<Browser>();
    loop {
        let change = browser.changed.notified();
        tokio::pin!(change);
        // Before looking, or a change in between is missed.
        change.as_mut().enable();
        match browser.with(|s| s.tab(id).map(|t| t.loaded.clone())) {
            None => return false,
            Some(Some(loaded)) => return without_fragment(&loaded) == *url,
            Some(None) => {}
        }
        if timeout_at(end, change).await.is_err() {
            return false;
        }
    }
}

/// The page as it is once its scripts have run.
async fn read_page(app: &AppHandle, id: u32, url: &Url, end: Instant) -> Option<String> {
    let (mut before, mut same) = (0, 0);
    while Instant::now() < end {
        sleep(Duration::from_millis(400)).await;
        let length: usize = ask_page(app, id, "(document.body?.innerText ?? '').length").await?;
        same = if length == before { same + 1 } else { 0 };
        before = length;
        if length >= ENOUGH && same >= 2 {
            break;
        }
    }
    let html: String = ask_page(app, id, READ_PAGE).await?;
    // Its scripts can have gone to another page. Not from the page: from the browser.
    let at = on_main(app, move |_| view(id)?.url().ok()).await.ok()??;
    (without_fragment(&Url::parse(&at).ok()?) == *url && !html.is_empty()).then_some(html)
}

// ---- commands -----------------------------------------------------------------------

/// From the main window. "open" shows the browser, "sign_in" the website that
/// is searched, and "search" its pages, but only if the user is in Prep.
#[tauri::command]
pub async fn tabs_show(app: AppHandle, window: WebviewWindow, what: String) -> Result<(), String> {
    main_only(&window)?;
    let browser = app.state::<Browser>();
    let is_open = browser.with(|s| s.open);
    if what == "search" && !is_open && !is_in_prep(&app) {
        return Ok(());
    }
    let start = app.state::<Sites>().start();
    let prep_browser = self::window(&app).await?;
    let first = browser.with(|s| match what.as_str() {
        "search" => {
            s.active = Some(s.search());
            None
        }
        "sign_in" => s.empty(),
        _ if s.tabs.is_empty() => s.add(),
        _ => None,
    });
    show(&app, &prep_browser).await?;
    // It comes in once it can be seen, not after the first page was made.
    tell(&app);
    match (first, start) {
        (Some(id), Some(url)) => open(&app, id, url).await,
        _ => refresh(&app).await,
    }
}

/// Show a page of a search that was just downloaded, if the browser is open.
/// With `read`, open it in any case, and get it as it is after its scripts.
#[tauri::command]
pub async fn tabs_follow(app: AppHandle, window: WebviewWindow, url: String, read: bool) -> Result<Option<String>, String> {
    main_only(&window)?;
    let url = site::web_address(&url).filter(|u| app.state::<Sites>().is_named(u)).ok_or("forbidden")?;
    let url = without_fragment(&url);
    let browser = app.state::<Browser>();
    let _one = browser.following.lock().await;
    if !read && !browser.with(|s| s.open) {
        return Ok(None);
    }
    let id = browser.with(|s| {
        let id = s.search();
        if let Some(tab) = s.tab(id) {
            tab.loaded = None;
        }
        id
    });
    let end = Instant::now() + if read { READ } else { WATCH };
    open(&app, id, url.clone()).await?;
    if !wait_for(&app, id, &url, end).await {
        return Ok(None);
    }
    let html = if read { read_page(&app, id, &url, end).await } else { None };
    // Nothing waits for it: the next page comes a second later anyway.
    sweep_light(&app, id).await;
    Ok(html)
}

#[tauri::command]
pub async fn tabs_state(app: AppHandle, window: WebviewWindow) -> Result<State, String> {
    browser_only(&window)?;
    on_main(&app, |app| {
        // A page can change its own address without loading.
        if let Some(id) = app.state::<Browser>().with(|s| s.active) {
            update(app, id, |_| {});
        }
        app.state::<Browser>().with(|s| s.clone())
    })
    .await
}

#[tauri::command]
pub async fn tabs_new(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    browser_only(&window)?;
    if app.state::<Browser>().with(State::add).is_none() {
        return Err(format!("There can be {MAX_TABS} tabs. Close one first."));
    }
    refresh(&app).await
}

#[tauri::command]
pub async fn tabs_select(app: AppHandle, window: WebviewWindow, id: u32) -> Result<(), String> {
    browser_only(&window)?;
    app.state::<Browser>().with(|s| {
        if s.tab(id).is_some() {
            s.active = Some(id);
        }
    });
    refresh(&app).await
}

#[tauri::command]
pub async fn tabs_close(app: AppHandle, window: WebviewWindow, id: u32) -> Result<(), String> {
    browser_only(&window)?;
    app.state::<Browser>().with(|s| s.close(id));
    refresh(&app).await
}

/// Open what the user typed. The search's tab is only for the search.
#[tauri::command]
pub async fn tabs_go(app: AppHandle, window: WebviewWindow, address: String) -> Result<(), String> {
    browser_only(&window)?;
    let url = site::web_address(&address).ok_or("That isn’t a website’s address.")?;
    let id = app.state::<Browser>().with(|s| {
        let front = s.tabs.iter().find(|t| Some(t.id) == s.active && !t.search).map(|t| t.id);
        front.or_else(|| s.add())
    });
    let id = id.ok_or_else(|| format!("There can be {MAX_TABS} tabs. Close one first."))?;
    open(&app, id, url).await.map_err(|_| "This page could not be opened.".into())
}

#[tauri::command]
pub async fn tabs_move(app: AppHandle, window: WebviewWindow, how: String) -> Result<(), String> {
    browser_only(&window)?;
    on_main(&app, move |app| {
        let view = app.state::<Browser>().with(|s| s.active).and_then(view).ok_or("There is no page yet.")?;
        match how.as_str() {
            "back" => view.go_back(),
            "forward" => view.go_forward(),
            "reload" => view.reload(),
            _ => return Err("internal".into()),
        }
        .map_err(|_| "internal".to_string())
    })
    .await?
}

/// The window has drawn itself.
#[tauri::command]
pub fn tabs_ready(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    browser_only(&window)?;
    app.state::<Browser>().ready.store(true, Ordering::Relaxed);
    Ok(())
}

/// Show or hide the chat.
#[tauri::command]
pub async fn tabs_panel(app: AppHandle, window: WebviewWindow, open: bool) -> Result<(), String> {
    browser_only(&window)?;
    app.state::<Browser>().with(|s| s.panel = open);
    refresh(&app).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_may_call_little() {
        assert!(is_browser(LABEL) && !is_browser(MAIN));
        assert!(may_call("tabs_go") && may_call("get_settings") && may_call("tint_title_bar"));
        for other in ["tabs_show", "tabs_follow", "site_get", "site_open", "site_ask", "db_select", "save_settings", "start_run"] {
            assert!(!may_call(other), "{other}");
        }
    }

    #[test]
    fn a_title_is_one_short_line() {
        assert_eq!(plain(" Velo\n\u{202e}kurs\u{2066} "), "Velo kurs");
        assert_eq!(plain(&"x".repeat(5000)).len(), MAX_TITLE);
        assert_eq!(shown("about:blank"), "");
        assert_eq!(shown("https://school.example/"), "https://school.example/");
        let url = Url::parse("https://school.example/a?b=1#c").unwrap();
        assert_eq!(without_fragment(&url).as_str(), "https://school.example/a?b=1");
    }

    #[test]
    fn closing_a_tab_brings_the_next_to_the_front() {
        let mut s = State::default();
        let (a, b, c) = (s.add().unwrap(), s.add().unwrap(), s.add().unwrap());
        assert_eq!(s.active, Some(c));
        s.active = Some(b);
        assert!(s.close(b));
        assert_eq!(s.active, Some(c));
        assert!(s.close(c));
        assert_eq!(s.active, Some(a));
        assert!(!s.close(b), "it is gone already");
        // There is always one, and an old id never means another tab.
        assert!(s.close(a));
        assert!(s.tabs.len() == 1 && s.active == Some(s.tabs[0].id) && s.tabs[0].id > c);
    }

    #[test]
    fn the_search_has_its_own_tab() {
        let mut s = State::default();
        let mine = s.add().unwrap();
        let search = s.search();
        assert_eq!((s.search(), s.active, s.tabs[0].id), (search, Some(mine), search));
        assert!(!s.close(search), "it stays");
        // Signing in takes an empty tab, also one behind the search's...
        s.active = Some(search);
        assert_eq!((s.empty(), s.active), (Some(mine), Some(mine)));
        // ...but never the search's, nor one with a page or where one is coming.
        s.active = Some(search);
        s.tab(mine).unwrap().url = "https://school.example/".into();
        let new = s.empty().unwrap();
        assert!(new != search && new != mine);
        s.tab(new).unwrap().starting = true;
        assert_ne!(s.empty(), Some(new));
        while s.add().is_some() {}
        assert_eq!(s.tabs.len(), MAX_TABS + 1);
    }
}
