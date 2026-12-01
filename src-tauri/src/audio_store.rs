//! The generated voice, kept as files named by what they are.
//!
//! An audio is identified by a key the app makes from its content ("supertonic-3:sha256:<64 hex>": the text, the
//! language, the voice, the speed and the model). The file is named by that hash, so the same audio is the same file on
//! every device, it is never written twice, and nothing here knows what is inside it. Only that exact key shape is
//! accepted, so a name coming from the page can never point anywhere else.
//!
//! The folder is `audio/` inside the app's data directory, which is part of what the personal backup copies.

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Once;
use std::time::SystemTime;

use serde::Serialize;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::Manager;

const FOLDER: &str = "audio";
const EXTENSION: &str = "opus";
const KEY_HEADER: &str = "x-audio-key";
/// A generated phrase is a few KB of Opus; anything near this is not one.
const MAX_BYTES: usize = 8 * 1024 * 1024;

/// "supertonic-3:sha256:<64 hex>" -> the 64 hex. Anything else is refused.
fn hash_of(key: &str) -> Result<&str, String> {
    let mut parts = key.split(':');
    let (Some(model), Some(algorithm), Some(hash), None) =
        (parts.next(), parts.next(), parts.next(), parts.next())
    else {
        return Err("invalid audio key".into());
    };
    let model_ok = !model.is_empty()
        && model.len() <= 40
        && model.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'.' | b'_' | b'-')
        });
    let hash_ok = hash.len() == 64
        && hash
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte));
    if algorithm != "sha256" || !model_ok || !hash_ok {
        return Err("invalid audio key".into());
    }
    Ok(hash)
}

fn file_of(directory: &Path, key: &str) -> Result<PathBuf, String> {
    Ok(directory.join(format!("{}.{EXTENSION}", hash_of(key)?)))
}

pub fn has_in(directory: &Path, key: &str) -> Result<bool, String> {
    Ok(file_of(directory, key)?.is_file())
}

pub fn get_in(directory: &Path, key: &str) -> Result<Vec<u8>, String> {
    fs::read(file_of(directory, key)?).map_err(|error| error.to_string())
}

/// Writes the audio unless it is already there. The first one stays: a name is never overwritten. Returns whether it wrote.
pub fn put_in(directory: &Path, key: &str, bytes: &[u8]) -> Result<bool, String> {
    if bytes.is_empty() || bytes.len() > MAX_BYTES {
        return Err("invalid audio size".into());
    }
    let target = file_of(directory, key)?;
    if target.is_file() {
        return Ok(false);
    }
    fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    // Written whole under another name and then renamed: a crash leaves no half audio under a real name.
    let partial = directory.join(format!("{}.part", hash_of(key)?));
    let result = (|| -> std::io::Result<()> {
        let mut file = File::create(&partial)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        fs::rename(&partial, &target)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&partial);
        return Err(error.to_string());
    }
    Ok(true)
}

pub fn delete_in(directory: &Path, key: &str) -> Result<bool, String> {
    match fs::remove_file(file_of(directory, key)?) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.to_string()),
    }
}

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct AudioStats {
    pub count: u64,
    pub bytes: u64,
}

fn audio_files(directory: &Path) -> Vec<(PathBuf, u64, SystemTime)> {
    let Ok(entries) = fs::read_dir(directory) else {
        return Vec::new();
    };
    entries
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .path()
                .extension()
                .is_some_and(|extension| extension == EXTENSION)
        })
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            meta.is_file().then(|| {
                (
                    entry.path(),
                    meta.len(),
                    meta.modified().unwrap_or(SystemTime::UNIX_EPOCH),
                )
            })
        })
        .collect()
}

/// The hash of every audio stored, so the page can ask "is it there?" thousands of times without a call each.
pub fn list_in(directory: &Path) -> Vec<String> {
    audio_files(directory)
        .into_iter()
        .filter_map(|(path, _, _)| {
            path.file_stem()
                .and_then(|stem| stem.to_str())
                .map(str::to_owned)
        })
        .collect()
}

pub fn stats_in(directory: &Path) -> AudioStats {
    let files = audio_files(directory);
    AudioStats {
        count: files.len() as u64,
        bytes: files.iter().map(|(_, size, _)| size).sum(),
    }
}

/// Deletes the oldest audios until the folder fits the limit. Returns how many it deleted.
pub fn enforce_limit_in(directory: &Path, limit_bytes: u64) -> u64 {
    let mut files = audio_files(directory);
    let mut total: u64 = files.iter().map(|(_, size, _)| size).sum();
    files.sort_by_key(|(_, _, modified)| *modified);
    let mut deleted = 0;
    for (path, size, _) in files {
        if total <= limit_bytes {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            total -= size;
            deleted += 1;
        }
    }
    deleted
}

/// A name that is not a finished audio (left by a crash) is removed on the way.
pub fn sweep_partials_in(directory: &Path) {
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        if entry
            .path()
            .extension()
            .is_some_and(|extension| extension == "part")
        {
            let _ = fs::remove_file(entry.path());
        }
    }
}

static SWEEP: Once = Once::new();

/// The audio folder. What a crash left half written is removed once per run, not on every call: the folder holds
/// thousands of files and the page asks about each of them.
fn directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join(FOLDER);
    SWEEP.call_once(|| sweep_partials_in(&path));
    Ok(path)
}

#[tauri::command(async)]
pub fn audio_has(app: tauri::AppHandle, key: String) -> Result<bool, String> {
    has_in(&directory(&app)?, &key)
}

#[tauri::command(async)]
pub fn audio_get(app: tauri::AppHandle, key: String) -> Result<Response, String> {
    get_in(&directory(&app)?, &key).map(Response::new)
}

/// The audio travels as the raw body of the call, with its key in a header: no JSON array of numbers.
#[tauri::command(async)]
pub fn audio_put(app: tauri::AppHandle, request: Request<'_>) -> Result<bool, String> {
    let key = request
        .headers()
        .get(KEY_HEADER)
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| "missing audio key".to_string())?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("the audio must be sent as raw bytes".into());
    };
    put_in(&directory(&app)?, key, bytes)
}

#[tauri::command(async)]
pub fn audio_delete(app: tauri::AppHandle, key: String) -> Result<bool, String> {
    delete_in(&directory(&app)?, &key)
}

#[tauri::command(async)]
pub fn audio_list(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    Ok(list_in(&directory(&app)?))
}

#[tauri::command(async)]
pub fn audio_stats(app: tauri::AppHandle) -> Result<AudioStats, String> {
    Ok(stats_in(&directory(&app)?))
}

#[tauri::command(async)]
pub fn audio_enforce_limit(app: tauri::AppHandle, limit_bytes: u64) -> Result<u64, String> {
    Ok(enforce_limit_in(&directory(&app)?, limit_bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    const HASH: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    fn temp(name: &str) -> PathBuf {
        let directory =
            std::env::temp_dir().join(format!("piteco-audio-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&directory);
        directory
    }

    fn key(hash: &str) -> String {
        format!("supertonic-3:sha256:{hash}")
    }

    #[test]
    fn only_the_exact_key_shape_is_accepted() {
        assert_eq!(hash_of(&key(HASH)), Ok(HASH));
        for bad in [
            "",
            "supertonic-3",
            &format!("supertonic-3:sha256:{}", &HASH[..63]),
            &format!("supertonic-3:sha256:{}A", &HASH[..63]),
            &format!("supertonic-3:md5:{HASH}"),
            &format!("../x:sha256:{HASH}"),
            &format!("Super:sha256:{HASH}"),
            &format!("supertonic-3:sha256:{HASH}:extra"),
            &format!("supertonic-3:sha256:../../{}", &HASH[..58]),
            "supertonic-3:sha256:..\\..\\windows\\system32\\config\\sam0000000000000000000000000000000000",
        ] {
            assert!(hash_of(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn keeps_what_it_is_given_and_never_overwrites() {
        let directory = temp("put");
        assert_eq!(has_in(&directory, &key(HASH)), Ok(false));
        assert_eq!(put_in(&directory, &key(HASH), b"first"), Ok(true));
        assert_eq!(put_in(&directory, &key(HASH), b"second"), Ok(false));
        assert_eq!(get_in(&directory, &key(HASH)), Ok(b"first".to_vec()));
        assert_eq!(has_in(&directory, &key(HASH)), Ok(true));
        assert!(directory.join(format!("{HASH}.opus")).is_file());
        assert!(!directory.join(format!("{HASH}.part")).exists());
        assert!(put_in(&directory, &key(HASH), b"").is_err());
        assert!(put_in(&directory, &key(&"b".repeat(64)), &vec![0u8; MAX_BYTES + 1]).is_err());
        assert_eq!(delete_in(&directory, &key(HASH)), Ok(true));
        assert_eq!(delete_in(&directory, &key(HASH)), Ok(false));
        let _ = fs::remove_dir_all(&directory);
    }

    #[test]
    fn counts_and_makes_room_by_deleting_the_oldest() {
        let directory = temp("limit");
        for (index, letter) in ["a", "b", "c", "d"].iter().enumerate() {
            put_in(&directory, &key(&letter.repeat(64)), &vec![1u8; 100]).unwrap();
            // Different modification times, oldest first.
            let file = File::options()
                .write(true)
                .open(directory.join(format!("{}.opus", letter.repeat(64))))
                .unwrap();
            file.set_modified(
                SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1000 + index as u64),
            )
            .unwrap();
        }
        assert_eq!(
            stats_in(&directory),
            AudioStats {
                count: 4,
                bytes: 400
            }
        );
        let mut listed = list_in(&directory);
        listed.sort();
        assert_eq!(
            listed,
            vec![
                "a".repeat(64),
                "b".repeat(64),
                "c".repeat(64),
                "d".repeat(64)
            ]
        );
        assert_eq!(enforce_limit_in(&directory, 1000), 0);
        assert_eq!(enforce_limit_in(&directory, 250), 2);
        assert_eq!(
            stats_in(&directory),
            AudioStats {
                count: 2,
                bytes: 200
            }
        );
        assert_eq!(has_in(&directory, &key(&"a".repeat(64))), Ok(false));
        assert_eq!(has_in(&directory, &key(&"d".repeat(64))), Ok(true));
        let _ = fs::remove_dir_all(&directory);
    }

    #[test]
    fn a_half_written_audio_is_swept_and_never_counted() {
        let directory = temp("sweep");
        fs::create_dir_all(&directory).unwrap();
        fs::write(directory.join(format!("{HASH}.part")), b"half").unwrap();
        assert_eq!(stats_in(&directory).count, 0);
        sweep_partials_in(&directory);
        assert!(!directory.join(format!("{HASH}.part")).exists());
        let _ = fs::remove_dir_all(&directory);
    }
}
