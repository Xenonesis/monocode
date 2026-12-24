//! Public `pulsecode` command line client for a running PulseCode daemon.
pub mod args;
pub mod commands;
pub mod mcp;

pub use args::{parse, Call, Command};

/// Writes one line without panicking when a caller closes the pipe early.
pub fn write_stdout(text: &str) {
    use std::io::Write;
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{text}");
}

/// Runs the CLI with the arguments after the executable name.
pub fn run(args: Vec<String>) -> i32 {
    if args.first().map(String::as_str) == Some("mcp") {
        return mcp::serve();
    }
    match parse(args) {
        Ok(Command::Help(text)) => {
            write_stdout(&text);
            0
        }
        Ok(Command::Call(call)) => commands::execute(&call),
        Ok(Command::Wait(cmd)) => commands::execute_wait(&cmd),
        Ok(Command::Handoff(cmd)) => commands::execute_handoff(&cmd),
        Err(error) => {
            write_stdout(&serde_json::json!({ "ok": false, "error": error }).to_string());
            1
        }
    }
}
