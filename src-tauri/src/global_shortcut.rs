use std::str::FromStr;

use tauri::AppHandle;
use tauri_plugin_global_shortcut::{Modifiers, Shortcut, ShortcutEvent, ShortcutState};

pub const DEFAULT_QUICK_PROMPT_SHORTCUT: &str = if cfg!(target_os = "macos") {
    "Command+Shift+Space"
} else {
    "Control+Shift+Space"
};

pub fn parse_shortcut(value: &str) -> Result<Shortcut, String> {
    let shortcut = Shortcut::from_str(value).map_err(|err| err.to_string())?;
    if !shortcut
        .mods
        .intersects(Modifiers::SUPER | Modifiers::CONTROL)
    {
        return Err("Use Command or Control with another key.".into());
    }
    Ok(shortcut)
}

pub fn init(app: &AppHandle) -> tauri::Result<()> {
    app.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, shortcut, event: ShortcutEvent| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                // Hop off the OS callback frame (required on macOS Carbon and
                // keeps Windows hotkey hooks responsive).
                let app = app.clone();
                let pressed = *shortcut;
                std::thread::spawn(move || {
                    #[cfg(target_os = "macos")]
                    if crate::quick_composer::matches_shortcut(&app, &pressed) {
                        crate::quick_composer::on_shortcut_pressed(&app);
                        return;
                    }
                    if crate::agent_island::matches_shortcut(&app, &pressed) {
                        crate::agent_island::on_shortcut_pressed(&app);
                    }
                });
            })
            .build(),
    )?;
    Ok(())
}
