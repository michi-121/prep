//! Tells Windows that the app's icon may have changed. Explorer keeps the
//! picture it once made of a program and its shortcuts, and an installer that
//! replaces them doesn't make it look again: the taskbar went on showing the
//! old icon after an update. So the first run of a version asks for new ones.
//!
//! The same file in Dash, Lingo, Flashcards, Prep and QuickSpace.

/// Call it once, on the first run of a new version. `name` is the product
/// name, which the installer gives the shortcuts. Does nothing off Windows.
pub fn refresh(name: Option<&str>) {
    #[cfg(windows)]
    {
        let shown = windows::files(name.unwrap_or_default());
        std::thread::spawn(move || {
            // Once the window has its button in the taskbar.
            std::thread::sleep(std::time::Duration::from_secs(3));
            windows::renew(&shown);
        });
    }
    #[cfg(not(windows))]
    let _ = name;
}

#[cfg(windows)]
mod windows {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};

    const SHCNE_UPDATEITEM: i32 = 0x2000;
    const SHCNE_ASSOCCHANGED: i32 = 0x0800_0000;
    const SHCNF_IDLIST: u32 = 0;
    const SHCNF_PATHW: u32 = 0x0005;
    const SHCNF_FLUSH: u32 = 0x1000;
    const SHGFI_SYSICONINDEX: u32 = 0x4000;
    const COINIT_APARTMENTTHREADED: u32 = 2;

    #[repr(C)]
    struct FileInfo {
        icon: *mut c_void,
        index: i32,
        attributes: u32,
        display_name: [u16; 260],
        type_name: [u16; 80],
    }

    #[link(name = "shell32")]
    unsafe extern "system" {
        fn SHGetFileInfoW(path: *const u16, attributes: u32, info: *mut FileInfo, size: u32, flags: u32) -> usize;
        fn SHUpdateImageW(path: *const u16, index: i32, flags: u32, image: i32);
        fn SHChangeNotify(event: i32, flags: u32, item1: *const c_void, item2: *const c_void);
    }
    #[link(name = "ole32")]
    unsafe extern "system" {
        fn CoInitializeEx(reserved: *const c_void, how: u32) -> i32;
        fn CoUninitialize();
    }

    /// The program itself and the shortcuts an installer may have made.
    pub fn files(name: &str) -> Vec<PathBuf> {
        let mut all: Vec<PathBuf> = std::env::current_exe().into_iter().collect();
        if !name.is_empty() {
            let link = format!("{name}.lnk");
            for (folder, place) in [
                ("APPDATA", r"Microsoft\Windows\Start Menu\Programs"),
                ("ProgramData", r"Microsoft\Windows\Start Menu\Programs"),
                ("USERPROFILE", "Desktop"),
                ("PUBLIC", "Desktop"),
            ] {
                if let Some(folder) = std::env::var_os(folder) {
                    all.push(Path::new(&folder).join(place).join(&link));
                }
            }
        }
        all.retain(|p| p.is_file());
        all
    }

    pub fn renew(files: &[PathBuf]) {
        // SAFETY: every path is a NUL-ended buffer that outlives its calls, the
        // struct has the layout and size Windows expects (SHFILEINFOW), and COM
        // is left as often as it was entered.
        unsafe {
            let entered = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED) >= 0;
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST | SHCNF_FLUSH, std::ptr::null(), std::ptr::null());
            for file in files {
                let path: Vec<u16> = file.as_os_str().encode_wide().chain([0]).collect();
                let mut info: FileInfo = std::mem::zeroed();
                let size = std::mem::size_of::<FileInfo>() as u32;
                if SHGetFileInfoW(path.as_ptr(), 0, &mut info, size, SHGFI_SYSICONINDEX) != 0 {
                    SHUpdateImageW(path.as_ptr(), 0, 0, info.index);
                }
                SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW | SHCNF_FLUSH, path.as_ptr().cast(), std::ptr::null());
            }
            if entered {
                CoUninitialize();
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn finds_the_program_and_only_shortcuts_that_exist() {
            let exe = std::env::current_exe().unwrap();
            assert_eq!(files("No app is called this"), [exe.clone()]);
            assert_eq!(files(""), [exe.clone()]);
            // Nothing is wrong with asking for a file's icon again.
            renew(&[exe]);
        }
    }
}
