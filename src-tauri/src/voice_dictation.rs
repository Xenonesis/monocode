#[cfg(target_os = "windows")]
use serde::Serialize;
#[cfg(target_os = "windows")]
use std::io::{BufRead, BufReader, Write};
#[cfg(target_os = "windows")]
use std::process::{Child, Command, Stdio};
#[cfg(target_os = "windows")]
use std::sync::Mutex;
use tauri::{AppHandle, WebviewWindow};
#[cfg(target_os = "windows")]
use tauri::{Emitter, Manager};

#[derive(Default)]
pub struct VoiceDictationState {
    #[cfg(target_os = "windows")]
    child: Mutex<Option<Child>>,
}

#[cfg(target_os = "windows")]
#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum VoiceDictationEvent {
    Ready,
    Interim { text: String },
    Final { text: String },
    Error { message: String },
    Stopped,
}

#[cfg(target_os = "windows")]
const POWERSHELL_DICTATION_SCRIPT: &str = r#"
$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
Add-Type -ReferencedAssemblies System.Speech -TypeDefinition @"
using System;
using System.Speech.Recognition;
using System.Text;

public static class PulseSpeechBridge {
  private static readonly object LockObj = new object();

  private static string EscapeJson(string s) {
    if (s == null) return "";
    var sb = new StringBuilder(s.Length + 8);
    foreach (char c in s) {
      switch (c) {
        case '\\': sb.Append("\\\\"); break;
        case '"': sb.Append("\\\""); break;
        case '\n': sb.Append("\\n"); break;
        case '\r': sb.Append("\\r"); break;
        case '\t': sb.Append("\\t"); break;
        default:
          if (c < ' ') sb.AppendFormat("\\u{0:x4}", (int)c);
          else sb.Append(c);
          break;
      }
    }
    return sb.ToString();
  }

  public static void Emit(string kind, string text) {
    lock (LockObj) {
      if (text == null) {
        Console.Out.WriteLine("{\"type\":\"" + kind + "\"}");
      } else {
        Console.Out.WriteLine("{\"type\":\"" + kind + "\",\"text\":\"" + EscapeJson(text) + "\"}");
      }
      Console.Out.Flush();
    }
  }

  public static void Attach(SpeechRecognitionEngine rec) {
    rec.SpeechHypothesized += (sender, e) => {
      if (e.Result != null && !string.IsNullOrEmpty(e.Result.Text)) {
        Emit("interim", e.Result.Text);
      }
    };
    rec.SpeechRecognized += (sender, e) => {
      if (e.Result != null && !string.IsNullOrEmpty(e.Result.Text)) {
        Emit("final", e.Result.Text);
      }
    };
  }
}
"@
try {
  $culture = if ($env:PULSECODE_SPEECH_LANG) {
    try { [System.Globalization.CultureInfo]::GetCultureInfo($env:PULSECODE_SPEECH_LANG) } catch { $null }
  } else { $null }
  $rec = $null
  if ($culture) {
    try { $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture) } catch { $rec = $null }
  }
  if (-not $rec) {
    $rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  }
  $rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $rec.SetInputToDefaultAudioDevice()
  $rec.BabbleTimeout = [TimeSpan]::FromSeconds(0)
  $rec.InitialSilenceTimeout = [TimeSpan]::FromSeconds(0)
  $rec.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(450)
  $rec.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(600)

  [PulseSpeechBridge]::Attach($rec)

  $rec.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  [PulseSpeechBridge]::Emit("ready", $null)

  while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line -or $line -eq "STOP") { break }
  }
  $rec.RecognizeAsyncCancel()
  $rec.Dispose()
} catch {
  [PulseSpeechBridge]::Emit("error", $_.Exception.Message)
}
"#;

#[cfg(target_os = "windows")]
fn stop_active_child(state: &VoiceDictationState) {
    if let Ok(mut guard) = state.child.lock() {
        if let Some(mut child) = guard.take() {
            if let Some(mut stdin) = child.stdin.take() {
                let _ = writeln!(stdin, "STOP");
                let _ = stdin.flush();
            }
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[tauri::command]
pub fn voice_dictation_start(
    app: AppHandle,
    window: WebviewWindow,
    lang: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let state = app.state::<VoiceDictationState>();
        stop_active_child(&state);

        let mut cmd = Command::new("powershell.exe");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            POWERSHELL_DICTATION_SCRIPT,
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);

        if let Some(lang) = lang.filter(|s| !s.trim().is_empty()) {
            cmd.env("PULSECODE_SPEECH_LANG", lang);
        }

        let mut child = cmd
            .spawn()
            .map_err(|err| format!("Failed to start Windows speech engine: {err}"))?;

        let stdout = child.stdout.take();
        if let Ok(mut guard) = state.child.lock() {
            *guard = Some(child);
        }

        let label = window.label().to_string();
        if let Some(stdout) = stdout {
            std::thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
                        let kind = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        let text = val
                            .get("text")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let message = val
                            .get("message")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let payload = match kind {
                            "ready" => Some(VoiceDictationEvent::Ready),
                            "interim" => Some(VoiceDictationEvent::Interim { text }),
                            "final" => Some(VoiceDictationEvent::Final { text }),
                            "error" => Some(VoiceDictationEvent::Error { message }),
                            _ => None,
                        };
                        if let Some(payload) = payload {
                            let _ = app.emit_to(&label, "voice-dictation:event", payload);
                        }
                    }
                }
                let _ = app.emit_to(
                    &label,
                    "voice-dictation:event",
                    VoiceDictationEvent::Stopped,
                );
            });
        }
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, window, lang);
        Err("Native desktop speech dictation is handled by Web Speech API on this platform.".into())
    }
}

#[tauri::command]
pub fn voice_dictation_stop(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let state = app.state::<VoiceDictationState>();
        stop_active_child(&state);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app;
    Ok(())
}
