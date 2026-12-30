//! The Windows title bar and border in the page's own colour, without the icon
//! and name Windows puts there (the taskbar keeps both). Otherwise Windows
//! paints them in its accent colour, which has nothing to do with the app.
//!
//! The page says which colour, as only it knows its theme (`lib/titlebar.ts`).
//! Windows 11 only: Windows 10 refuses the colours and stays as it was.
//! The same file in Dash, Lingo, Flashcards and Prep.

use tauri::WebviewWindow;

/// Called by a window for itself, on load and whenever its theme changes.
#[tauri::command]
pub fn tint_title_bar(window: WebviewWindow, color: [u8; 3]) {
    #[cfg(windows)]
    if window.is_decorated().unwrap_or(false) {
        if let Ok(hwnd) = window.hwnd() {
            windows::tint(hwnd.0, color);
        }
    }
    #[cfg(not(windows))]
    let _ = (window, color);
}

#[cfg_attr(not(windows), allow(dead_code))]
fn is_dark([r, g, b]: [u8; 3]) -> bool {
    299 * u32::from(r) + 587 * u32::from(g) + 114 * u32::from(b) < 128_000
}

/// A hairline that sets the window off from what is behind it.
#[cfg_attr(not(windows), allow(dead_code))]
fn border(color: [u8; 3]) -> [u8; 3] {
    let toward: u32 = if is_dark(color) { 255 } else { 0 };
    color.map(|c| ((u32::from(c) * 86 + toward * 14) / 100) as u8)
}

/// Windows' order: 0x00BBGGRR.
#[cfg_attr(not(windows), allow(dead_code))]
fn colorref([r, g, b]: [u8; 3]) -> u32 {
    u32::from_le_bytes([r, g, b, 0])
}

#[cfg(windows)]
mod windows {
    use std::ffi::c_void;

    const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWA_CAPTION_COLOR: u32 = 35;
    const WTA_NONCLIENT: i32 = 1;
    const WTNCA_NODRAWCAPTION: u32 = 1;
    const WTNCA_NODRAWICON: u32 = 2;

    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(hwnd: *mut c_void, what: u32, value: *const c_void, size: u32) -> i32;
    }
    #[link(name = "uxtheme")]
    extern "system" {
        fn SetWindowThemeAttribute(hwnd: *mut c_void, what: i32, value: *const c_void, size: u32) -> i32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn SendMessageW(hwnd: *mut c_void, message: u32, wparam: usize, lparam: isize) -> isize;
    }
    const WM_GETICON: u32 = 0x7f;
    const WM_SETICON: u32 = 0x80;
    const ICON_SMALL: usize = 0;

    /// Windows hides the icon only once the bar is drawn again, which a new
    /// icon brings about: so it is taken away and the same one put back. The
    /// window keeps it for the taskbar.
    fn redraw_icon(hwnd: *mut c_void) {
        // SAFETY: messages to a live window of ours, with the handle it gave.
        unsafe {
            let icon = SendMessageW(hwnd, WM_GETICON, ICON_SMALL, 0);
            if icon != 0 {
                SendMessageW(hwnd, WM_SETICON, ICON_SMALL, 0);
                SendMessageW(hwnd, WM_SETICON, ICON_SMALL, icon);
            }
        }
    }

    fn set(hwnd: *mut c_void, what: u32, value: u32) {
        // SAFETY: a live window of ours, and a pointer to the four bytes named.
        unsafe { DwmSetWindowAttribute(hwnd, what, (&raw const value).cast(), 4) };
    }

    pub fn tint(hwnd: *mut c_void, color: [u8; 3]) {
        // For the buttons: light on dark, dark on light.
        set(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, super::is_dark(color).into());
        set(hwnd, DWMWA_CAPTION_COLOR, super::colorref(color));
        set(hwnd, DWMWA_BORDER_COLOR, super::colorref(super::border(color)));
        let hide = WTNCA_NODRAWCAPTION | WTNCA_NODRAWICON;
        let options = [hide, hide]; // flags, mask
        // SAFETY: as above, with the eight bytes of a WTA_OPTIONS.
        unsafe { SetWindowThemeAttribute(hwnd, WTA_NONCLIENT, (&raw const options).cast(), 8) };
        redraw_icon(hwnd);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_border_stands_out_from_either_background() {
        assert!(is_dark([18, 18, 18]) && !is_dark([247, 247, 246]));
        assert_eq!(border([0, 0, 0]), [35, 35, 35]);
        assert_eq!(border([255, 255, 255]), [219, 219, 219]);
    }

    #[test]
    fn colours_go_out_in_windows_order() {
        assert_eq!(colorref([0x11, 0x22, 0x33]), 0x0033_2211);
    }
}
