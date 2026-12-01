//! Cross-platform protection for the one personal SQLite library.
//!
//! The platform chooses the storage root; this module enforces the same
//! SQLite and owner checks on Windows and Android without cloud access.
use std::{
    error::Error,
    fs,
    io::{self, ErrorKind},
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sqlx::{Connection, Row, SqliteConnection};
#[cfg(any(target_os = "android", feature = "lite"))]
use tauri::Manager;

pub const DATABASE_FILENAME: &str = "piteco.db";
/// The marker of the Personal library. The Lite writes its own marker and refuses any folder holding this one.
pub const PERSONAL_GUARDIAN_FILENAME: &str = "piteco-library.guardian.json";
#[cfg(feature = "lite")]
pub const GUARDIAN_FILENAME: &str = "piteco-lite.guardian.json";
#[cfg(feature = "lite")]
pub const BOOTSTRAP_FILENAME: &str = "piteco-lite.guardian.bootstrap";
const LOCAL_OWNER_ID: &str = "local-admin";

#[derive(Debug, Serialize, Deserialize)]
struct Marker {
    format_version: u32,
    storage_root: String,
    database_filename: String,
    owner_id: String,
    database_identity: String,
    registered_at_unix_seconds: u64,
}

pub async fn validate_database_at(
    database: &Path,
    storage_root: &Path,
) -> Result<(), Box<dyn Error>> {
    if !database.is_file() {
        return Err(io::Error::new(
            ErrorKind::Other,
            format!(
                "PITECO_DATABASE_GUARDIAN: personal SQLite database is missing at {}",
                database.display()
            ),
        )
        .into());
    }
    let institutions = validate_sqlite(database).await?;
    let marker_path = storage_root.join(GUARDIAN_FILENAME);
    if institutions == 0 && !marker_path.is_file() {
        return Err(io::Error::new(
            ErrorKind::Other,
            format!(
                "PITECO_DATABASE_GUARDIAN: refusing empty personal database at {}",
                database.display()
            ),
        )
        .into());
    }

    let marker = write_marker_if_absent(&marker_path, storage_root)?;
    validate_marker(&marker, &marker_path, database, storage_root)
}

/// The first Android launch is the only case where an absent database is
/// allowed. The bootstrap file makes that allowance explicit and survives a
/// process crash without turning an existing personal library into a new one.
pub async fn prepare_first_run_at(
    database: &Path,
    storage_root: &Path,
) -> Result<(), Box<dyn Error>> {
    if database.is_file() || storage_root.join(GUARDIAN_FILENAME).is_file() {
        return validate_database_at(database, storage_root).await;
    }

    fs::create_dir_all(storage_root)?;
    let bootstrap_path = storage_root.join(BOOTSTRAP_FILENAME);
    let payload = b"piteco-android-first-run-v1\n";
    match fs::OpenOptions::new().write(true).create_new(true).open(&bootstrap_path) {
        Ok(mut file) => {
            use std::io::Write;
            file.write_all(payload)?;
            file.sync_all()?;
            Ok(())
        }
        Err(error) if error.kind() == ErrorKind::AlreadyExists => Err(io::Error::new(
            ErrorKind::Other,
            format!(
                "PITECO_DATABASE_GUARDIAN: incomplete Android first-run bootstrap at {}; database was not created",
                bootstrap_path.display()
            ),
        ).into()),
        Err(error) => Err(error.into()),
    }
}

/// Completes the Android first-run registration after tauri-plugin-sql has
/// created and migrated the database. An empty database is accepted only when
/// the setup phase left the bootstrap marker in the same app-data directory.
pub async fn register_first_run_at(
    database: &Path,
    storage_root: &Path,
) -> Result<(), Box<dyn Error>> {
    let marker_path = storage_root.join(GUARDIAN_FILENAME);
    if marker_path.is_file() {
        return validate_database_at(database, storage_root).await;
    }
    if !database.is_file() {
        return Err(io::Error::new(
            ErrorKind::Other,
            format!(
                "PITECO_DATABASE_GUARDIAN: Android database was not created at {}",
                database.display()
            ),
        )
        .into());
    }

    let bootstrap_path = storage_root.join(BOOTSTRAP_FILENAME);
    validate_sqlite(database).await?;
    if !bootstrap_path.is_file() {
        // This preserves the normal rule for an already-existing database and
        // rejects an empty database that was never explicitly bootstrapped.
        return validate_database_at(database, storage_root).await;
    }

    let marker = write_marker_if_absent(&marker_path, storage_root)?;
    validate_marker(&marker, &marker_path, database, storage_root)?;
    let _ = fs::remove_file(&bootstrap_path);
    Ok(())
}

fn write_marker_if_absent(
    marker_path: &Path,
    storage_root: &Path,
) -> Result<Marker, Box<dyn Error>> {
    let marker = Marker {
        format_version: 1,
        storage_root: storage_root.to_string_lossy().into_owned(),
        database_filename: DATABASE_FILENAME.to_string(),
        owner_id: LOCAL_OWNER_ID.to_string(),
        database_identity: format!(
            "piteco-{:#x}-{:x}",
            SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs(),
            std::process::id()
        ),
        registered_at_unix_seconds: SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs(),
    };
    let bytes = serde_json::to_vec_pretty(&marker)?;
    match fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(marker_path)
    {
        Ok(mut file) => {
            use std::io::Write;
            file.write_all(&bytes)?;
            file.sync_all()?;
            Ok(marker)
        }
        Err(error) if error.kind() == ErrorKind::AlreadyExists => {
            Ok(serde_json::from_str(&fs::read_to_string(marker_path)?)?)
        }
        Err(error) => Err(error.into()),
    }
}

fn validate_marker(
    marker: &Marker,
    marker_path: &Path,
    database: &Path,
    storage_root: &Path,
) -> Result<(), Box<dyn Error>> {
    if marker.format_version != 1
        || marker.storage_root != storage_root.to_string_lossy()
        || marker.database_filename != DATABASE_FILENAME
        || marker.owner_id != LOCAL_OWNER_ID
        || marker.database_identity.trim().is_empty()
    {
        return Err(io::Error::new(
            ErrorKind::Other,
            format!(
                "PITECO_DATABASE_GUARDIAN: marker {} does not identify {}",
                marker_path.display(),
                database.display()
            ),
        )
        .into());
    }
    Ok(())
}

async fn validate_sqlite(path: &Path) -> Result<i64, Box<dyn Error>> {
    let options = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .create_if_missing(false);
    let mut connection = SqliteConnection::connect_with(&options).await?;
    crate::perf::mark("guardian-open", "");
    let integrity = sqlx::query_scalar::<_, String>("PRAGMA integrity_check")
        .fetch_one(&mut connection)
        .await?;
    crate::perf::mark("guardian-integrity-check", "");
    if integrity != "ok" {
        return Err(io::Error::new(
            ErrorKind::Other,
            format!("PITECO_DATABASE_GUARDIAN: integrity_check returned {integrity}"),
        )
        .into());
    }
    let foreign_keys = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&mut connection)
        .await?;
    crate::perf::mark("guardian-foreign-key-check", "");
    if !foreign_keys.is_empty() {
        return Err(io::Error::new(
            ErrorKind::Other,
            format!(
                "PITECO_DATABASE_GUARDIAN: foreign_key_check found {} errors",
                foreign_keys.len()
            ),
        )
        .into());
    }
    for table in [
        "local_schema_meta",
        "profiles",
        "institutions",
        "folders",
        "lists",
        "flashcards",
    ] {
        let exists = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .bind(table)
        .fetch_one(&mut connection)
        .await?;
        if exists != 1 {
            return Err(io::Error::new(
                ErrorKind::Other,
                format!("PITECO_DATABASE_GUARDIAN: required table {table} is missing"),
            )
            .into());
        }
    }
    let schema = sqlx::query_scalar::<_, String>(
        "SELECT value FROM local_schema_meta WHERE key = 'schema_version' LIMIT 1",
    )
    .fetch_optional(&mut connection)
    .await?;
    if schema
        .as_deref()
        .and_then(|value| value.parse::<u32>().ok())
        .is_none()
    {
        return Err(io::Error::new(
            ErrorKind::Other,
            "PITECO_DATABASE_GUARDIAN: schema version is missing or invalid",
        )
        .into());
    }
    let owner = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM profiles WHERE id = ?")
        .bind(LOCAL_OWNER_ID)
        .fetch_one(&mut connection)
        .await?;
    if owner != 1 {
        return Err(io::Error::new(
            ErrorKind::Other,
            "PITECO_DATABASE_GUARDIAN: permanent local owner profile is missing",
        )
        .into());
    }
    let institutions = sqlx::query(
        "SELECT COUNT(*) AS n FROM institutions WHERE owner_id = ? AND deleted_at IS NULL",
    )
    .bind(LOCAL_OWNER_ID)
    .fetch_one(&mut connection)
    .await?
    .try_get::<i64, _>("n")?;
    connection.close().await?;
    Ok(institutions)
}

#[tauri::command]
pub async fn database_guardian_register_first_run(app: tauri::AppHandle) -> Result<(), String> {
    // The Lite starts with an empty library on every platform, like the first Android launch of the Personal app.
    #[cfg(any(target_os = "android", feature = "lite"))]
    {
        let storage_root = app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?;
        let database = storage_root.join(DATABASE_FILENAME);
        register_first_run_at(&database, &storage_root)
            .await
            .map_err(|error| error.to_string())?;
    }
    #[cfg(not(any(target_os = "android", feature = "lite")))]
    {
        let _ = app;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::{Connection, SqliteConnection};

    /// CP1: the bundled SQLite is built with SQLITE_DEFAULT_WAL_SYNCHRONOUS=1 (src-tauri/.cargo/config.toml), so a
    /// WAL connection writes with synchronous=NORMAL (1) with no PRAGMA anywhere in the app.
    #[tokio::test]
    async fn wal_connections_default_to_synchronous_normal() {
        let directory = std::env::temp_dir().join(format!("piteco-sync-default-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&directory);
        std::fs::create_dir_all(&directory).unwrap();
        let options = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(directory.join("t.db"))
            .create_if_missing(true)
            .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal);
        // SQLite applies the WAL default when it opens a file that is already in WAL mode (like the real library),
        // so create the file in WAL first and check on a second connection.
        SqliteConnection::connect_with(&options).await.unwrap().close().await.unwrap();
        let mut connection = SqliteConnection::connect_with(&options.create_if_missing(false)).await.unwrap();
        let compile_options: Vec<String> = sqlx::query_scalar("PRAGMA compile_options").fetch_all(&mut connection).await.unwrap();
        assert!(
            compile_options.iter().any(|o| o == "DEFAULT_WAL_SYNCHRONOUS=1"),
            "bundled SQLite was built without SQLITE_DEFAULT_WAL_SYNCHRONOUS=1: {compile_options:?}"
        );
        let level: i64 = sqlx::query_scalar("PRAGMA synchronous").fetch_one(&mut connection).await.unwrap();
        assert_eq!(level, 1, "expected synchronous=NORMAL in WAL mode");
        connection.close().await.unwrap();
        let _ = std::fs::remove_dir_all(&directory);
    }

    async fn make_database(path: &Path) {
        let options = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true);
        let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
        for sql in [
            "CREATE TABLE local_schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
            "CREATE TABLE profiles (id TEXT PRIMARY KEY)",
            "CREATE TABLE institutions (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, deleted_at TEXT)",
            "CREATE TABLE folders (id TEXT PRIMARY KEY)",
            "CREATE TABLE lists (id TEXT PRIMARY KEY)",
            "CREATE TABLE flashcards (id TEXT PRIMARY KEY)",
        ] {
            sqlx::query(sql).execute(&mut connection).await.unwrap();
        }
        sqlx::query("INSERT INTO local_schema_meta (key, value) VALUES ('schema_version', '13')")
            .execute(&mut connection)
            .await
            .unwrap();
        sqlx::query("INSERT INTO profiles (id) VALUES ('local-admin')")
            .execute(&mut connection)
            .await
            .unwrap();
        connection.close().await.unwrap();
    }

    #[tokio::test]
    async fn first_run_requires_bootstrap_and_registers_empty_database() {
        let root = std::env::temp_dir().join(format!(
            "piteco-guardian-bootstrap-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let database = root.join(DATABASE_FILENAME);

        prepare_first_run_at(&database, &root).await.unwrap();
        make_database(&database).await;
        register_first_run_at(&database, &root).await.unwrap();
        validate_database_at(&database, &root).await.unwrap();
        assert!(root.join(GUARDIAN_FILENAME).is_file());
        assert!(!root.join(BOOTSTRAP_FILENAME).exists());

        fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn empty_database_without_bootstrap_is_rejected() {
        let root = std::env::temp_dir().join(format!(
            "piteco-guardian-no-bootstrap-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let database = root.join(DATABASE_FILENAME);
        make_database(&database).await;

        let error = register_first_run_at(&database, &root)
            .await
            .unwrap_err()
            .to_string();
        assert!(error.contains("refusing empty personal database"));
        assert!(!root.join(GUARDIAN_FILENAME).exists());
        fs::remove_dir_all(root).unwrap();
    }
}
