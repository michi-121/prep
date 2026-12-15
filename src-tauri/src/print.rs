//! The study guide as a PDF. A hidden window loads print.html, which asks for
//! the guide ([`Page`]), lays it out and says when it is ready; then the
//! window is printed and goes.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewWindow};

/// Longest the page may take to be ready, and then the PDF to be written.
const PATIENCE: Duration = Duration::from_secs(60);

/// What print.html shows.
#[derive(Debug, Clone, Serialize)]
pub struct Page {
    pub title: String,
    pub subject: String,
    /// The pack's, with "auto" settled by the main window.
    pub language: String,
    pub guide: String,
    /// Settings → look, so the PDF has the app's colours. Always light.
    pub colorway: String,
}

struct Job {
    /// The window's label: no other window gets the page or answers for it.
    label: String,
    page: Page,
    ready: Sender<Result<(), String>>,
}

#[derive(Default)]
pub struct Printer {
    /// Held while printing: one at a time.
    busy: Mutex<()>,
    job: Mutex<Option<Job>>,
    /// Every window gets a new label: the last one may still be closing.
    count: AtomicU64,
}

impl Printer {
    /// The page for the window that is to print it.
    pub fn page(&self, label: &str) -> Result<Page, String> {
        let job = self.job.lock().unwrap();
        job.as_ref().filter(|j| j.label == label).map(|j| j.page.clone()).ok_or_else(|| "Nothing to print.".into())
    }

    /// The window is laid out, or why it can't be.
    pub fn ready(&self, label: &str, problem: Option<String>) {
        if let Some(job) = self.job.lock().unwrap().as_ref().filter(|j| j.label == label) {
            let _ = job.ready.send(problem.map_or(Ok(()), Err));
        }
    }

    /// Print `page` in a window `build` makes with the given label. Blocks
    /// until it is done: never call it on the main thread. None where the
    /// system's print panel takes over (macOS).
    pub fn print(
        &self,
        app: &AppHandle,
        page: Page,
        build: impl FnOnce(&AppHandle, &str) -> tauri::Result<WebviewWindow>,
    ) -> Result<Option<Vec<u8>>, String> {
        let _one = self.busy.lock().map_err(|_| "Printing is not possible any more. Start Prep again.")?;
        let label = format!("print-{}", self.count.fetch_add(1, Ordering::SeqCst));
        let (ready, laid_out) = channel();
        *self.job.lock().unwrap() = Some(Job { label: label.clone(), page, ready });
        let printed = build(app, &label).map_err(|e| e.to_string()).and_then(|window| {
            let printed = laid_out
                .recv_timeout(PATIENCE)
                .map_err(|_| "The guide took too long to lay out.".to_string())
                .and_then(|laid_out| laid_out)
                .and_then(|()| output(app, &window));
            // The print panel still needs its window.
            if !matches!(printed, Ok(None)) {
                let _ = window.destroy();
            }
            printed
        });
        *self.job.lock().unwrap() = None;
        printed
    }
}

#[cfg(windows)]
fn output(app: &AppHandle, window: &WebviewWindow) -> Result<Option<Vec<u8>>, String> {
    // Not in the pack: it gets the finished file only.
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("print");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{}.pdf", uuid::Uuid::new_v4()));
    let bytes = to_pdf(window, &path)
        .and_then(|done| done.recv_timeout(PATIENCE).map_err(|_| "The PDF took too long.".to_string())?)
        .and_then(|()| std::fs::read(&path).map_err(|e| format!("The PDF could not be read: {e}")));
    let _ = std::fs::remove_file(&path);
    bytes.map(Some)
}

/// WKWebView has no direct PDF here: the system's print panel opens, which
/// has its own "Save as PDF". It needs a window that shows.
#[cfg(not(windows))]
fn output(_app: &AppHandle, window: &WebviewWindow) -> Result<Option<Vec<u8>>, String> {
    window.show().and_then(|()| window.set_focus()).and_then(|()| window.print()).map_err(|e| e.to_string())?;
    Ok(None)
}

/// Starts WebView2's PrintToPdf on the window's page; the receiver gets the outcome.
#[cfg(windows)]
fn to_pdf(
    window: &WebviewWindow,
    path: &std::path::Path,
) -> Result<std::sync::mpsc::Receiver<Result<(), String>>, String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment6, ICoreWebView2_7};
    use webview2_com::PrintToPdfCompletedHandler;
    use windows_core::{Interface, HSTRING};

    /// 15 mm, as in print.css, whose @page has the last word.
    const MARGIN: f64 = 0.59;

    let (tx, rx) = channel::<Result<(), String>>();
    let target = HSTRING::from(path.as_os_str());
    window
        .with_webview(move |webview| {
            let done = tx.clone();
            let start = move || -> windows_core::Result<()> {
                unsafe {
                    let core = webview.controller().CoreWebView2()?.cast::<ICoreWebView2_7>()?;
                    let settings = webview.environment().cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?;
                    // A4 in inches. The footer is the page's own (print.css).
                    settings.SetPageWidth(8.27)?;
                    settings.SetPageHeight(11.69)?;
                    settings.SetMarginTop(MARGIN)?;
                    settings.SetMarginBottom(MARGIN)?;
                    settings.SetMarginLeft(MARGIN)?;
                    settings.SetMarginRight(MARGIN)?;
                    settings.SetShouldPrintHeaderAndFooter(false)?;
                    settings.SetShouldPrintBackgrounds(true)?;
                    let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, ok: bool| {
                        let _ = done.send(match result {
                            Err(e) => Err(e.message()),
                            Ok(()) if ok => Ok(()),
                            Ok(()) => Err("The PDF could not be written.".into()),
                        });
                        Ok(())
                    }));
                    core.PrintToPdf(&target, &settings, &handler)
                }
            };
            if let Err(e) = start() {
                let _ = tx.send(Err(e.message()));
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(rx)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_window_made_for_it_gets_the_page() {
        let printer = Printer::default();
        assert!(printer.page("print-0").is_err());
        let (ready, laid_out) = channel();
        let page = Page { title: "T".into(), subject: String::new(), language: "de-CH".into(), guide: "# T".into(), colorway: "plum".into() };
        *printer.job.lock().unwrap() = Some(Job { label: "print-0".into(), page, ready });

        assert!(printer.page("overlay").is_err());
        printer.ready("overlay", None);
        // A window that was too slow, from the job before.
        printer.ready("print-7", Some("late".into()));
        assert!(laid_out.try_recv().is_err());

        assert_eq!(printer.page("print-0").unwrap().guide, "# T");
        printer.ready("print-0", Some("no guide".into()));
        assert_eq!(laid_out.try_recv().unwrap(), Err("no guide".into()));
    }
}
