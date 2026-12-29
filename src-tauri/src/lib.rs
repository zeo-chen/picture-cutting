pub mod commands;
pub mod domain;
pub mod export;
pub mod geometry;
pub mod image_probe;
pub mod naming;
pub mod preview;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::scan_images,
            commands::probe_images,
            commands::create_preview,
            commands::export_image
        ])
        .run(tauri::generate_context!())
        .expect("error while running 宫格切图");
}
