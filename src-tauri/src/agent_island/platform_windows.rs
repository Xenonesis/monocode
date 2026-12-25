use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use tokio::sync::mpsc;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows_sys::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetAncestor, GetCursorPos, GetForegroundWindow, GetWindow, GetWindowLongPtrW,
    GetWindowRect, GetWindowThreadProcessId, IsWindowVisible, SetForegroundWindow,
    SetWindowLongPtrW, SetWindowPos, ShowWindow, WindowFromPoint, GA_ROOT, GWL_EXSTYLE,
    GW_HWNDPREV, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
    SW_RESTORE, SW_SHOWNOACTIVATE, WM_DISPLAYCHANGE, WM_DPICHANGED, WM_NCDESTROY, WS_EX_LAYERED,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
};

const DISPLAY_SUBCLASS_ID: usize = 0x5043_4953; // "PCIS"

pub fn is_wayland() -> bool {
    false
}

pub fn cursor_position() -> Option<(i32, i32)> {
    let mut point = POINT { x: 0, y: 0 };
    if unsafe { GetCursorPos(&mut point) } != 0 {
        Some((point.x, point.y))
    } else {
        None
    }
}

unsafe fn apply_ex_style(hwnd: HWND, ignore_cursor: Option<bool>, focusable: bool) {
    let current = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as usize;
    let mut next = current | WS_EX_TOOLWINDOW as usize;
    if focusable {
        next &= !(WS_EX_NOACTIVATE as usize);
    } else {
        next |= WS_EX_NOACTIVATE as usize;
    }
    match ignore_cursor {
        Some(true) => next |= WS_EX_TRANSPARENT as usize | WS_EX_LAYERED as usize,
        // Clear WS_EX_LAYERED alongside WS_EX_TRANSPARENT so Windows never clips
        // hit-testing to the window's initial 48px layered surface after resize.
        Some(false) => next &= !(WS_EX_TRANSPARENT as usize | WS_EX_LAYERED as usize),
        None => {}
    }
    if next != current {
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next as isize);
        let _ = SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
    }
}

pub fn apply_non_activating(window: &WebviewWindow) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    unsafe {
        // Manage GWL_EXSTYLE directly in Win32 instead of calling tao's
        // set_focusable/set_ignore_cursor_events, which recompute styles from
        // cached WindowFlags and can wipe WS_EX_TOOLWINDOW or emit SW_HIDE.
        apply_ex_style(hwnd.0 as HWND, None, false);
    }
}

pub fn show_no_activate(window: &WebviewWindow, focusable: bool) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = hwnd.0 as HWND;
    unsafe {
        apply_ex_style(hwnd, None, focusable);
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
    }
}

pub fn set_focusable(window: &WebviewWindow, focusable: bool) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = hwnd.0 as HWND;
    let needs_activation = unsafe {
        let current = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as usize;
        let was_noactivate = (current & WS_EX_NOACTIVATE as usize) != 0;
        apply_ex_style(hwnd, None, focusable);
        if focusable {
            let fg_changed = GetForegroundWindow() != hwnd;
            if fg_changed {
                let _ = SetForegroundWindow(hwnd);
            }
            was_noactivate || fg_changed
        } else {
            false
        }
    };
    if focusable && needs_activation {
        let _ = window.set_focus();
        let handle = window.clone();
        let _ = window.app_handle().run_on_main_thread(move || {
            let _ = handle.with_webview(|webview| unsafe {
                use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC;
                let _ = webview
                    .controller()
                    .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            });
        });
    }
}

pub fn set_ignore_cursor(window: &WebviewWindow, ignore: bool, focusable: bool) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    unsafe {
        apply_ex_style(hwnd.0 as HWND, Some(ignore), focusable);
    }
}

pub fn is_cursor_over_island(window: &WebviewWindow, margin_px: i32) -> Result<bool, String> {
    let hwnd = window.hwnd().map_err(|err| err.to_string())?.0 as HWND;
    if unsafe { IsWindowVisible(hwnd) } == 0 {
        return Ok(false);
    }
    let Some((x, y)) = cursor_position() else {
        return Ok(false);
    };
    let mut rect = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    if unsafe { GetWindowRect(hwnd, &mut rect) } == 0 {
        return Ok(false);
    }
    let margin = margin_px.clamp(0, 64);
    let inside = x >= rect.left.saturating_sub(margin)
        && x <= rect.right.saturating_add(margin)
        && y >= rect.top.saturating_sub(margin)
        && y <= rect.bottom.saturating_add(margin);
    if !inside {
        return Ok(false);
    }

    // Walk up the Z-order above the Island (bounded to 256 windows). A hit on
    // a window below is fine because the Island runs click-through when idle.
    let hit = unsafe { GetAncestor(WindowFromPoint(POINT { x, y }), GA_ROOT) };
    if hit.is_null() || hit == hwnd {
        return Ok(true);
    }
    let mut above = hwnd;
    for _ in 0..256 {
        above = unsafe { GetWindow(above, GW_HWNDPREV) };
        if above.is_null() {
            return Ok(true);
        }
        if above == hit {
            return Ok(false);
        }
    }
    Ok(false)
}

pub fn watch_display_changes(window: &WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|err| err.to_string())?.0 as HWND;
    let (sender, mut changes) = mpsc::channel::<()>(1);
    let sender = Box::into_raw(Box::new(sender));
    if unsafe {
        SetWindowSubclass(
            hwnd,
            Some(display_event),
            DISPLAY_SUBCLASS_ID,
            sender as usize,
        )
    } == 0
    {
        unsafe { drop(Box::from_raw(sender)) };
        return Err("Could not subscribe to Windows display changes".to_string());
    }

    let app = window.app_handle().clone();
    tauri::async_runtime::spawn(async move {
        while changes.recv().await.is_some() {
            tokio::time::sleep(Duration::from_millis(150)).await;
            let _ = changes.try_recv();
            let _ = app.emit(super::EVENT_DISPLAY_CHANGED, ());
        }
    });
    Ok(())
}

unsafe extern "system" fn display_event(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    id: usize,
    sender: usize,
) -> LRESULT {
    let sender = sender as *mut mpsc::Sender<()>;
    match message {
        WM_DISPLAYCHANGE | WM_DPICHANGED => {
            if !sender.is_null() {
                let _ = unsafe { &*sender }.try_send(());
            }
        }
        WM_NCDESTROY => unsafe {
            RemoveWindowSubclass(hwnd, Some(display_event), id);
            if !sender.is_null() {
                drop(Box::from_raw(sender));
            }
        },
        _ => {}
    }
    unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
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
    let _ = app.run_on_main_thread(move || {
        let _ = handle.set_position(PhysicalPosition::new(x, y));
        let _ = handle.set_size(PhysicalSize::new(width, height));
        let _ = handle.with_webview(|webview| unsafe {
            let _ = webview.controller().NotifyParentWindowPositionChanged();
        });
    });
    Ok(())
}

pub fn focus_terminal_by_pid(pid: Option<u32>) -> bool {
    let Some(target_pid) = pid else {
        return false;
    };
    struct Search {
        pid: u32,
        found: HWND,
    }
    unsafe extern "system" fn find_window(hwnd: HWND, lparam: LPARAM) -> i32 {
        let search = &mut *(lparam as *mut Search);
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let mut window_pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut window_pid);
        if window_pid == search.pid {
            search.found = hwnd;
            return 0;
        }
        1
    }
    let mut search = Search {
        pid: target_pid,
        found: std::ptr::null_mut(),
    };
    unsafe {
        EnumWindows(Some(find_window), &mut search as *mut Search as LPARAM);
        if !search.found.is_null() {
            let _ = ShowWindow(search.found, SW_RESTORE);
            let _ = SetForegroundWindow(search.found);
            return true;
        }
    }
    false
}
