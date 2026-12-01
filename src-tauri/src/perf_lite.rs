//! The Lite edition's stand-in for perf.rs: the same function names, no effect.
//!
//! The Personal measurement module reads environment variables, writes a log and can inject a page script. None of
//! that belongs in the public build, so the Lite compiles this file instead (lib.rs, `#[path]`). The command
//! `perf_mark` still exists so a shared page that reports a mark gets an answer instead of an IPC error.

use std::path::PathBuf;

pub fn start() {}

pub fn enabled() -> bool {
    false
}

pub fn bench_root() -> Option<PathBuf> {
    None
}

#[allow(dead_code)]
pub fn set_log_dir(_directory: PathBuf) {}

pub fn mark(_name: &str, _detail: &str) {}

#[tauri::command]
pub fn perf_mark(_name: String, _detail: String) {}

pub fn init_script() -> Option<String> {
    None
}
