use tauri::{AppHandle, PhysicalPosition, PhysicalSize, WebviewWindow};

pub fn is_wayland() -> bool {
    std::env::var_os("WAYLAND_DISPLAY").is_some()
        || std::env::var("XDG_SESSION_TYPE")
            .map(|value| value.eq_ignore_ascii_case("wayland"))
            .unwrap_or(false)
}

pub fn cursor_position() -> Option<(i32, i32)> {
    None
}

pub fn apply_non_activating(window: &WebviewWindow) {
    let _ = window.set_always_on_top(true);
    let _ = window.set_skip_taskbar(true);
    let _ = window.set_decorations(false);
}

pub fn set_focusable(window: &WebviewWindow, focusable: bool) {
    if focusable {
        let _ = window.set_focus();
    }
}

pub fn show_no_activate(window: &WebviewWindow, _focusable: bool) {
    let _ = window.show();
}

pub fn set_ignore_cursor(window: &WebviewWindow, ignore: bool, _focusable: bool) {
    let _ = window.set_ignore_cursor_events(ignore);
}

pub fn is_cursor_over_island(_window: &WebviewWindow, _margin_px: i32) -> Result<bool, String> {
    Ok(false)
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
