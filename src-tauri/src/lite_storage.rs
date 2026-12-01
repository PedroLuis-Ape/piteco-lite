//! Where the Lite edition keeps its data (docs/piteco-lite/PLANO-DIRETOR-PITECO-LITE.md, C2).
//!
//! The Lite uses the operating system's app-data folder for its own identifier, so it never shares a folder with
//! the Personal app. A tester (or a later "choose your folder" screen) can point it elsewhere with
//! `PITECO_LITE_DATA_DIR`; the folder must be absolute and must not belong to the Personal app. Nothing here names
//! the owner's folders: the Personal app is recognised by its guardian marker, not by a path.
use std::{
    error::Error,
    io::{self, ErrorKind},
    path::{Path, PathBuf},
};

use tauri::utils::config::{AppDirectoriesOverride, Config};

use crate::database_guardian::{BOOTSTRAP_FILENAME, DATABASE_FILENAME, GUARDIAN_FILENAME, PERSONAL_GUARDIAN_FILENAME};

pub const DATA_DIR_ENV: &str = "PITECO_LITE_DATA_DIR";

fn refuse(message: String) -> Box<dyn Error> {
    io::Error::new(ErrorKind::Other, format!("PITECO_LITE_STORAGE: {message}")).into()
}

/// Applies `PITECO_LITE_DATA_DIR` before the app starts. A directory override that came from any configuration
/// file is refused: the Lite configuration must not inherit the Personal data folder.
pub fn apply_data_dir_override(config: &mut Config, requested: Option<String>) -> Result<(), Box<dyn Error>> {
    if config.app.app_directories_override.is_some() {
        return Err(refuse(
            "the packaged configuration overrides the data folder; the Lite must use its own app-data folder".into(),
        ));
    }
    let Some(raw) = requested.map(|value| value.trim().to_string()).filter(|value| !value.is_empty()) else {
        return Ok(());
    };
    let root = PathBuf::from(&raw);
    if !root.is_absolute() {
        return Err(refuse(format!("{DATA_DIR_ENV} must be an absolute path, got {raw}")));
    }
    refuse_foreign_folder(&root)?;
    config.app.app_directories_override = Some(AppDirectoriesOverride::Root(root));
    Ok(())
}

/// The Lite never opens the Personal library and never adopts a database it did not create.
pub fn refuse_foreign_folder(root: &Path) -> Result<(), Box<dyn Error>> {
    if root.join(PERSONAL_GUARDIAN_FILENAME).exists() {
        return Err(refuse(format!(
            "{} belongs to the Piteco Personal library; the Lite will not open it",
            root.display()
        )));
    }
    let has_database = root.join(DATABASE_FILENAME).exists();
    let is_lite = root.join(GUARDIAN_FILENAME).exists() || root.join(BOOTSTRAP_FILENAME).exists();
    if has_database && !is_lite {
        return Err(refuse(format!(
            "{} holds a database the Lite did not create; nothing was opened or changed",
            root.display()
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_root(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("piteco-lite-storage-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn keeps_the_default_folder_when_nothing_is_requested() {
        let mut config = Config::default();
        apply_data_dir_override(&mut config, None).unwrap();
        apply_data_dir_override(&mut config, Some("  ".into())).unwrap();
        assert!(config.app.app_directories_override.is_none());
    }

    #[test]
    fn uses_an_absolute_test_folder() {
        let root = temp_root("absolute");
        let mut config = Config::default();
        apply_data_dir_override(&mut config, Some(root.to_string_lossy().into_owned())).unwrap();
        assert!(matches!(config.app.app_directories_override, Some(AppDirectoriesOverride::Root(ref path)) if *path == root));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn refuses_a_relative_folder() {
        let mut config = Config::default();
        let error = apply_data_dir_override(&mut config, Some("dados".into())).unwrap_err();
        assert!(error.to_string().contains("absolute"));
        assert!(config.app.app_directories_override.is_none());
    }

    #[test]
    fn refuses_a_configuration_that_inherited_a_data_folder() {
        let mut config = Config::default();
        config.app.app_directories_override = Some(AppDirectoriesOverride::Root(std::env::temp_dir()));
        assert!(apply_data_dir_override(&mut config, None).is_err());
    }

    #[test]
    fn refuses_the_personal_library_folder() {
        let root = temp_root("personal");
        fs::write(root.join(PERSONAL_GUARDIAN_FILENAME), b"{}").unwrap();
        fs::write(root.join(DATABASE_FILENAME), b"").unwrap();
        let mut config = Config::default();
        let error = apply_data_dir_override(&mut config, Some(root.to_string_lossy().into_owned())).unwrap_err();
        assert!(error.to_string().contains("Personal"));
        assert!(config.app.app_directories_override.is_none());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn refuses_a_database_it_did_not_create() {
        let root = temp_root("foreign");
        fs::write(root.join(DATABASE_FILENAME), b"").unwrap();
        assert!(refuse_foreign_folder(&root).is_err());
        fs::write(root.join(GUARDIAN_FILENAME), b"{}").unwrap();
        assert!(refuse_foreign_folder(&root).is_ok());
        let _ = fs::remove_dir_all(&root);
    }
}
