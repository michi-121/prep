//! Until 0.5.1, Prep had a browser extension. Browsers it was connected to have
//! an entry that names a file in our data folder. At start, this takes out what
//! is left of it. An entry that doesn't point there is another program's and
//! stays.

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use rusqlite::Connection;

/// Where browsers looked for helpers: in the registry, or in the user's
/// folder on macOS.
const PLACES: &[&str] = if cfg!(windows) {
    &[r"Google\Chrome", r"Microsoft\Edge", r"BraveSoftware\Brave-Browser", "Vivaldi", "Chromium"]
} else {
    &["Google/Chrome", "Microsoft Edge", "BraveSoftware/Brave-Browser", "Vivaldi", "Chromium"]
};

pub struct Old {
    /// `browser/` in the app's data folder. All of it was the extension's.
    pub dir: PathBuf,
    /// Its name for the browsers: the app's identifier.
    pub host: String,
    /// Where the browsers' entries are: a key under HKCU, or a folder.
    pub entries: PathBuf,
}

impl Old {
    /// First the entries. When one can't be removed, the folder stays too, and
    /// the next start tries again.
    pub fn remove(&self) -> Result<(), String> {
        if !self.dir.try_exists().map_err(|e| e.to_string())? {
            return Ok(());
        }
        for place in PLACES {
            self.remove_entry(place)?;
        }
        // On Windows, a helper that still runs can't be deleted yet.
        gone(fs::remove_dir_all(&self.dir))
    }
}

/// The browsers that were connected, and their secrets' hashes. The tables
/// stay: without a new database version, older versions of Prep can open it.
pub fn forget_browsers(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch("DELETE FROM pairings; DELETE FROM import_transfers;")
}

/// The helper beside Prep's own program. Installing a new version leaves it
/// there. On macOS the whole app is replaced.
pub fn remove_helper(app: &Path) -> Result<(), String> {
    if cfg!(windows) { gone(fs::remove_file(app.with_file_name("prep-bridge.exe"))) } else { Ok(()) }
}

fn gone(removed: std::io::Result<()>) -> Result<(), String> {
    match removed {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[cfg(windows)]
impl Old {
    fn key(&self, place: &str) -> String {
        format!(r"{}\{place}\NativeMessagingHosts\{}", self.entries.display(), self.host)
    }

    fn remove_entry(&self, place: &str) -> Result<(), String> {
        let Ok(key) = windows_registry::CURRENT_USER.open(self.key(place)) else { return Ok(()) };
        let ours = self.dir.join(format!("{}.json", self.host));
        if !key.get_string("").is_ok_and(|path| Path::new(&path) == ours) {
            return Ok(());
        }
        // Only our own key. The ones above it can be other programs'.
        windows_registry::CURRENT_USER.remove_tree(self.key(place)).map_err(|e| e.to_string())
    }
}

#[cfg(not(windows))]
impl Old {
    /// These browsers have the description itself, which names the helper.
    fn file(&self, place: &str) -> PathBuf {
        self.entries.join(place).join("NativeMessagingHosts").join(format!("{}.json", self.host))
    }

    fn remove_entry(&self, place: &str) -> Result<(), String> {
        let file = self.file(place);
        let Ok(found) = fs::read(&file) else { return Ok(()) };
        let found = serde_json::from_slice::<serde_json::Value>(&found).unwrap_or_default();
        let is_ours = found["path"].as_str().is_some_and(|path| Path::new(path).starts_with(self.dir.join("host")));
        if is_ours { gone(fs::remove_file(file)) } else { Ok(()) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// On Windows its entries are in the real registry, but under a key no
    /// browser reads.
    struct Test(Old, PathBuf);

    impl Test {
        fn new() -> Self {
            let id = uuid::Uuid::new_v4().to_string();
            let root = std::env::temp_dir().join(format!("prep-old-{id}"));
            let entries = if cfg!(windows) { format!(r"Software\com.michi-121.prep.test-{id}").into() } else { root.join("entries") };
            let old = Old { dir: root.join("data/browser"), host: "com.michi-121.prep.test".into(), entries };
            fs::create_dir_all(old.dir.join("host/1")).unwrap();
            fs::write(old.dir.join("browsers.json"), r#"["chrome"]"#).unwrap();
            Self(old, root)
        }

        /// An entry as Prep made them, or another program's.
        fn add(&self, place: &str, is_ours: bool) {
            let dir = if is_ours { self.0.dir.clone() } else { self.1.join("other") };
            #[cfg(windows)]
            {
                let key = windows_registry::CURRENT_USER.create(self.0.key(place)).unwrap();
                key.set_string("", dir.join("com.michi-121.prep.test.json").to_str().unwrap()).unwrap();
            }
            #[cfg(not(windows))]
            {
                let file = self.0.file(place);
                fs::create_dir_all(file.parent().unwrap()).unwrap();
                fs::write(file, serde_json::json!({ "path": dir.join("host/1/prep-bridge") }).to_string()).unwrap();
            }
        }

        fn has(&self, place: &str) -> bool {
            #[cfg(windows)]
            return windows_registry::CURRENT_USER.open(self.0.key(place)).is_ok();
            #[cfg(not(windows))]
            return self.0.file(place).exists();
        }
    }

    impl Drop for Test {
        fn drop(&mut self) {
            #[cfg(windows)]
            let _ = windows_registry::CURRENT_USER.remove_tree(self.0.entries.display().to_string());
            let _ = fs::remove_dir_all(&self.1);
        }
    }

    #[test]
    fn our_entries_and_files_go_and_others_stay() {
        let t = Test::new();
        let [chrome, edge, brave, ..] = PLACES else { panic!() };
        t.add(chrome, true);
        t.add(edge, false);
        t.add(brave, true);
        t.0.remove().unwrap();
        assert!(!t.has(chrome) && !t.has(brave), "ours");
        assert!(t.has(edge), "another program's");
        assert!(!t.0.dir.exists() && t.0.dir.parent().unwrap().exists());

        // Once it is gone, nothing is looked at any more.
        t.add(chrome, true);
        t.0.remove().unwrap();
        assert!(t.has(chrome));
    }

    #[test]
    fn the_helper_goes_and_the_app_stays() {
        let t = Test::new();
        let (app, helper) = (t.1.join("prep.exe"), t.1.join("prep-bridge.exe"));
        for file in [&app, &helper] {
            fs::write(file, "x").unwrap();
        }
        remove_helper(&app).unwrap();
        remove_helper(&app).unwrap();
        assert!(app.exists());
        assert_eq!(helper.exists(), !cfg!(windows));
    }

    #[test]
    fn connected_browsers_are_forgotten() {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrate(&conn).unwrap();
        conn.execute("INSERT INTO pairings (id, extension, secret_hash, at) VALUES ('a', 'b', 'c', 1)", []).unwrap();
        forget_browsers(&conn).unwrap();
        forget_browsers(&conn).unwrap();
        let left: i64 = conn.query_row("SELECT COUNT(*) FROM pairings", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }
}
