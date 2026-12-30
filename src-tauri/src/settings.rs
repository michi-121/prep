//! Preferences, as one JSON file in the per-user app config directory.
//!
//! Every field has a default, so a file written by an older build still loads
//! once new fields appear. Values coming back from the UI are clamped in
//! [`Settings::sanitized`] before they are stored or acted on.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::dragout;

const FILE: &str = "settings.json";

/// ⌘⌥P on macOS, Ctrl+Alt+P elsewhere. Dash, Lingo and Flashcards own
/// Ctrl+Shift+Space, Ctrl+Shift+L and Ctrl+Alt+F. On Swiss keyboards AltGr is
/// Ctrl+Alt, and AltGr+P types nothing.
pub const DEFAULT_HOTKEY: &str = "CommandOrControl+Alt+P";

/// What a pack can be written in: LANGUAGES in src/lib/pack/language.ts (a
/// test there keeps the two lists the same). A pack may also be "auto".
pub const LANGUAGES: &[&str] = &["de-CH", "de-DE", "en-GB", "en-US", "fr-CH", "it-CH", "es"];
pub const AUTO_LANGUAGE: &str = "auto";

/// The overlay's tabs: OVERLAY_MODES in src/lib/app/native.ts.
pub const OVERLAY_MODES: &[&str] = &["practise", "guide", "runs", "drop"];

/// The app's colours, Settings → look: COLORWAYS in src/lib/app/native.ts,
/// drawn by styles/tokens.css. The first is the default.
pub const COLORWAYS: &[&str] = &["plum", "ink", "lagoon", "berry", "slate", "espresso"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    // --- overlay ---
    pub hotkey: String,
    /// "small" | "normal" | "large", on top of the size that follows the screen.
    pub overlay_size: String,
    pub overlay_hide_on_blur: bool,
    pub overlay_topmost_watch: bool,
    // --- claude (docs/RUNNER.md) ---
    /// Where Claude Code is; None finds it. Only a native file dialog sets
    /// this: Rust starts this program.
    pub claude_path: Option<String>,
    /// "opus" | "sonnet" | "fable" | a full model name. Goes on a command
    /// line, see [`valid_model`].
    pub model: String,
    /// "medium" | "high"
    pub effort: String,
    pub repair_rounds: u32,
    pub timeout_minutes: u32,
    /// Minutes without output before a run counts as stuck.
    pub stall_minutes: u32,
    /// Whether `claude` gets the API settings in the environment
    /// (claude::API_ENV). None until the user has chosen: Prep never chooses.
    pub use_env_sign_in: Option<bool>,
    /// What older versions stored. Only "on" was the user's choice.
    #[serde(rename = "useApiKey", skip_serializing)]
    pub old_use_api_key: bool,
    pub keep_run_logs: bool,
    // --- chat ---
    /// As `model`, for questions in a pack's chat.
    pub chat_model: String,
    /// "low" | "medium" | "high"
    pub chat_effort: String,
    /// The panel beside a pack, and its width in CSS px.
    pub chat_open: bool,
    pub chat_width: u32,
    // --- new packs ---
    pub pack_language: String,
    pub terms_language: Option<String>,
    /// DEPTHS and AMOUNTS in src/lib/pack/schema.ts.
    pub depth: String,
    pub exercise_amount: String,
    pub auto_export: bool,
    /// What a pack is dragged out of the library as: one of dragout::KINDS.
    pub drag_out: String,
    // --- practice ---
    pub shuffle_options: bool,
    pub exam_mode: bool,
    /// Questions per overlay round.
    pub overlay_round: u32,
    // --- look ---
    /// "system" | "light" | "dark"
    pub theme: String,
    pub eye_comfort: bool,
    /// One of [`COLORWAYS`].
    pub colorway: String,
    /// "full" | "calm" | "off": how much the screens animate. Calm keeps the
    /// feedback and drops celebrations and page morphs.
    pub motion: String,
    /// Percent: how large the guide, the exercises and previews are shown.
    pub doc_zoom: u32,
    /// They use the whole width of the window.
    pub doc_wide: bool,
    /// How the library is sorted: one of [`LIBRARY_SORTS`].
    pub library_sort: String,
    /// The subjects that are folded up in it.
    pub library_folded: Vec<String>,
    /// "Practise next" above the packs, and the day it was put away for
    /// (YYYYMMDD, or empty).
    pub practise_next: bool,
    pub practise_hidden_on: String,
    // --- data ---
    /// The packs folder; None is Documents/Prep. Only a native folder dialog
    /// sets this.
    pub packs_dir: Option<String>,
    pub auto_backup: bool,
    pub backups_kept: u32,
    // --- system ---
    pub check_updates: bool,
    /// Start with the computer. Kept here as well as in the OS, because
    /// installing a new version by hand runs the old uninstaller, and that
    /// deletes the login item; at launch the app puts it back. None until the
    /// app has first seen what the OS has.
    pub autostart: Option<bool>,
    // --- the overlay's choices (changed through [`OverlayPref`]) ---
    /// The pack the overlay practises; None until one is picked.
    pub overlay_pack: Option<String>,
    /// One of [`OVERLAY_MODES`].
    pub overlay_mode: String,
    /// The version whose "What's new" the user has seen (or that was first
    /// installed): the card shows what came after it. Empty on a first start.
    pub last_seen_version: String,
    /// The version that started last. A start from the login item stays in the
    /// tray, but the first start of a new version shows the window: after an
    /// update the installer starts the app with the arguments the old one had,
    /// which is the login item's "--hidden" when it was started at sign-in.
    pub last_run_version: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            hotkey: DEFAULT_HOTKEY.into(),
            overlay_size: "normal".into(),
            overlay_hide_on_blur: true,
            overlay_topmost_watch: false,
            claude_path: None,
            model: "opus".into(),
            effort: "high".into(),
            repair_rounds: 2,
            timeout_minutes: 40,
            stall_minutes: 10,
            use_env_sign_in: None,
            old_use_api_key: false,
            keep_run_logs: true,
            chat_model: "opus".into(),
            chat_effort: "medium".into(),
            chat_open: false,
            chat_width: 380,
            pack_language: "de-CH".into(),
            terms_language: None,
            depth: "normal".into(),
            exercise_amount: "normal".into(),
            auto_export: true,
            drag_out: dragout::FILES.into(),
            shuffle_options: true,
            exam_mode: false,
            overlay_round: 10,
            theme: "system".into(),
            eye_comfort: false,
            colorway: COLORWAYS[0].into(),
            motion: "full".into(),
            doc_zoom: 100,
            doc_wide: false,
            library_sort: "exam".into(),
            library_folded: Vec::new(),
            practise_next: true,
            practise_hidden_on: String::new(),
            packs_dir: None,
            auto_backup: true,
            backups_kept: 2,
            check_updates: true,
            autostart: None,
            overlay_pack: None,
            overlay_mode: "practise".into(),
            last_seen_version: String::new(),
            last_run_version: String::new(),
        }
    }
}

/// SORTS in src/lib/app/library.ts.
pub const LIBRARY_SORTS: &[&str] = &["exam", "recent", "name"];

fn one_of(value: &str, allowed: &[&str], fallback: &str) -> String {
    if allowed.contains(&value) { value.into() } else { fallback.into() }
}

/// A global hotkey without a modifier would fire on every press of that key in
/// every app, so one is required.
pub fn has_modifier(accelerator: &str) -> bool {
    let parts: Vec<&str> = accelerator.split('+').map(str::trim).collect();
    parts.len() >= 2
        && parts[..parts.len() - 1].iter().all(|p| {
            matches!(
                p.to_ascii_lowercase().as_str(),
                "commandorcontrol" | "cmdorctrl" | "command" | "cmd" | "control" | "ctrl" | "alt"
                    | "option" | "shift" | "super" | "meta"
            )
        })
        && !parts[parts.len() - 1].is_empty()
}

/// "1.2.3", nothing else.
pub fn is_version(v: &str) -> bool {
    let parts: Vec<&str> = v.split('.').collect();
    v.len() <= 20 && parts.len() == 3 && parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
}

/// A model alias or full name ("opus", "claude-opus-5-5", "…[1m]"). It becomes
/// an argument of `claude`, which on an npm install goes through cmd.exe: no
/// spaces, quotes, `%`, `&` and the like, and no leading dash, so it can't be
/// read as a flag.
pub fn valid_model(m: &str) -> bool {
    m.len() <= 100
        && m.starts_with(|c: char| c.is_ascii_alphanumeric())
        && m.chars().all(|c| c.is_ascii_alphanumeric() || "-._[]".contains(c))
}

/// A pack's id as Rust makes them (a UUID): never a path.
pub fn valid_pack_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

impl Settings {
    pub fn sanitized(mut self) -> Self {
        let d = Settings::default();
        self.hotkey = self.hotkey.trim().chars().take(64).collect();
        if !has_modifier(&self.hotkey) {
            self.hotkey = d.hotkey;
        }
        self.overlay_size = one_of(&self.overlay_size, &["small", "normal", "large"], "normal");

        self.claude_path = self.claude_path.filter(|p| !p.trim().is_empty());
        if std::mem::take(&mut self.old_use_api_key) {
            self.use_env_sign_in = self.use_env_sign_in.or(Some(true));
        }
        self.model = self.model.trim().to_string();
        if !valid_model(&self.model) {
            self.model = d.model;
        }
        self.effort = one_of(&self.effort, &["medium", "high"], "high");
        self.repair_rounds = self.repair_rounds.min(3);
        self.timeout_minutes = self.timeout_minutes.clamp(5, 240);
        self.stall_minutes = self.stall_minutes.clamp(2, 60);

        self.chat_model = self.chat_model.trim().to_string();
        if !valid_model(&self.chat_model) {
            self.chat_model = d.chat_model;
        }
        self.chat_effort = one_of(&self.chat_effort, &["low", "medium", "high"], "medium");
        self.chat_width = self.chat_width.clamp(300, 900);

        if self.pack_language != AUTO_LANGUAGE {
            self.pack_language = one_of(&self.pack_language, LANGUAGES, "de-CH");
        }
        self.terms_language = self.terms_language.filter(|l| LANGUAGES.contains(&l.as_str()));
        self.depth = one_of(&self.depth, &["compact", "normal", "thorough"], "normal");
        self.exercise_amount = one_of(&self.exercise_amount, &["fewer", "normal", "more"], "normal");

        self.drag_out = one_of(&self.drag_out, dragout::KINDS, dragout::FILES);
        self.overlay_round = self.overlay_round.clamp(1, 100);
        self.theme = one_of(&self.theme, &["system", "light", "dark"], "system");
        self.colorway = one_of(&self.colorway, COLORWAYS, COLORWAYS[0]);
        self.motion = one_of(&self.motion, &["full", "calm", "off"], "full");
        self.doc_zoom = self.doc_zoom.clamp(50, 300);
        self.library_sort = one_of(&self.library_sort, LIBRARY_SORTS, "exam");
        // A subject has 100 characters at most.
        self.library_folded.retain(|s| s.chars().count() <= 100);
        self.library_folded.truncate(200);
        if self.practise_hidden_on.len() != 8 || !self.practise_hidden_on.bytes().all(|b| b.is_ascii_digit()) {
            self.practise_hidden_on = String::new();
        }
        self.packs_dir = self.packs_dir.filter(|p| !p.trim().is_empty());
        // Data is always backed up. Older versions could turn it off.
        self.auto_backup = true;
        self.backups_kept = self.backups_kept.clamp(1, 90);

        self.overlay_pack = self.overlay_pack.filter(|id| valid_pack_id(id));
        self.overlay_mode = one_of(&self.overlay_mode, OVERLAY_MODES, "practise");
        if !is_version(&self.last_seen_version) {
            self.last_seen_version = String::new();
        }
        if !is_version(&self.last_run_version) {
            self.last_run_version = String::new();
        }
        self
    }

    /// The fields only their own commands change, taken from `prev`. That
    /// keeps a stale copy in the Settings screen from undoing them, and the
    /// UI from naming a program or folder for Rust to use.
    pub fn keep_own_fields(&mut self, prev: &Settings) {
        self.claude_path = prev.claude_path.clone();
        self.packs_dir = prev.packs_dir.clone();
        self.autostart = prev.autostart;
        self.overlay_pack = prev.overlay_pack.clone();
        self.overlay_mode = prev.overlay_mode.clone();
        self.last_seen_version = prev.last_seen_version.clone();
        self.last_run_version = prev.last_run_version.clone();
    }

    pub fn with(mut self, pref: OverlayPref) -> Self {
        match pref {
            OverlayPref::OverlayPack(id) => self.overlay_pack = id,
            OverlayPref::OverlayMode(mode) => self.overlay_mode = mode,
        }
        self.sanitized()
    }
}

/// One of the overlay's choices: `{"key": .., "value": ..}`. The command that
/// takes them is open to the overlay, and it can change nothing else.
#[derive(Debug, Deserialize)]
#[serde(tag = "key", content = "value", rename_all = "camelCase")]
pub enum OverlayPref {
    OverlayPack(Option<String>),
    OverlayMode(String),
}

/// Whether the login item should be on at launch.
///
/// `on`: the OS will start the app. `registered`: the app's entry exists at
/// all — on Windows it can exist and still be off, when it was turned off in
/// Task Manager's Startup apps, and that choice is the user's to keep.
pub fn autostart_wanted(stored: Option<bool>, on: bool, registered: bool) -> bool {
    match stored {
        // Missing entry, stored "on": an installer took it. Put it back.
        Some(true) => on || !registered,
        // First launch, stored "off", or turned off in Task Manager: the OS
        // has the last word.
        _ => on,
    }
}

pub fn path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join(FILE))
        .map_err(|e| e.to_string())
}

pub fn load(app: &AppHandle) -> Settings {
    path(app)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|raw| serde_json::from_str::<Settings>(&raw).ok())
        .unwrap_or_default()
        .sanitized()
}

pub fn store(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let p = path(app)?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    // Write-then-rename, so a crash mid-write never leaves half a file.
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn practise_next_shows_until_it_is_put_away() {
        let old: Settings = serde_json::from_str("{}").unwrap();
        assert!(old.practise_next && old.practise_hidden_on.is_empty());
        let day = |d: &str| Settings { practise_hidden_on: d.into(), ..Settings::default() }.sanitized().practise_hidden_on;
        assert_eq!(day("20261230"), "20261230");
        assert_eq!(day("tomorrow"), "");
    }

    #[test]
    fn the_defaults_are_already_clean() {
        assert_eq!(Settings::default().sanitized(), Settings::default());
    }

    #[test]
    fn out_of_range_values_are_pulled_back() {
        let s = Settings {
            hotkey: "   ".into(),
            overlay_size: "huge".into(),
            model: "opus && calc".into(),
            effort: "max".into(),
            repair_rounds: 50,
            timeout_minutes: 0,
            stall_minutes: 10_000,
            pack_language: "klingon".into(),
            terms_language: Some("auto".into()),
            depth: "deep".into(),
            exercise_amount: "all".into(),
            drag_out: "exe".into(),
            overlay_round: 0,
            theme: "neon".into(),
            colorway: "neon".into(),
            motion: "wobbly".into(),
            doc_zoom: 5000,
            chat_model: "--bare".into(),
            chat_effort: "max".into(),
            chat_width: 1,
            backups_kept: 0,
            claude_path: Some("  ".into()),
            packs_dir: Some(String::new()),
            overlay_pack: Some("../../etc".into()),
            overlay_mode: "sideways".into(),
            ..Settings::default()
        }
        .sanitized();
        assert_eq!(
            s,
            Settings {
                repair_rounds: 3,
                timeout_minutes: 5,
                stall_minutes: 60,
                overlay_round: 1,
                doc_zoom: 300,
                chat_width: 300,
                backups_kept: 1,
                ..Settings::default()
            }
        );
    }

    #[test]
    fn good_values_stay() {
        let s = Settings {
            model: "claude-opus-5-5[1m]".into(),
            effort: "medium".into(),
            repair_rounds: 0,
            pack_language: "auto".into(),
            terms_language: Some("en-GB".into()),
            depth: "thorough".into(),
            exercise_amount: "more".into(),
            motion: "calm".into(),
            colorway: "lagoon".into(),
            overlay_pack: Some("3f2b8c1e-0000-4000-8000-000000000000".into()),
            overlay_mode: "drop".into(),
            ..Settings::default()
        };
        assert_eq!(s.clone().sanitized(), s);
    }

    #[test]
    fn a_model_is_safe_on_a_command_line() {
        for ok in ["opus", "sonnet", "fable", "claude-opus-5-5", "claude-opus-5-5[1m]", "claude-3.5_x"] {
            assert!(valid_model(ok), "{ok}");
        }
        for bad in ["", "--dangerously-skip-permissions", "-p", "a b", "a\"b", "a%PATH%", "a&b", "a\nb", "a/b", "ü", &"a".repeat(101)] {
            assert!(!valid_model(bad), "{bad}");
        }
    }

    #[test]
    fn an_old_file_with_missing_or_removed_fields_still_loads() {
        let s: Settings = serde_json::from_str(r#"{"theme":"dark","somethingOld":20}"#).unwrap();
        assert_eq!(s, Settings { theme: "dark".into(), ..Settings::default() });
        assert_eq!(s.autostart, None);
    }

    #[test]
    fn only_a_chosen_api_key_is_carried_over() {
        let read = |raw: &str| serde_json::from_str::<Settings>(raw).unwrap().sanitized();
        assert_eq!(read(r#"{"useApiKey":true}"#).use_env_sign_in, Some(true));
        assert_eq!(read(r#"{"useApiKey":false}"#).use_env_sign_in, None);
        assert_eq!(read(r#"{"useApiKey":true,"useEnvSignIn":false}"#).use_env_sign_in, Some(false));
        let again = serde_json::to_string(&read(r#"{"useApiKey":true}"#)).unwrap();
        assert!(again.contains(r#""useEnvSignIn":true"#) && !again.contains("useApiKey"));
    }

    #[test]
    fn a_hotkey_needs_a_modifier() {
        assert!(has_modifier("CommandOrControl+Alt+P"));
        assert!(has_modifier("Shift+F9"));
        assert!(!has_modifier("A"));
        assert!(!has_modifier("Space"));
        assert!(!has_modifier("Foo+A"));
        let s = Settings { hotkey: "Space".into(), ..Settings::default() }.sanitized();
        assert_eq!(s.hotkey, DEFAULT_HOTKEY);
    }

    #[test]
    fn autostart_survives_a_reinstall_but_not_a_user_choice() {
        // The installer deleted the entry: back on.
        assert!(autostart_wanted(Some(true), false, false));
        // Turned off in Task Manager (entry still there): stays off.
        assert!(!autostart_wanted(Some(true), false, true));
        // Turned off in Settings: stays off.
        assert!(!autostart_wanted(Some(false), false, false));
        // First launch: take what the OS has.
        assert!(autostart_wanted(None, true, true));
        assert!(!autostart_wanted(None, false, false));
    }

    #[test]
    fn the_overlay_changes_its_own_choices_and_nothing_else() {
        let pref = |json: &str| serde_json::from_str::<OverlayPref>(json).unwrap();
        let s = Settings::default()
            .with(pref(r#"{"key":"overlayPack","value":"abc-1"}"#))
            .with(pref(r#"{"key":"overlayMode","value":"runs"}"#));
        assert_eq!(s.overlay_pack.as_deref(), Some("abc-1"));
        assert_eq!(s.overlay_mode, "runs");
        for mode in OVERLAY_MODES {
            let json = format!(r#"{{"key":"overlayMode","value":"{mode}"}}"#);
            assert_eq!(s.clone().with(pref(&json)).overlay_mode, *mode);
        }
        assert_eq!(s.clone().with(pref(r#"{"key":"overlayPack","value":null}"#)).overlay_pack, None);
        assert_eq!(s.clone().with(pref(r#"{"key":"overlayPack","value":"..\\x"}"#)).overlay_pack, None);
        assert_eq!(s.with(pref(r#"{"key":"overlayMode","value":"cards"}"#)).overlay_mode, "practise");
        assert!(serde_json::from_str::<OverlayPref>(r#"{"key":"theme","value":"dark"}"#).is_err());
        assert!(serde_json::from_str::<OverlayPref>(r#"{"key":"claudePath","value":"C:\\evil.exe"}"#).is_err());
    }

    #[test]
    fn a_settings_save_cannot_name_a_program_or_folder() {
        let prev = Settings {
            claude_path: Some("C:/Users/x/.local/bin/claude.exe".into()),
            packs_dir: None,
            autostart: Some(true),
            overlay_pack: Some("p".into()),
            overlay_mode: "runs".into(),
            last_seen_version: "0.1.0".into(),
            last_run_version: "0.1.0".into(),
            ..Settings::default()
        };
        let mut next = Settings {
            theme: "dark".into(),
            claude_path: Some("C:/evil.exe".into()),
            packs_dir: Some("C:/Windows".into()),
            ..Settings::default()
        };
        next.keep_own_fields(&prev);
        assert_eq!(next, Settings { theme: "dark".into(), ..prev });
    }

    #[test]
    fn the_version_seen_is_a_version_or_nothing() {
        for bad in ["1.2", "1.2.3.4", "v1.2.3", "1.2.x", "../../x", " 1.2.3"] {
            let s = Settings { last_seen_version: bad.into(), ..Settings::default() }.sanitized();
            assert_eq!(s.last_seen_version, "", "{bad}");
        }
        let s = Settings { last_seen_version: "0.1.20".into(), ..Settings::default() }.sanitized();
        assert_eq!(s.last_seen_version, "0.1.20");
        let json = serde_json::to_string(&s).unwrap();
        assert!(json.contains("\"lastSeenVersion\":\"0.1.20\""), "{json}");
    }
}
