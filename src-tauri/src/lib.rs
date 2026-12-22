// One crate, two editions (Cargo.toml [features]). Exactly one must be on.

mod audio_store;
mod database_guardian;
mod folder_picker;
#[cfg(feature = "lite")]
mod lite_channel;
#[cfg(feature = "lite")]
mod lite_restore;
#[cfg(feature = "lite")]
mod lite_storage;
mod local_tx;
#[cfg(feature = "lite")]
#[path = "perf_lite.rs"]
mod perf;
mod voice_log;

use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg(feature = "lite")]
const MIGRATION_003: (&str, &str) = (
    "local recovery namespace",
    include_str!("../migrations-lite/003_local_recovery_rows.sql"),
);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    perf::start();
    if perf::enabled() {
        let previous = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |info| {
            perf::mark("panic", &info.to_string());
            previous(info);
        }));
    }
    let mut context = tauri::generate_context!();
    // The Lite never inherits a fixed data folder; a tester may point it at an empty folder of their own.
    #[cfg(feature = "lite")]
    if let Err(error) =
        lite_storage::apply_data_dir_override(context.config_mut(), std::env::var(lite_storage::DATA_DIR_ENV).ok())
    {
        eprintln!("{error}");
        std::process::exit(1);
    }

    let builder = tauri::Builder::default();
    // This plugin is desktop-only. It must remain first on Windows so two
    // instances cannot write to the same personal database at once.
    // A measurement run on a copy (perf.rs) skips the lock so it can run next to the owner's open app; it never
    // touches the owner's real library.
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = if perf::bench_root().is_some() {
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
    };

    // Keep the updater package staged, but do not register it until the real
    // public key and endpoint are configured. Tauri rejects a missing updater
    // pubkey during startup, which would prevent the local app from opening.

    let builder = builder
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(
                    "sqlite:piteco.db",
                    vec![
                        Migration {
                            version: 1,
                            description: "local content and progress foundation",
                            sql: include_str!("../migrations/001_local_foundation.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 2,
                            description: "APE Notebook local namespace",
                            sql: include_str!("../migrations/002_ape_notebook.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 3,
                            description: MIGRATION_003.0,
                            sql: MIGRATION_003.1,
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 4,
                            description: "local institutions and library partitioning",
                            sql: include_str!("../migrations/004_local_institutions.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 5,
                            description: "local favorites persistence",
                            sql: include_str!("../migrations/005_local_favorites.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 6,
                            description: "institution settings and required institution",
                            sql: include_str!("../migrations/006_institution_settings.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 7,
                            description: "one glossary dictionary per institution",
                            sql: include_str!("../migrations/007_glossary_dictionary.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 8,
                            description: "institutions can go to the trash",
                            sql: include_str!("../migrations/008_institution_trash.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 9,
                            description: "doubts marked on cards while studying",
                            sql: include_str!("../migrations/009_card_doubts.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 10,
                            description: "database ready to be synchronised between devices",
                            sql: include_str!("../migrations/010_sync_ready.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 11,
                            description: "study items, their variations, links and answers",
                            sql: include_str!("../migrations/011_study_items.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 12,
                            description: "personal keys for the MCP (hashes only)",
                            sql: include_str!("../migrations/012_mcp_access_keys.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 13,
                            description: "personal notes on study rules",
                            sql: include_str!("../migrations/013_item_notes.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 14,
                            description: "sync logical clock",
                            sql: include_str!("../migrations/014_sync_logical_clock.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 15,
                            description: "exams",
                            sql: include_str!("../migrations/015_exams.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 16,
                            description: "import batches",
                            sql: include_str!("../migrations/016_import_batches.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 17,
                            description: "math documents",
                            sql: include_str!("../migrations/017_math_documents.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 18,
                            description: "local reinforcement",
                            sql: include_str!("../migrations/018_local_reinforcement.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 19,
                            description: "word reinforcement contexts",
                            sql: include_str!("../migrations/019_word_reinforcement_contexts.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 20,
                            description: "reinforcement collection",
                            sql: include_str!("../migrations/020_reinforcement_collection.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 21,
                            description: "study sessions sync",
                            sql: include_str!("../migrations/021_study_sessions_sync.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 22,
                            description: "folder and list emoji",
                            sql: include_str!("../migrations/022_folder_list_emoji.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 23,
                            description: "term annotations",
                            sql: include_str!("../migrations/023_term_annotations.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 24,
                            description: "local image transfer queue",
                            sql: include_str!("../migrations/024_image_transfer_queue.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 25,
                            description: "shared study item image queue",
                            sql: include_str!("../migrations/025_shared_study_item_image_queue.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 26,
                            description: "resumable study image transfers",
                            sql: include_str!("../migrations/026_resumable_study_image_transfers.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 27,
                            description: "shared study image per list",
                            sql: include_str!("../migrations/027_list_study_image.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 28,
                            description: "reinforcement mastery workflow",
                            sql: include_str!("../migrations/028_reinforcement_mastery.sql"),
                            kind: MigrationKind::Up,
                        },
                        Migration {
                            version: 29,
                            description: "list-owned PDF documents and transfer queue",
                            sql: include_str!("../migrations/029_list_documents.sql"),
                            kind: MigrationKind::Up,
                        },
                    ],
                )
                .build(),
        )
        .plugin(tauri_plugin_dialog::init());
    // Lite on Windows: the official Tauri updater. It downloads only from the Lite release channel compiled into
    // tauri.lite.conf.json, over HTTPS, and installs nothing whose minisign signature does not match the Lite
    // public key. The Lite on Android never installs anything itself (docs/piteco-lite/ATUALIZACAO-LITE.md).
    #[cfg(all(feature = "lite", not(any(target_os = "android", target_os = "ios"))))]
    // A copy installed by the Microsoft Store is updated by the Store and gets no updater at all.
    let builder = if lite_channel::is_store_package() {
        builder
    } else {
        builder.plugin(tauri_plugin_updater::Builder::new().build())
    };
    // Lite, every platform: open the official download page in the system browser (capabilities-lite limits it to
    // that page).
    #[cfg(feature = "lite")]
    let builder = builder.plugin(tauri_plugin_opener::init());
    let builder = builder.manage(local_tx::LocalTransactions::default());
    // The Lite: no voice download (the voice ships inside the package), no images, no PDFs, no Personal updater.
    #[cfg(feature = "lite")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        local_tx::local_tx_begin,
        local_tx::local_tx_execute,
        local_tx::local_tx_commit,
        local_tx::local_tx_rollback,
        folder_picker::pick_backup_folder,
        voice_log::append_voice_log,
        perf::perf_mark,
        audio_store::audio_has,
        audio_store::audio_get,
        audio_store::audio_put,
        audio_store::audio_delete,
        audio_store::audio_list,
        audio_store::audio_stats,
        audio_store::audio_enforce_limit,
        database_guardian::database_guardian_register_first_run,
        lite_restore::lite_restore_pick_and_stage,
        lite_restore::lite_restore_commit,
        lite_restore::lite_restore_discard,
        lite_channel::lite_install_channel,
    ]);

    builder
        .setup(|app| {
            perf::mark("setup-start", "");

            // Lite, every platform: its own app-data folder, a first run that starts an empty library, and a refusal
            // to open the Personal library or any database it did not create.
            #[cfg(feature = "lite")]
            {
                let storage_root = app.path().app_data_dir()?;
                std::fs::create_dir_all(&storage_root)?;
                let database = storage_root.join(database_guardian::DATABASE_FILENAME);
                if let Err(error) = lite_storage::refuse_foreign_folder(&storage_root) {
                    eprintln!("{error}");
                    return Err(error);
                }
                // A backup the student confirmed in Ajustes › Cópia de segurança replaces the library now, before the
                // database is opened; the previous library is kept aside (lite_restore.rs).
                match lite_restore::apply_pending_restore(&storage_root) {
                    Ok(Some(kept)) => eprintln!("[lite-restore] restored; previous library kept in {}", kept.display()),
                    Ok(None) => {}
                    Err(error) => eprintln!("[lite-restore] {error}"),
                }
                if let Err(error) = tauri::async_runtime::block_on(
                    database_guardian::prepare_first_run_at(&database, &storage_root),
                ) {
                    eprintln!("{error}");
                    return Err(error);
                }
            }

            // The main window is created here instead of from tauri.conf.json so the
            // installed-app QA can opt into a local DevTools port. wry always sets
            // WebView2's browser arguments, which makes WebView2 ignore the
            // WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS variable. Without
            // PITECO_QA_DEVTOOLS_PORT the window is identical to the configured one.
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|window| window.label == "main")
                .cloned()
                .expect("main window is declared in tauri.conf.json");
            #[allow(unused_mut)]
            let mut builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?;
            // QA DevTools port: the Personal app, and Lite debug or TEST builds used for QA on the developer's computer
            // (feature lite-qa-devtools). A Lite build for students never compiles it.
            #[cfg(all(windows, any(feature = "personal", all(feature = "lite", any(debug_assertions, feature = "lite-qa-devtools")))))]
            if let Some(port) = std::env::var("PITECO_QA_DEVTOOLS_PORT")
                .ok()
                .and_then(|value| value.parse::<u16>().ok())
            {
                builder = builder.additional_browser_args(&format!(
                    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"
                ));
            }
            if let Some(script) = perf::init_script() {
                builder = builder.initialization_script(&script);
            }
            builder.build()?;
            perf::mark("window-built", "");

            // Roll back transactions the page abandoned (reload, crash between BEGIN
            // and COMMIT) so they cannot hold the SQLite write lock indefinitely.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(std::time::Duration::from_secs(10)).await;
                    let transactions = handle.state::<local_tx::LocalTransactions>();
                    transactions.reap_abandoned(local_tx::ABANDONED_AFTER).await;
                }
            });
            Ok(())
        })
        .run(context)
        .unwrap_or_else(|error| {
            perf::mark("fatal-run", &error.to_string());
            panic!("error while running Piteco: {error}");
        });
}
