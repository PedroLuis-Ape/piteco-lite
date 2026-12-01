//! Native folder picker for the local backup destination.
//!
//! The command shows the system folder dialog and answers with the chosen path as text, or `None` when the user
//! cancels. It grants no scope: in the dialog plugin, only the `open` and `save` commands widen the asset or
//! filesystem scope, and this command never calls them. The webview therefore gets no read access to the folder.
//! The backup itself is written by SQLite through the app's own connection (see src/local/sqliteBackup.ts).

#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri_plugin_dialog::{DialogExt, FilePath};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tokio::sync::oneshot;

/// Shows the folder dialog, modal to the main window, and answers with the folder the user chose.
///
/// The dialog runs without blocking: the command waits on a channel, so no thread is held while the user chooses.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
#[tauri::command]
pub async fn pick_backup_folder(
    window: tauri::Window<tauri::Wry>,
) -> Result<Option<String>, String> {
    let (sender, receiver) = oneshot::channel::<Option<FilePath>>();
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Escolha a pasta para o backup do Piteco")
        .pick_folder(move |folder| {
            // The receiver is gone only when the command was dropped, so there is nobody left to answer.
            let _ = sender.send(folder);
        });
    let Some(folder) = receiver
        .await
        .map_err(|_| "the folder dialog closed without an answer".to_string())?
    else {
        return Ok(None);
    };
    // Simplified drops the \\?\ prefix Windows adds to some paths; the backup validator expects a plain drive path.
    let path = folder
        .simplified()
        .into_path()
        .map_err(|error| error.to_string())?;
    let text = path
        .to_str()
        .ok_or_else(|| "the chosen folder path is not valid text".to_string())?;
    Ok(Some(text.to_owned()))
}

// Mobile storage uses document-provider URIs rather than Windows folder paths.
// Fail explicitly until a mobile backup destination is implemented and tested.
#[cfg(any(target_os = "android", target_os = "ios"))]
#[tauri::command]
pub async fn pick_backup_folder() -> Result<Option<String>, String> {
    Err("O backup no celular ainda não está disponível.".into())
}
