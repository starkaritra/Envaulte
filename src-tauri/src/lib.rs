// Envaulte desktop/mobile shell. This thin Tauri host loads the same web build
// (React + WASM core) that runs in the browser, so all vault logic is shared.
// Structured with a `run()` entry point + mobile attribute so the identical
// shell can target iOS/Android later with no code change.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  #[allow(unused_mut)]
  let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init());

    // Silent auto-update from signed GitHub Releases (desktop only).
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    builder
        .run(tauri::generate_context!())
        .expect("error while running Envaulte");
}
