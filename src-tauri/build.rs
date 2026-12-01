fn main() {
    // The Lite edition has its own, smaller capability set (capabilities-lite/): the Personal one grants the
    // updater and deep-link plugins, which are not compiled into the Lite. The Personal build is unchanged.
    if std::env::var_os("CARGO_FEATURE_LITE").is_some() {
        tauri_build::try_build(tauri_build::Attributes::new().capabilities_path_pattern("./capabilities-lite/**/*"))
            .expect("failed to run tauri-build for the Lite edition");
    } else {
        tauri_build::build()
    }
}
