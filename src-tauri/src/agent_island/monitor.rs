use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Monitor};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IslandDisplayInfo {
    pub id: String,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MonitorGeometry {
    pub id: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

pub fn monitor_id(monitor: &Monitor) -> String {
    let pos = monitor.position();
    let size = monitor.size();
    let name = monitor.name().cloned().unwrap_or_else(|| "display".into());
    format!("{name}:{}:{}:{}x{}", pos.x, pos.y, size.width, size.height)
}

pub fn list_displays(app: &AppHandle) -> Vec<IslandDisplayInfo> {
    let primary = app.primary_monitor().ok().flatten();
    let primary_id = primary.as_ref().map(monitor_id);
    let Ok(monitors) = app.available_monitors() else {
        return Vec::new();
    };
    monitors
        .into_iter()
        .enumerate()
        .map(|(index, monitor)| {
            let id = monitor_id(&monitor);
            let pos = monitor.position();
            let size = monitor.size();
            let is_primary =
                primary_id.as_deref() == Some(id.as_str()) || (primary_id.is_none() && index == 0);
            let name = monitor
                .name()
                .cloned()
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| format!("Display {}", index + 1));
            IslandDisplayInfo {
                id,
                name,
                x: pos.x,
                y: pos.y,
                width: size.width,
                height: size.height,
                scale_factor: monitor.scale_factor(),
                is_primary,
            }
        })
        .collect()
}

pub fn select_monitor_geometry(
    displays: &[IslandDisplayInfo],
    target: &str,
    cursor: Option<(i32, i32)>,
) -> Option<MonitorGeometry> {
    if displays.is_empty() {
        return None;
    }
    let chosen = if target == "auto" {
        cursor
            .and_then(|(cx, cy)| {
                displays.iter().find(|d| {
                    cx >= d.x
                        && cx < d.x.saturating_add(d.width as i32)
                        && cy >= d.y
                        && cy < d.y.saturating_add(d.height as i32)
                })
            })
            .or_else(|| displays.iter().find(|d| d.is_primary))
            .unwrap_or(&displays[0])
    } else if target == "primary" || target.trim().is_empty() {
        displays
            .iter()
            .find(|d| d.is_primary)
            .unwrap_or(&displays[0])
    } else {
        displays
            .iter()
            .find(|d| d.id == target)
            .or_else(|| displays.iter().find(|d| d.is_primary))
            .unwrap_or(&displays[0])
    };
    Some(MonitorGeometry {
        id: chosen.id.clone(),
        x: chosen.x,
        y: chosen.y,
        width: chosen.width,
        height: chosen.height,
        scale_factor: chosen.scale_factor,
        is_primary: chosen.is_primary,
    })
}

/// Compute top-center physical window bounds for a logical pill size on the
/// given monitor.
pub fn island_rect_on_monitor(
    geometry: &MonitorGeometry,
    logical_width: f64,
    logical_height: f64,
) -> (i32, i32, u32, u32) {
    let scale = if geometry.scale_factor.is_finite() && geometry.scale_factor > 0.0 {
        geometry.scale_factor
    } else {
        1.0
    };
    let width = (logical_width.max(120.0) * scale).round().max(1.0) as u32;
    let height = (logical_height.max(24.0) * scale).round().max(1.0) as u32;
    let clamped_width = width.min(geometry.width.max(1));
    let x = geometry.x + ((geometry.width as i32 - clamped_width as i32) / 2);
    let y = geometry.y;
    (x, y, clamped_width, height)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_displays() -> Vec<IslandDisplayInfo> {
        vec![
            IslandDisplayInfo {
                id: "primary".into(),
                name: "Primary".into(),
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
                scale_factor: 1.0,
                is_primary: true,
            },
            IslandDisplayInfo {
                id: "secondary".into(),
                name: "Secondary".into(),
                x: 1920,
                y: 0,
                width: 2560,
                height: 1440,
                scale_factor: 1.5,
                is_primary: false,
            },
        ]
    }

    #[test]
    fn centers_island_at_top_with_dpi_scaling() {
        let displays = sample_displays();
        let geom = select_monitor_geometry(&displays, "secondary", None).unwrap();
        let (x, y, w, h) = island_rect_on_monitor(&geom, 420.0, 48.0);
        assert_eq!((w, h), (630, 72));
        assert_eq!(x, 1920 + (2560 - 630) / 2);
        assert_eq!(y, 0);
    }

    #[test]
    fn auto_target_follows_cursor_and_falls_back_to_primary() {
        let displays = sample_displays();
        assert_eq!(
            select_monitor_geometry(&displays, "auto", Some((2200, 120)))
                .unwrap()
                .id,
            "secondary"
        );
        assert_eq!(
            select_monitor_geometry(&displays, "auto", Some((-500, 100)))
                .unwrap()
                .id,
            "primary"
        );
        assert_eq!(
            select_monitor_geometry(&displays, "missing-id", None)
                .unwrap()
                .id,
            "primary"
        );
    }
}
