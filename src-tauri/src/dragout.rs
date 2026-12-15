//! Dragging files out of the window: onto the desktop, into a mail or a chat.
//! The system's own drag takes files that are there, so what a pack is dragged
//! as is made first, into a folder of its own in the app's cache. The folder is
//! named after what the files are made from ([`key`]). As long as that stays the
//! same, they are there at once. The page gets the key and never a path.

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use uuid::Uuid;

use crate::packs::{list_files, PACK_FILE};

/// What a pack is dragged out as: the guide as a PDF and the exercises as a
/// web page, or the whole pack as a `.preppack`.
pub const FILES: &str = "files";
pub const PACK: &str = "pack";
pub const KINDS: &[&str] = &[FILES, PACK];

/// How long made files are used, and how long they stay: whatever they were
/// dropped on may still be reading them, such as a mail being sent.
const USE: Duration = Duration::from_secs(6 * 24 * 60 * 60);
const KEEP: Duration = Duration::from_secs(7 * 24 * 60 * 60);

/// Stands for what the files would be made from now: another one as soon as
/// any of it changes. Ask for it before reading the pack, so that files of an
/// older pack never get the key of a newer one.
pub fn key(pack: &Path, id: &str, kind: &str, shuffle: bool, colorway: &str) -> Result<String, String> {
    let mut hash = DefaultHasher::new();
    (env!("CARGO_PKG_VERSION"), id, kind).hash(&mut hash);
    if kind == FILES {
        // The PDF and the page are in the app's colours.
        (shuffle, colorway).hash(&mut hash);
    }
    let matters = |path: &str| match kind {
        FILES => path.starts_with("out/") || path == PACK_FILE,
        _ => !path.starts_with("export/"),
    };
    for file in list_files(pack)?.iter().filter(|f| matters(&f.path)) {
        (&file.path, file.size, file.modified).hash(&mut hash);
    }
    Ok(format!("{:016x}", hash.finish()))
}

/// The folder of a key. The key is written anew, so it can only be a name.
fn folder(dir: &Path, key: &str) -> Result<PathBuf, String> {
    let key = u64::from_str_radix(key, 16).map_err(|_| "Those are not files Prep has made.")?;
    Ok(dir.join(format!("{key:016x}")))
}

fn age(folder: &Path, now: SystemTime) -> Option<Duration> {
    let made = fs::metadata(folder).and_then(|m| m.modified()).ok()?;
    // Made later than now: the clock was changed.
    Some(now.duration_since(made).unwrap_or(Duration::MAX))
}

/// Whether the files of this key are there.
pub fn is_ready(dir: &Path, key: &str) -> bool {
    folder(dir, key).is_ok_and(|folder| age(&folder, SystemTime::now()).is_some_and(|age| age < USE))
}

/// Make the files of a key: `fill` writes them into the folder it gets. They
/// are there all at once or not at all.
pub fn make(dir: &Path, key: &str, fill: impl FnOnce(&Path) -> Result<(), String>) -> Result<(), String> {
    let to = folder(dir, key)?;
    let part = dir.join(Uuid::new_v4().to_string());
    let made = fs::create_dir_all(&part)
        .map_err(|e| format!("Could not make the files: {e}"))
        .and_then(|()| fill(&part))
        .and_then(|()| {
            // Not the ones something else has made meanwhile: they may be in use.
            if is_ready(dir, key) {
                return Ok(());
            }
            let _ = fs::remove_dir_all(&to);
            fs::rename(&part, &to).or_else(|e| {
                if is_ready(dir, key) { Ok(()) } else { Err(format!("Could not keep the files: {e}")) }
            })
        });
    // Nothing is left there when it was renamed.
    let _ = fs::remove_dir_all(&part);
    made
}

/// The files of a key, by name.
pub fn find(dir: &Path, key: &str) -> Result<Vec<PathBuf>, String> {
    let mut files: Vec<PathBuf> =
        fs::read_dir(folder(dir, key)?).into_iter().flatten().flatten().map(|f| f.path()).collect();
    files.sort();
    if files.is_empty() {
        return Err("The files aren't there any more. Drag the pack again.".into());
    }
    Ok(files)
}

/// Remove the files made long ago.
pub fn tidy(dir: &Path) {
    tidy_at(dir, SystemTime::now());
}

fn tidy_at(dir: &Path, now: SystemTime) {
    for folder in fs::read_dir(dir).into_iter().flatten().flatten() {
        if age(&folder.path(), now).is_some_and(|age| age > KEEP) {
            let _ = fs::remove_dir_all(folder.path());
        }
    }
}

/// Whether these are what a pack was dragged out as, now over Prep again: it
/// is in the library already.
pub fn is_own(dir: &Path, paths: &[PathBuf]) -> bool {
    let Ok(dir) = dir.canonicalize() else { return false };
    !paths.is_empty() && paths.iter().all(|path| path.canonicalize().is_ok_and(|p| p.starts_with(&dir)))
}

/// Run `job` on this thread, which has to be the main one, but from Windows'
/// own message loop instead of tao's event handler. While a handler runs, tao
/// keeps back every event, and a drag runs until something is dropped: no
/// window of ours would hear that files are over it, or were dropped on it,
/// before the drag is over. A timer's callback is in no handler.
#[cfg(windows)]
pub fn outside_handler(job: impl FnOnce() + 'static) {
    use std::cell::RefCell;
    use std::collections::VecDeque;
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{KillTimer, SetTimer};

    type Job = Box<dyn FnOnce()>;
    thread_local!(static JOBS: RefCell<VecDeque<Job>> = const { RefCell::new(VecDeque::new()) });

    unsafe extern "system" fn run(_: HWND, _: u32, timer: usize, _: u32) {
        // SAFETY: the timer that called this, on the thread it was set on.
        unsafe { KillTimer(std::ptr::null_mut(), timer) };
        // Not borrowed while it runs: it has a message loop of its own.
        let job = JOBS.with_borrow_mut(VecDeque::pop_front);
        if let Some(job) = job {
            job();
        }
    }

    JOBS.with_borrow_mut(|jobs| jobs.push_back(Box::new(job)));
    // SAFETY: a timer without a window calls `run` on this thread.
    if unsafe { SetTimer(std::ptr::null_mut(), 0, 0, Some(run)) } == 0 {
        // Without a timer: better late events than no drag.
        if let Some(job) = JOBS.with_borrow_mut(VecDeque::pop_back) {
            job();
        }
    }
}

/// macOS doesn't wait for the end of a drag.
#[cfg(target_os = "macos")]
pub fn outside_handler(job: impl FnOnce() + 'static) {
    job();
}

/// Whether the main mouse button is down now. A drag that starts after it was
/// let go would drop the file at once, on whatever is under the pointer.
#[cfg(windows)]
pub fn button_held() -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SWAPBUTTON};
    // SAFETY: both take only a number. GetAsyncKeyState goes by the buttons
    // themselves, also when they are swapped.
    unsafe {
        let main = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { VK_RBUTTON } else { VK_LBUTTON };
        GetAsyncKeyState(i32::from(main)) < 0
    }
}

#[cfg(target_os = "macos")]
pub fn button_held() -> bool {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceButtonState(state: i32, button: u32) -> bool;
    }
    // SAFETY: only numbers: the state of the whole session, the left button.
    unsafe { CGEventSourceButtonState(0, 0) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::packs::{self, tests::with_pack};

    fn write(folder: &Path, name: &str) -> Result<(), String> {
        fs::write(folder.join(name), name).map_err(|e| e.to_string())
    }

    #[test]
    fn files_are_made_whole_and_found_by_their_key_only() {
        with_pack(|_, root, _| {
            let dir = root.parent().unwrap().join("drag-out");
            let key = "00000000000000ab";
            assert!(!is_ready(&dir, key) && find(&dir, key).is_err());
            // Nothing is left of what went wrong halfway.
            let failed = make(&dir, key, |to| write(to, "a.html").and(Err("no".into())));
            assert_eq!(failed, Err("no".into()));
            assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);

            make(&dir, key, |to| write(to, "b.pdf").and(write(to, "a.html"))).unwrap();
            assert!(is_ready(&dir, key));
            let files = vec![dir.join(key).join("a.html"), dir.join(key).join("b.pdf")];
            assert_eq!(find(&dir, key).unwrap(), files);
            // Made twice at the same time: the first ones stay, they may be in use.
            make(&dir, key, |to| write(to, "c.pdf")).unwrap();
            assert_eq!(find(&dir, key).unwrap(), files);
            assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);

            for key in ["", "..", "../..", "C:\\", "x", "00000000000000ab/..", "100000000000000000"] {
                assert!(find(&dir, key).is_err() && !is_ready(&dir, key), "{key}");
                assert!(make(&dir, key, |_| panic!("{key}")).is_err());
            }
        });
    }

    #[test]
    fn the_key_changes_with_what_the_files_are_made_from() {
        with_pack(|conn, root, id| {
            let pack = packs::pack_dir(conn, root, id).unwrap();
            let keys = || (key(&pack, id, FILES, true, "plum").unwrap(), key(&pack, id, PACK, true, "plum").unwrap());
            let (files, whole) = keys();
            assert_eq!(keys(), (files.clone(), whole.clone()));
            assert_ne!(files, whole);
            assert_ne!(key(&pack, id, FILES, false, "plum").unwrap(), files);
            assert_ne!(key(&pack, id, FILES, true, "lagoon").unwrap(), files, "they are in the app's colours");
            assert_eq!(key(&pack, id, PACK, false, "lagoon").unwrap(), whole, "it has nothing to do with shuffling or colours");

            fs::write(pack.join("export/a.pdf"), "x").unwrap();
            assert_eq!(keys(), (files.clone(), whole.clone()));
            fs::write(pack.join("work/a.md"), "x").unwrap();
            let (same, other) = keys();
            assert!(same == files && other != whole);
            fs::write(pack.join("out/guide.md"), "x").unwrap();
            let (other_files, newest) = keys();
            assert!(other_files != files && newest != other);
        });
    }

    #[test]
    fn only_what_was_made_here_counts_as_our_own() {
        with_pack(|_, root, _| {
            let dir = root.parent().unwrap().join("drag-out");
            let other = root.parent().unwrap().join("a.pdf");
            fs::write(&other, "x").unwrap();
            assert!(!is_own(&dir, &[other.clone()]), "nothing was dragged yet");
            make(&dir, "ab", |to| write(to, "a.pdf").and(write(to, "b.html"))).unwrap();
            let files = find(&dir, "ab").unwrap();
            assert!(is_own(&dir, &files));
            assert!(!is_own(&dir, &[other.clone()]));
            assert!(!is_own(&dir, &[files[0].clone(), other]));
            assert!(!is_own(&dir, &[]));
        });
    }

    #[test]
    fn files_stay_for_a_week() {
        with_pack(|_, root, _| {
            let dir = root.parent().unwrap().join("drag-out");
            make(&dir, "ab", |to| write(to, "a.pdf")).unwrap();
            tidy_at(&dir, SystemTime::now() + USE);
            assert!(find(&dir, "ab").is_ok());
            tidy_at(&dir, SystemTime::now() + KEEP * 2);
            assert!(find(&dir, "ab").is_err());
        });
    }

    /// The order is the point: it runs once messages are looked at, not before.
    #[cfg(windows)]
    #[test]
    fn a_job_waits_for_the_message_loop() {
        use std::{cell::Cell, rc::Rc, time::Instant};
        use windows_sys::Win32::UI::WindowsAndMessaging::{DispatchMessageW, PeekMessageW, MSG, PM_REMOVE};
        let ran = Rc::new(Cell::new(0));
        for _ in 0..2 {
            let ran = ran.clone();
            outside_handler(move || ran.set(ran.get() + 1));
        }
        assert_eq!(ran.get(), 0);
        let start = Instant::now();
        while ran.get() < 2 && start.elapsed() < Duration::from_secs(5) {
            // SAFETY: a plain message loop on this thread.
            unsafe {
                let mut msg: MSG = std::mem::zeroed();
                while PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) != 0 {
                    DispatchMessageW(&msg);
                }
            }
            std::thread::sleep(Duration::from_millis(1));
        }
        assert_eq!(ran.get(), 2);
    }
}
