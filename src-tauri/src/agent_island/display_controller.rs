use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

pub const SILENCE_DURATION: Duration = Duration::from_secs(30);
pub const PEEK_DURATION: Duration = Duration::from_millis(3000);
pub const PEEK_COOLDOWN: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DisplayLevel {
    Dormant,
    Compact,
    Visible,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum IslandMode {
    Persistent,
    Quiet,
}

impl Default for IslandMode {
    fn default() -> Self {
        Self::Persistent
    }
}

/// Pure outer display controller for the Agent Dynamic Island.
///
/// Tracks progressive Esc silencing, brief completion peeks with cooldown,
/// and blocking alerts without holding async locks across awaits.
#[derive(Debug)]
pub struct DisplayController {
    level: DisplayLevel,
    mode: IslandMode,
    silence_until: Option<Instant>,
    peek_until: Option<Instant>,
    peek_cooldown: Option<Instant>,
}

impl Default for DisplayController {
    fn default() -> Self {
        Self::new()
    }
}

impl DisplayController {
    pub fn new() -> Self {
        Self {
            level: DisplayLevel::Compact,
            mode: IslandMode::Persistent,
            silence_until: None,
            peek_until: None,
            peek_cooldown: None,
        }
    }

    pub fn current_level(&self) -> DisplayLevel {
        self.level
    }

    pub fn mode(&self) -> IslandMode {
        self.mode
    }

    pub fn set_mode(&mut self, mode: IslandMode) -> Option<DisplayLevel> {
        if self.mode == mode {
            return None;
        }
        self.mode = mode;
        if mode == IslandMode::Persistent && self.level == DisplayLevel::Dormant {
            self.silence_until = None;
            return self.transition(DisplayLevel::Compact);
        }
        None
    }

    pub fn is_silenced(&self, now: Instant) -> bool {
        self.silence_until.map(|until| now < until).unwrap_or(false)
    }

    pub fn set_silenced(&mut self, silenced: bool, now: Instant) -> Option<DisplayLevel> {
        if silenced {
            self.silence_until = Some(now + SILENCE_DURATION);
            self.transition(DisplayLevel::Dormant)
        } else {
            self.silence_until = None;
            if self.mode == IslandMode::Persistent {
                self.transition(DisplayLevel::Compact)
            } else {
                None
            }
        }
    }

    /// Clear silence when the user explicitly toggles the Island back on.
    pub fn force_show(&mut self) -> Option<DisplayLevel> {
        self.silence_until = None;
        self.peek_until = None;
        self.transition(DisplayLevel::Compact)
    }

    #[cfg(test)]
    pub fn force_expand(&mut self) -> Option<DisplayLevel> {
        self.silence_until = None;
        self.peek_until = None;
        self.transition(DisplayLevel::Visible)
    }

    pub fn on_cursor_enter(&mut self, now: Instant) -> Option<DisplayLevel> {
        if self.is_silenced(now) {
            return None;
        }
        if self.level == DisplayLevel::Dormant {
            return self.transition(DisplayLevel::Compact);
        }
        None
    }

    /// Progressive Esc: Visible -> Compact -> Dormant (with 30s silence).
    pub fn on_esc(&mut self, now: Instant) -> Option<DisplayLevel> {
        match self.level {
            DisplayLevel::Visible => self.transition(DisplayLevel::Compact),
            DisplayLevel::Compact => {
                self.silence_until = Some(now + SILENCE_DURATION);
                self.peek_until = None;
                self.transition(DisplayLevel::Dormant)
            }
            DisplayLevel::Dormant => None,
        }
    }

    /// Handle an incoming alert. Returns `(next_level_if_changed, peek_duration)`.
    pub fn on_alert(
        &mut self,
        is_blocking: bool,
        now: Instant,
    ) -> (Option<DisplayLevel>, Option<Duration>) {
        if is_blocking {
            // Blocking approvals/questions override silence so critical work is never lost.
            self.silence_until = None;
            self.peek_until = None;
            return (self.transition(DisplayLevel::Visible), None);
        }

        if self.is_silenced(now) {
            return (None, None);
        }

        if self.level == DisplayLevel::Dormant {
            let cooling_down = self.peek_cooldown.map(|until| now < until).unwrap_or(false);
            if cooling_down {
                return (None, None);
            }
            self.peek_until = Some(now + PEEK_DURATION);
            self.peek_cooldown = Some(now + PEEK_COOLDOWN);
            return (self.transition(DisplayLevel::Compact), Some(PEEK_DURATION));
        }

        (None, None)
    }

    /// Expire an active peek if the user did not interact with it.
    pub fn expire_peek(&mut self, now: Instant) -> Option<DisplayLevel> {
        let Some(until) = self.peek_until else {
            return None;
        };
        if now < until {
            return None;
        }
        self.peek_until = None;
        if self.level == DisplayLevel::Compact && self.mode == IslandMode::Quiet {
            return self.transition(DisplayLevel::Dormant);
        }
        None
    }

    /// Sync the controller with workspace state without stealing focus or
    /// overriding an explicit Esc silence window for non-blocking changes.
    pub fn reconcile(
        &mut self,
        has_blocking: bool,
        has_active: bool,
        now: Instant,
    ) -> Option<DisplayLevel> {
        if !self.is_silenced(now) && self.silence_until.is_some() {
            self.silence_until = None;
        }
        if has_blocking {
            self.silence_until = None;
            self.peek_until = None;
            return self.transition(DisplayLevel::Visible);
        }
        if self.is_silenced(now) {
            return None;
        }
        if self.mode == IslandMode::Persistent && self.level == DisplayLevel::Dormant {
            return self.transition(DisplayLevel::Compact);
        }
        if self.mode == IslandMode::Quiet
            && !has_active
            && self.peek_until.map(|until| now >= until).unwrap_or(true)
            && self.level == DisplayLevel::Compact
        {
            self.peek_until = None;
            return self.transition(DisplayLevel::Dormant);
        }
        None
    }

    fn transition(&mut self, next: DisplayLevel) -> Option<DisplayLevel> {
        if self.level == next {
            None
        } else {
            self.level = next;
            Some(next)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_level_serializes_camel_case() {
        assert_eq!(
            serde_json::to_value(DisplayLevel::Dormant).unwrap(),
            serde_json::json!("dormant")
        );
        assert_eq!(
            serde_json::to_value(DisplayLevel::Compact).unwrap(),
            serde_json::json!("compact")
        );
        assert_eq!(
            serde_json::to_value(DisplayLevel::Visible).unwrap(),
            serde_json::json!("visible")
        );
    }

    #[test]
    fn progressive_esc_collapses_then_silences_for_30_seconds() {
        let mut ctrl = DisplayController::new();
        let t0 = Instant::now();
        ctrl.force_expand();
        assert_eq!(ctrl.on_esc(t0), Some(DisplayLevel::Compact));
        assert!(!ctrl.is_silenced(t0));

        assert_eq!(ctrl.on_esc(t0), Some(DisplayLevel::Dormant));
        assert!(ctrl.is_silenced(t0 + Duration::from_secs(10)));
        assert_eq!(ctrl.on_cursor_enter(t0 + Duration::from_secs(10)), None);
        assert!(!ctrl.is_silenced(t0 + SILENCE_DURATION));
        assert_eq!(
            ctrl.on_cursor_enter(t0 + SILENCE_DURATION),
            Some(DisplayLevel::Compact)
        );
    }

    #[test]
    fn blocking_alert_overrides_silence() {
        let mut ctrl = DisplayController::new();
        let t0 = Instant::now();
        ctrl.on_esc(t0);
        assert_eq!(ctrl.current_level(), DisplayLevel::Dormant);
        let (next, peek) = ctrl.on_alert(true, t0 + Duration::from_secs(1));
        assert_eq!(next, Some(DisplayLevel::Visible));
        assert_eq!(peek, None);
        assert!(!ctrl.is_silenced(t0 + Duration::from_secs(1)));
    }

    #[test]
    fn quiet_mode_peek_respects_duration_and_cooldown() {
        let mut ctrl = DisplayController::new();
        let t0 = Instant::now();
        ctrl.set_mode(IslandMode::Quiet);
        ctrl.on_esc(t0);
        ctrl.silence_until = None;

        let (next, peek) = ctrl.on_alert(false, t0);
        assert_eq!(next, Some(DisplayLevel::Compact));
        assert_eq!(peek, Some(PEEK_DURATION));
        assert_eq!(ctrl.expire_peek(t0 + Duration::from_millis(500)), None);
        assert_eq!(
            ctrl.expire_peek(t0 + PEEK_DURATION),
            Some(DisplayLevel::Dormant)
        );

        let (second, _) = ctrl.on_alert(false, t0 + Duration::from_secs(5));
        assert_eq!(second, None);

        let (after_cooldown, _) = ctrl.on_alert(false, t0 + PEEK_COOLDOWN);
        assert_eq!(after_cooldown, Some(DisplayLevel::Compact));
    }
}
