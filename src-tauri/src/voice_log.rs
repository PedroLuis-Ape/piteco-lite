use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;

use tauri::Manager;

const LOG_FILE: &str = "voice-timings.log";
const MAX_LOG_BYTES: u64 = 5 * 1024 * 1024;
const MAX_LINE_CHARS: usize = 400;

fn append_line(directory: &Path, line: &str) -> std::io::Result<()> {
    fs::create_dir_all(directory)?;
    let path = directory.join(LOG_FILE);
    if fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0) > MAX_LOG_BYTES {
        fs::rename(&path, directory.join(format!("{LOG_FILE}.1")))?;
    }
    let clean: String = line
        .chars()
        .filter(|character| !character.is_control())
        .take(MAX_LINE_CHARS)
        .collect();
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    writeln!(file, "{clean}")
}

/// Keeps the time of each generated audio, so settings can be compared later.
#[tauri::command]
pub fn append_voice_log(app: tauri::AppHandle, line: String) -> Result<(), String> {
    let directory = app
        .path()
        .app_log_dir()
        .map_err(|error| error.to_string())?;
    append_line(&directory, &line).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_one_clean_line_and_rotates_a_full_log() {
        let directory =
            std::env::temp_dir().join(format!("piteco-voice-log-{}", std::process::id()));
        let _ = fs::remove_dir_all(&directory);
        append_line(&directory, "first\nline").unwrap();
        assert_eq!(
            fs::read_to_string(directory.join(LOG_FILE)).unwrap(),
            "firstline\n"
        );

        fs::write(
            directory.join(LOG_FILE),
            vec![b'x'; (MAX_LOG_BYTES + 1) as usize],
        )
        .unwrap();
        append_line(&directory, "next").unwrap();
        assert_eq!(
            fs::read_to_string(directory.join(LOG_FILE)).unwrap(),
            "next\n"
        );
        assert!(directory.join(format!("{LOG_FILE}.1")).exists());
        fs::remove_dir_all(&directory).unwrap();
    }
}
