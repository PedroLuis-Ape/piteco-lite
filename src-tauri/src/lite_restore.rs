//! Restoring a Piteco Lite backup (the SQLite file written by "Cópia de segurança"), Lite edition only.
//!
//! Three steps, so the current library is never overwritten by a file that was not checked and confirmed:
//!
//! 1. `lite_restore_pick_and_stage`: the student picks the file in the system dialog. Only that one file is copied
//!    into `<app data>/restore/staged.db` (never a `-wal`/`-shm` next to it), then checked read-only: SQLite
//!    header, `integrity_check`, the Lite's tables, the Lite edition mark and a schema no newer than this app. The
//!    answer is a summary (folders, lists, cards) for the student to confirm.
//! 2. `lite_restore_commit`: writes `restore/RESTORE-PENDING` and restarts the app.
//! 3. `apply_pending_restore` (startup, before the database is opened): the current `piteco.db` and its `-wal`/`-shm`
//!    move to `backups/antes-de-restaurar-<time>/`, and the staged file takes its place. Nothing is deleted.
//!
//! `lite_restore_discard` drops a staged file that was not confirmed.
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use sqlx::{sqlite::SqliteConnectOptions, ConnectOptions, Connection, Row};
use tauri::{AppHandle, Manager, Runtime};

use crate::database_guardian::DATABASE_FILENAME;

/// The newest migration this build knows (lib.rs). A backup from a newer Lite cannot be opened by this one.
pub const MAX_KNOWN_MIGRATION: i64 = 29;
const MAX_BACKUP_BYTES: u64 = 4 * 1024 * 1024 * 1024;
const RESTORE_DIR: &str = "restore";
const STAGED: &str = "staged.db";
const PENDING: &str = "RESTORE-PENDING";

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct RestoreSummary {
    pub folders: i64,
    pub lists: i64,
    pub cards: i64,
    pub schema: i64,
    pub bytes: u64,
}

fn storage_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|error| error.to_string())
}

fn has_sqlite_header(path: &Path) -> bool {
    let mut header = [0u8; 16];
    fs::File::open(path).and_then(|mut file| file.read_exact(&mut header)).is_ok() && &header == b"SQLite format 3\0"
}

/// Copies one file into the restore folder and checks it. Never touches the live database.
pub async fn stage_backup(source: &Path, root: &Path) -> Result<RestoreSummary, String> {
    let meta = fs::metadata(source).map_err(|_| "Não deu para ler o arquivo escolhido.".to_string())?;
    if !meta.is_file() || meta.len() < 1024 || meta.len() > MAX_BACKUP_BYTES {
        return Err("Este arquivo não é uma cópia de segurança do Piteco Lite.".into());
    }
    if !has_sqlite_header(source) {
        return Err("Este arquivo não é uma cópia de segurança do Piteco Lite.".into());
    }
    let dir = root.join(RESTORE_DIR);
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let staged = dir.join(STAGED);
    fs::copy(source, &staged).map_err(|_| "Não deu para copiar o arquivo escolhido.".to_string())?;
    match check_staged(&staged).await {
        Ok(mut summary) => {
            summary.bytes = meta.len();
            Ok(summary)
        }
        Err(message) => {
            let _ = fs::remove_dir_all(&dir);
            Err(message)
        }
    }
}

async fn check_staged(staged: &Path) -> Result<RestoreSummary, String> {
    let not_lite = || "Este arquivo não é uma cópia de segurança do Piteco Lite.".to_string();
    let options = SqliteConnectOptions::new().filename(staged).read_only(true).create_if_missing(false).disable_statement_logging();
    let mut connection = sqlx::SqliteConnection::connect_with(&options).await.map_err(|_| not_lite())?;
    let integrity: String = sqlx::query_scalar("PRAGMA integrity_check").fetch_one(&mut connection).await.map_err(|_| not_lite())?;
    if integrity != "ok" {
        return Err("A cópia de segurança está danificada (falhou na verificação de integridade). Nada foi alterado.".into());
    }
    for table in ["local_schema_meta", "profiles", "institutions", "folders", "lists", "flashcards", "_sqlx_migrations"] {
        let exists: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?")
            .bind(table)
            .fetch_one(&mut connection)
            .await
            .map_err(|_| not_lite())?;
        if exists != 1 {
            return Err(not_lite());
        }
    }
    let edition: Option<String> = sqlx::query_scalar("SELECT value FROM local_schema_meta WHERE key = 'edition' LIMIT 1")
        .fetch_optional(&mut connection)
        .await
        .map_err(|_| not_lite())?;
    if edition.as_deref() != Some("lite") {
        return Err("Esta cópia não é do Piteco Lite (talvez seja de outro aplicativo). Nada foi alterado.".into());
    }
    let schema: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(version), 0) FROM _sqlx_migrations WHERE success = 1")
        .fetch_one(&mut connection)
        .await
        .map_err(|_| not_lite())?;
    if schema > MAX_KNOWN_MIGRATION {
        return Err("Esta cópia foi feita por uma versão mais nova do Piteco Lite. Atualize o app e tente de novo.".into());
    }
    let count = |sql: &'static str| sqlx::query(sql);
    let mut numbers = Vec::new();
    for sql in [
        "SELECT COUNT(*) AS n FROM folders WHERE deleted_at IS NULL",
        "SELECT COUNT(*) AS n FROM lists WHERE deleted_at IS NULL",
        "SELECT COUNT(*) AS n FROM flashcards WHERE deleted_at IS NULL",
    ] {
        let row = count(sql).fetch_one(&mut connection).await.map_err(|_| not_lite())?;
        numbers.push(row.try_get::<i64, _>("n").map_err(|_| not_lite())?);
    }
    connection.close().await.ok();
    Ok(RestoreSummary { folders: numbers[0], lists: numbers[1], cards: numbers[2], schema, bytes: 0 })
}

/// Startup: puts a confirmed backup in place of the current database, keeping the current one aside.
pub fn apply_pending_restore(root: &Path) -> Result<Option<PathBuf>, String> {
    let dir = root.join(RESTORE_DIR);
    let pending = dir.join(PENDING);
    let staged = dir.join(STAGED);
    if !pending.is_file() {
        return Ok(None);
    }
    if !staged.is_file() || !has_sqlite_header(&staged) {
        let _ = fs::remove_file(&pending);
        return Err("A restauração foi cancelada: o arquivo preparado sumiu. A biblioteca atual foi mantida.".into());
    }
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let keep = root.join("backups").join(format!("antes-de-restaurar-{stamp}"));
    fs::create_dir_all(&keep).map_err(|error| error.to_string())?;
    for suffix in ["", "-wal", "-shm"] {
        let current = root.join(format!("{DATABASE_FILENAME}{suffix}"));
        if current.exists() {
            fs::rename(&current, keep.join(format!("{DATABASE_FILENAME}{suffix}"))).map_err(|error| error.to_string())?;
        }
    }
    if let Err(error) = fs::rename(&staged, root.join(DATABASE_FILENAME)) {
        // Put the current library back exactly as it was.
        for suffix in ["", "-wal", "-shm"] {
            let kept = keep.join(format!("{DATABASE_FILENAME}{suffix}"));
            if kept.exists() {
                let _ = fs::rename(&kept, root.join(format!("{DATABASE_FILENAME}{suffix}")));
            }
        }
        return Err(error.to_string());
    }
    let _ = fs::remove_dir_all(&dir);
    Ok(Some(keep))
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
#[tauri::command]
pub async fn lite_restore_pick_and_stage(window: tauri::Window<tauri::Wry>) -> Result<Option<RestoreSummary>, String> {
    use tauri_plugin_dialog::{DialogExt, FilePath};
    let (sender, receiver) = tokio::sync::oneshot::channel::<Option<FilePath>>();
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Escolha a cópia de segurança do Piteco Lite")
        .add_filter("Cópia de segurança do Piteco", &["db", "sqlite"])
        .pick_file(move |file| {
            let _ = sender.send(file);
        });
    let Some(file) = receiver.await.map_err(|_| "a janela de escolha fechou sem resposta".to_string())? else {
        return Ok(None);
    };
    let path = file.simplified().into_path().map_err(|error| error.to_string())?;
    let root = storage_root(window.app_handle())?;
    if path.starts_with(&root) {
        return Err("Escolha uma cópia salva fora da pasta do app.".into());
    }
    stage_backup(&path, &root).await.map(Some)
}

#[cfg(any(target_os = "android", target_os = "ios"))]
#[tauri::command]
pub async fn lite_restore_pick_and_stage() -> Result<Option<RestoreSummary>, String> {
    Err("Restaurar no celular ainda não está disponível.".into())
}

#[tauri::command]
pub async fn lite_restore_commit<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    let dir = storage_root(&app)?.join(RESTORE_DIR);
    if !dir.join(STAGED).is_file() {
        return Err("Nenhuma cópia preparada para restaurar.".into());
    }
    fs::write(dir.join(PENDING), b"lite-restore-v1\n").map_err(|error| error.to_string())?;
    app.restart();
}

#[tauri::command]
pub async fn lite_restore_discard<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    let _ = fs::remove_dir_all(storage_root(&app)?.join(RESTORE_DIR));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn make_db(path: &Path, edition: Option<&str>, migration: i64) {
        let options = SqliteConnectOptions::new().filename(path).create_if_missing(true);
        let mut c = sqlx::SqliteConnection::connect_with(&options).await.unwrap();
        for sql in [
            "CREATE TABLE local_schema_meta (key TEXT PRIMARY KEY, value TEXT)",
            "CREATE TABLE profiles (id TEXT)",
            "CREATE TABLE institutions (id TEXT, deleted_at TEXT)",
            "CREATE TABLE folders (id TEXT, deleted_at TEXT)",
            "CREATE TABLE lists (id TEXT, deleted_at TEXT)",
            "CREATE TABLE flashcards (id TEXT, deleted_at TEXT)",
            "CREATE TABLE _sqlx_migrations (version INTEGER, success INTEGER)",
            "INSERT INTO flashcards VALUES ('a', NULL), ('b', NULL), ('c', '2026')",
            "INSERT INTO lists VALUES ('l', NULL)",
            "CREATE TABLE padding (x BLOB)",
            "INSERT INTO padding VALUES (zeroblob(4096))",
        ] {
            sqlx::query(sql).execute(&mut c).await.unwrap();
        }
        sqlx::query("INSERT INTO _sqlx_migrations VALUES (?, 1)").bind(migration).execute(&mut c).await.unwrap();
        if let Some(edition) = edition {
            sqlx::query("INSERT INTO local_schema_meta VALUES ('edition', ?)").bind(edition).execute(&mut c).await.unwrap();
        }
        c.close().await.unwrap();
    }

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("piteco-lite-restore-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn stages_a_lite_backup_and_swaps_it_in_keeping_the_current_library() {
        let root = temp("ok");
        let backup = root.join("outside.db");
        make_db(&backup, Some("lite"), 29).await;
        fs::write(root.join(DATABASE_FILENAME), b"current library").unwrap();
        fs::write(root.join(format!("{DATABASE_FILENAME}-wal")), b"current wal").unwrap();
        let summary = stage_backup(&backup, &root).await.unwrap();
        assert_eq!((summary.lists, summary.cards), (1, 2));
        assert_eq!(fs::read(root.join(DATABASE_FILENAME)).unwrap(), b"current library");
        fs::write(root.join(RESTORE_DIR).join(PENDING), b"x").unwrap();
        let kept = apply_pending_restore(&root).unwrap().unwrap();
        assert!(has_sqlite_header(&root.join(DATABASE_FILENAME)));
        assert_eq!(fs::read(kept.join(DATABASE_FILENAME)).unwrap(), b"current library");
        assert_eq!(fs::read(kept.join(format!("{DATABASE_FILENAME}-wal"))).unwrap(), b"current wal");
        assert!(!root.join(RESTORE_DIR).exists());
    }

    #[tokio::test]
    async fn refuses_a_personal_or_newer_or_foreign_file() {
        let root = temp("refuse");
        let personal = root.join("personal.db");
        make_db(&personal, None, 29).await;
        assert!(stage_backup(&personal, &root).await.is_err());
        let newer = root.join("newer.db");
        make_db(&newer, Some("lite"), 30).await;
        assert!(stage_backup(&newer, &root).await.unwrap_err().contains("mais nova"));
        let text = root.join("x.db");
        fs::write(&text, vec![b'a'; 4096]).unwrap();
        assert!(stage_backup(&text, &root).await.is_err());
        assert!(!root.join(RESTORE_DIR).exists());
    }

    #[test]
    fn nothing_pending_changes_nothing() {
        let root = temp("none");
        fs::write(root.join(DATABASE_FILENAME), b"current").unwrap();
        assert!(apply_pending_restore(&root).unwrap().is_none());
        assert_eq!(fs::read(root.join(DATABASE_FILENAME)).unwrap(), b"current");
    }
}
