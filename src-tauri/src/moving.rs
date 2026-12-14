//! The last version under the old identifier. The next one has a new identifier
//! and a new publisher, so to the system it is another app: this one copies the
//! user's data to where that one looks, opens its download page and ends.
//!
//! The copy is made at a start, before anything opens the files: [`request`]
//! leaves a note and the app restarts, [`run_requested`] finds it. Nothing of
//! the old data is changed or deleted.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use rusqlite::Connection;
use tauri::{AppHandle, Manager};

use crate::db;

const OLD: &str = "com.gaggi32.prep";
const NEW: &str = "com.michi-121.prep";
/// In our data folder: copy at the next start.
const REQUEST: &str = "move-requested";
/// In the copy, until the new version has started with it. It takes it away.
const WAITING: &str = "waiting-for-new-version";
/// What a web view can make again, and locks.
const SKIPPED: &[&str] = &[
    "Cache", "Code Cache", "GPUCache", "ShaderCache", "GrShaderCache", "GraphiteDawnCache", "DawnGraphiteCache",
    "DawnWebGPUCache", "Crashpad", "lockfile",
];

/// The new identifier, or None when this build has nothing to move. A debug
/// build only moves a dev folder, never the installed app's.
pub fn new_identifier(identifier: &str) -> Option<String> {
    let suffix = identifier.strip_prefix(OLD)?;
    if !(suffix.is_empty() || suffix.starts_with('.')) || (cfg!(debug_assertions) && suffix.is_empty()) {
        return None;
    }
    Some(format!("{NEW}{suffix}"))
}

struct Places {
    data: (PathBuf, PathBuf),
    /// The web views' storage: copied as far as it goes.
    web: Vec<(PathBuf, PathBuf)>,
}

fn places(app: &AppHandle) -> Result<Places, String> {
    let old = &app.config().identifier;
    let new = new_identifier(old).ok_or("This build has nothing to move.")?;
    let path = app.path();
    let beside = |dir: PathBuf| (dir.clone(), dir.with_file_name(&new));
    let data = beside(path.app_data_dir().map_err(|e| e.to_string())?);
    #[allow(unused_mut)]
    let mut web = vec![beside(path.app_local_data_dir().map_err(|e| e.to_string())?)];
    #[cfg(target_os = "macos")]
    web.push(beside(path.home_dir().map_err(|e| e.to_string())?.join("Library/WebKit").join(old)));
    // On macOS, both are the same folder.
    web.retain(|place| *place != data);
    Ok(Places { data, web })
}

/// Copy at the next start. Refused when the new version already has its own data.
pub fn request(app: &AppHandle) -> Result<(), String> {
    let places = places(app)?;
    refuse_in_use(&places.data.1)?;
    fs::write(places.data.0.join(REQUEST), "").map_err(|e| format!("Could not start the move: {e}"))
}

/// At a start, before anything opens the data: the copy, when it was asked for.
pub fn run_requested(app: &AppHandle) -> Option<Result<(), String>> {
    let places = places(app).ok()?;
    // First, so a copy that fails isn't tried at every start.
    fs::remove_file(places.data.0.join(REQUEST)).ok()?;
    let done = copy_all(&places);
    #[cfg(windows)]
    if done.is_ok() && !cfg!(debug_assertions) {
        if let Err(e) = hand_over_install() {
            eprintln!("install folder: {e}");
        }
    }
    Some(done)
}

fn refuse_in_use(new: &Path) -> Result<(), String> {
    let has_files = fs::read_dir(new).is_ok_and(|mut dir| dir.next().is_some());
    if has_files && !new.join(WAITING).exists() {
        return Err("The new version is already set up on this computer, with its own data. Nothing was changed.".into());
    }
    Ok(())
}

fn copy_all(places: &Places) -> Result<(), String> {
    let (old, new) = &places.data;
    refuse_in_use(new)?;
    let failed = |e: io::Error| format!("Could not copy your data, so nothing was moved: {e}");
    let part = part_of(new);
    remove(&part).map_err(failed)?;
    let copied = copy_data(old, &part);
    if let Err(e) = copied {
        let _ = remove(&part);
        return Err(format!("Could not copy your data, so nothing was moved: {e}"));
    }
    for (from, to) in &places.web {
        if let Err(e) = remove(to) {
            eprintln!("{}: {e}", to.display());
        }
        copy_tree(from, to, SKIPPED, &mut |path, e| eprintln!("{}: {e}", path.display()));
    }
    remove(new).map_err(failed)?;
    fs::rename(&part, new).map_err(failed)
}

/// Every file, or an error. The database is copied by SQLite, then checked.
fn copy_data(old: &Path, part: &Path) -> Result<(), String> {
    let database = db::path_in(old);
    let name = database.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let mut first: Option<String> = None;
    fs::create_dir_all(part).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(old).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        // The database with its -wal and -shm.
        if entry.file_name().to_string_lossy().starts_with(&name) {
            continue;
        }
        copy_tree(&entry.path(), &part.join(entry.file_name()), &[], &mut |path, e| {
            first.get_or_insert_with(|| format!("{}: {e}", path.display()));
        });
    }
    if let Some(e) = first {
        return Err(e);
    }
    if database.exists() {
        let copy = db::path_in(part);
        let conn = Connection::open(&database).map_err(|e| e.to_string())?;
        db::backup_to(&conn, &copy)?;
        let check = |sql: &str| -> Result<String, String> {
            let copy = Connection::open(&copy).map_err(|e| e.to_string())?;
            copy.query_row(sql, [], |r| r.get::<_, rusqlite::types::Value>(0)).map(|v| format!("{v:?}")).map_err(|e| e.to_string())
        };
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(|e| e.to_string())?;
        if check("PRAGMA quick_check")? != "Text(\"ok\")" || check("PRAGMA user_version")? != format!("Integer({version})") {
            return Err("the copied database is damaged".into());
        }
    }
    fs::write(part.join(WAITING), "").map_err(|e| e.to_string())
}

/// `from` (a file or a folder) to `to`. What can't be copied goes to `problem`.
/// Links are left out: a copy must not lead back into the old folder.
fn copy_tree(from: &Path, to: &Path, skipped: &[&str], problem: &mut dyn FnMut(&Path, io::Error)) {
    let Ok(kind) = fs::symlink_metadata(from) else { return };
    if kind.is_symlink() {
        return;
    }
    if !kind.is_dir() {
        if let Err(e) = fs::copy(from, to) {
            problem(from, e);
        }
        return;
    }
    let entries = match fs::create_dir_all(to).and_then(|()| fs::read_dir(from)) {
        Ok(entries) => entries,
        Err(e) => return problem(from, e),
    };
    for entry in entries {
        match entry {
            Ok(entry) if skipped.iter().any(|name| entry.file_name() == *name) => {}
            Ok(entry) => copy_tree(&entry.path(), &to.join(entry.file_name()), skipped, problem),
            Err(e) => problem(from, e),
        }
    }
}

/// The copy while it is being made, beside where it goes.
fn part_of(new: &Path) -> PathBuf {
    let mut name = new.file_name().unwrap_or_default().to_os_string();
    name.push(".part");
    new.with_file_name(name)
}

fn remove(dir: &Path) -> io::Result<()> {
    match fs::remove_dir_all(dir) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// The installer looks for an install to replace in Software\<publisher>\<product>.
/// Under the new publisher it would find none, and the old uninstaller, started
/// without a folder, would stop it with "unable to uninstall".
#[cfg(windows)]
fn hand_over_install() -> Result<(), String> {
    let user = windows_registry::CURRENT_USER;
    let folder = user.open(r"Software\gaggi32\Prep").and_then(|key| key.get_string("")).map_err(|e| e.to_string())?;
    let key = user.create(r"Software\michi-121\Prep").map_err(|e| e.to_string())?;
    key.set_string("", &folder).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    struct Temp(PathBuf);

    impl Temp {
        fn new() -> Self {
            static N: AtomicU32 = AtomicU32::new(0);
            let name = format!("prep-moving-{}-{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed));
            let dir = std::env::temp_dir().join(name);
            let t = Self(dir);
            let old = t.places().data.0;
            fs::create_dir_all(old.join("backups")).unwrap();
            fs::write(old.join("backups/one"), "backup").unwrap();
            fs::write(old.join("settings.json"), "{}").unwrap();
            t
        }

        fn places(&self) -> Places {
            let at = |kind: &str, id: &str| self.0.join(kind).join(id);
            Places { data: (at("roaming", "old.id"), at("roaming", "new.id")), web: vec![(at("local", "old.id"), at("local", "new.id"))] }
        }
    }

    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn only_our_own_identifier_moves() {
        assert_eq!(new_identifier(&format!("{OLD}.dev")).unwrap(), format!("{NEW}.dev"));
        assert_eq!(new_identifier(&format!("{OLD}x")), None);
        assert_eq!(new_identifier("something.else"), None);
        // A debug build never touches the installed app's data.
        assert_eq!(new_identifier(OLD).is_none(), cfg!(debug_assertions));
    }

    #[test]
    fn everything_is_copied_and_the_old_data_stays() {
        let t = Temp::new();
        let places = t.places();
        let (old, new) = &places.data;
        // Open, with what was written last still in the -wal.
        let conn = Connection::open(db::path_in(old)).unwrap();
        conn.pragma_update(None, "journal_mode", "WAL").unwrap();
        db::migrate(&conn).unwrap();
        conn.execute_batch("CREATE TABLE moved (n); INSERT INTO moved VALUES (42);").unwrap();
        let (web, new_web) = &places.web[0];
        fs::create_dir_all(web.join("EBWebView/Cache")).unwrap();
        fs::write(web.join("EBWebView/Cache/big"), "x").unwrap();
        fs::write(web.join("EBWebView/state"), "x").unwrap();

        copy_all(&places).unwrap();

        assert_eq!(fs::read_to_string(new.join("backups/one")).unwrap(), "backup");
        assert!(new.join("settings.json").exists() && new.join(WAITING).exists());
        let copy = Connection::open(db::path_in(new)).unwrap();
        assert_eq!(copy.query_row("SELECT n FROM moved", [], |r| r.get::<_, i64>(0)).unwrap(), 42);
        db::migrate(&copy).unwrap();
        assert!(new_web.join("EBWebView/state").exists() && !new_web.join("EBWebView/Cache").exists());
        assert!(db::path_in(old).exists() && old.join("backups/one").exists());
        assert!(!part_of(new).exists());
    }

    #[test]
    fn a_copy_nobody_used_is_made_again_and_a_used_one_is_left_alone() {
        let t = Temp::new();
        let places = t.places();
        let (old, new) = &places.data;
        copy_all(&places).unwrap();
        fs::write(old.join("settings.json"), "newer").unwrap();
        copy_all(&places).unwrap();
        assert_eq!(fs::read_to_string(new.join("settings.json")).unwrap(), "newer");

        // The new version has started.
        fs::remove_file(new.join(WAITING)).unwrap();
        fs::write(old.join("settings.json"), "old again").unwrap();
        assert!(copy_all(&places).is_err());
        assert_eq!(fs::read_to_string(new.join("settings.json")).unwrap(), "newer");
    }

    #[test]
    fn a_damaged_database_moves_nothing() {
        let t = Temp::new();
        let places = t.places();
        fs::write(db::path_in(&places.data.0), "not a database, but long enough to be read as one").unwrap();
        assert!(copy_all(&places).is_err());
        assert!(!places.data.1.exists() && !part_of(&places.data.1).exists());
    }
}
