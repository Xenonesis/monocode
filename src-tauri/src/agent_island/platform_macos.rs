use objc2::rc::autoreleasepool;
use objc2_app_kit::{NSEvent, NSWindow, NSWindowCollectionBehavior};
use tauri::{AppHandle, PhysicalPosition, PhysicalSize, WebviewWindow};

const SCREEN_SAVER_WINDOW_LEVEL_PLUS_ONE: isize = 1001;

pub fn is_wayland() -> bool {
    false
}

pub fn cursor_position() -> Option<(i32, i32)> {
    autoreleasepool(|_| {
        let location = NSEvent::mouseLocation();
        Some((location.x.round() as i32, location.y.round() as i32))
    })
}

pub fn apply_non_activating(window: &WebviewWindow) {
    let Ok(ns_ptr) = window.ns_window() else {
        return;
    };
    autoreleasepool(|_| unsafe {
        let ns_window = &*(ns_ptr as *const NSWindow);
        let behavior = NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::CanJoinAllApplications
            | NSWindowCollectionBehavior::FullScreenAuxiliary
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle;
        ns_window.setCollectionBehavior(behavior);
        ns_window.setCanHide(false);
        ns_window.setLevel(SCREEN_SAVER_WINDOW_LEVEL_PLUS_ONE);
        ns_window.orderFrontRegardless();
    });
}

pub fn set_focusable(window: &WebviewWindow, focusable: bool) {
    let Ok(ns_ptr) = window.ns_window() else {
        return;
    };
    autoreleasepool(|_| unsafe {
        let ns_window = &*(ns_ptr as *const NSWindow);
        if focusable {
            ns_window.makeKeyWindow();
        } else {
            ns_window.resignKeyWindow();
        }
    });
    if focusable {
        let _ = window.set_focus();
    }
}

pub fn show_no_activate(window: &WebviewWindow, _focusable: bool) {
    let Ok(ns_ptr) = window.ns_window() else {
        return;
    };
    autoreleasepool(|_| unsafe {
        let ns_window = &*(ns_ptr as *const NSWindow);
        ns_window.orderFrontRegardless();
    });
}

pub fn set_ignore_cursor(window: &WebviewWindow, ignore: bool, _focusable: bool) {
    let _ = window.set_ignore_cursor_events(ignore);
}

pub fn is_cursor_over_island(window: &WebviewWindow, margin_px: i32) -> Result<bool, String> {
    autoreleasepool(|_| {
        let visible = window.is_visible().unwrap_or(false);
        if !visible {
            return Ok(false);
        }
        let pos = window.outer_position().map_err(|err| err.to_string())?;
        let size = window.outer_size().map_err(|err| err.to_string())?;
        let Some((cx, cy)) = cursor_position() else {
            return Ok(false);
        };
        let margin = margin_px.clamp(0, 64);
        let inside = cx >= pos.x.saturating_sub(margin)
            && cx
                <= pos
                    .x
                    .saturating_add(size.width as i32)
                    .saturating_add(margin)
            && cy >= pos.y.saturating_sub(margin)
            && cy
                <= pos
                    .y
                    .saturating_add(size.height as i32)
                    .saturating_add(margin);
        Ok(inside)
    })
}

pub fn watch_display_changes(_window: &WebviewWindow) -> Result<(), String> {
    Ok(())
}

pub fn sync_bounds_and_notify(
    app: &AppHandle,
    window: &WebviewWindow,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<(), String> {
    let handle = window.clone();
    app.run_on_main_thread(move || {
        let _ = handle.set_position(PhysicalPosition::new(x, y));
        let _ = handle.set_size(PhysicalSize::new(width, height));
    })
    .map_err(|err| err.to_string())
}

pub fn focus_terminal_by_pid(_pid: Option<u32>) -> bool {
    false
}
