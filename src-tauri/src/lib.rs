//! Silhouette Contour Studio — backend.

pub mod commands;
pub mod cutter;
pub mod database;
pub mod exporters;
pub mod geometry;
pub mod image_processing;
pub mod layout;
pub mod models;
pub mod pipeline;
#[cfg(windows)]
pub mod printing;
pub mod regmarks;

use commands::AppState;
use std::sync::{Arc, Mutex};
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // %APPDATA%\br.atelie.silhouettecontourstudio — preservado entre atualizações
            let data_dir = app.path().app_data_dir().expect("pasta de dados indisponível");
            let projects_dir = data_dir.join("projetos");
            std::fs::create_dir_all(&projects_dir)?;
            let db = database::Db::open(&data_dir.join("atelie.db")).map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(commands::cutter::CutterState::default());
            app.manage(AppState { data_dir, projects_dir, db: Arc::new(Mutex::new(db)), cache: Arc::new(Mutex::new(None)) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::get_settings,
            commands::set_setting,
            commands::open_folder,
            commands::open_file,
            commands::max_uniform_size,
            commands::print_sheet,
            commands::shrink_factor,
            commands::cutter::cutter_list,
            commands::cutter::cutter_info,
            commands::cutter::cutter_cut,
            commands::cutter::cutter_test_cut,
            commands::cutter::cutter_cancel,
            commands::release_cache,
            commands::import_image,
            commands::analyze_project,
            commands::load_project,
            commands::save_project,
            commands::list_projects,
            commands::duplicate_project,
            commands::rename_project,
            commands::delete_project,
            commands::recompute_sticker,
            commands::recompute_all,
            commands::edit_sticker_mask,
            commands::split_sticker,
            commands::merge_stickers,
            commands::add_sticker_from_rect,
            commands::duplicate_sticker,
            commands::auto_layout,
            commands::check_layout,
            commands::export_project,
            commands::export_calibration,
            commands::list_materials,
            commands::save_material,
            commands::delete_material,
            commands::duplicate_material,
            commands::set_material_favorite,
            commands::mark_material_used,
            commands::list_material_tests,
            commands::save_material_test,
            commands::delete_material_test,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Silhouette Contour Studio");
}
