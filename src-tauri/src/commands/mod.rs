//! Comandos chamados pela interface. O processamento pesado roda em threads de
//! segundo plano (spawn_blocking) para a janela nunca travar.

use crate::database::Db;
use crate::exporters::{self, ExportOptions};
use crate::layout;
use crate::models::{ExportResult, Material, MaterialTest, Project, ProjectSummary, Sticker};
use crate::pipeline::{self, Defaults, Loaded, Stroke};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::State;

pub mod cutter;

pub struct AppState {
    pub data_dir: PathBuf,
    pub projects_dir: PathBuf,
    pub db: Arc<Mutex<Db>>,
    /// cache da imagem do projeto aberto (evita decodificar de novo a cada ajuste)
    pub cache: Arc<Mutex<Option<(String, Arc<Loaded>)>>>,
}

pub(crate) type R<T> = Result<T, String>;

pub(crate) async fn blocking<T: Send + 'static>(f: impl FnOnce() -> R<T> + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| format!("Erro interno: {e}"))?
}

pub(crate) fn db_lock(db: &Arc<Mutex<Db>>) -> R<std::sync::MutexGuard<'_, Db>> {
    db.lock().map_err(|_| "Banco de dados ocupado. Tente novamente.".to_string())
}

fn defaults_from(db: &Db) -> Defaults {
    let d = Defaults::default();
    Defaults {
        border_preset: db.get_setting("defaultBorder").ok().flatten().unwrap_or(d.border_preset),
        sticker_size_mm: db.get_setting("defaultSizeMm").ok().flatten().and_then(|v| v.parse().ok()).filter(|v: &f64| *v >= 10.0 && *v <= 400.0).unwrap_or(d.sticker_size_mm),
        sheet_format: db.get_setting("defaultFormat").ok().flatten().unwrap_or(d.sheet_format),
        margin_mm: db.get_setting("defaultMargin").ok().flatten().and_then(|v| v.parse().ok()).filter(|v: &f64| *v >= 0.0 && *v <= 60.0).unwrap_or(d.margin_mm),
    }
}

fn get_loaded(cache: &Arc<Mutex<Option<(String, Arc<Loaded>)>>>, root: &Path, p: &Project) -> R<Arc<Loaded>> {
    {
        let c = cache.lock().map_err(|_| "Cache ocupado.".to_string())?;
        if let Some((id, l)) = c.as_ref() {
            if *id == p.id {
                return Ok(l.clone());
            }
        }
    }
    let l = Arc::new(pipeline::load_images(root, p)?);
    *cache.lock().map_err(|_| "Cache ocupado.".to_string())? = Some((p.id.clone(), l.clone()));
    Ok(l)
}

fn export_root(db: &Db) -> PathBuf {
    if let Ok(Some(dir)) = db.get_setting("exportDir") {
        if !dir.trim().is_empty() {
            return PathBuf::from(dir);
        }
    }
    dirs::document_dir().unwrap_or_else(|| dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))).join("Silhouette Contour Studio")
}

fn dxf_scale(db: &Db) -> f64 {
    db.get_setting("dxfScale").ok().flatten().and_then(|v| v.parse().ok()).filter(|v: &f64| *v > 0.0001 && *v < 1000.0).unwrap_or(1.0)
}

// ------------------------------------------------------------------ app

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    data_dir: String,
    projects_dir: String,
    export_dir: String,
    version: String,
}

#[tauri::command]
pub fn app_info(state: State<'_, AppState>) -> R<AppInfo> {
    let db = db_lock(&state.db)?;
    Ok(AppInfo {
        data_dir: state.data_dir.to_string_lossy().into(),
        projects_dir: state.projects_dir.to_string_lossy().into(),
        export_dir: export_root(&db).to_string_lossy().into(),
        version: env!("CARGO_PKG_VERSION").into(),
    })
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> R<HashMap<String, String>> {
    let db = db_lock(&state.db)?;
    Ok(db.all_settings()?.into_iter().collect())
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, key: String, value: String) -> R<()> {
    const ALLOWED: [&str; 11] = ["defaultBorder", "defaultSizeMm", "defaultFormat", "defaultMargin", "exportDir", "dxfScale", "lastProjectId", "onboardingDone", "cutterSettings", "cutterOffsetX", "cutterOffsetY"];
    if !ALLOWED.contains(&key.as_str()) {
        return Err("Configuração desconhecida.".into());
    }
    db_lock(&state.db)?.set_setting(&key, &value)
}

#[tauri::command]
pub fn open_folder(path: String) -> R<()> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err("A pasta não existe mais.".into());
    }
    std::process::Command::new("explorer").arg(p).spawn().map_err(|e| format!("Não foi possível abrir a pasta: {e}"))?;
    Ok(())
}

#[tauri::command]
/// Abre um arquivo gerado pelo programa com o aplicativo padrão do Windows
/// (ex.: linhas_corte.dxf no Silhouette Studio, se ele estiver associado a .dxf).
pub fn open_file(path: String) -> R<()> {
    let p = PathBuf::from(&path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if !["dxf", "png", "pdf", "txt"].contains(&ext.as_str()) {
        return Err("Tipo de arquivo não permitido.".into());
    }
    if !p.is_file() {
        return Err("O arquivo não existe mais. Prepare os arquivos de novo.".into());
    }
    std::process::Command::new("explorer").arg(p).spawn().map_err(|e| format!("Não foi possível abrir o arquivo: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn release_cache(state: State<'_, AppState>) -> R<()> {
    if let Ok(mut c) = state.cache.lock() {
        *c = None;
    }
    Ok(())
}

// ------------------------------------------------------------------ projetos

#[tauri::command]
pub async fn import_image(state: State<'_, AppState>, path: String) -> R<Project> {
    let root = state.projects_dir.clone();
    let db = state.db.clone();
    let defaults = defaults_from(&*db_lock(&db)?);
    let p = blocking(move || pipeline::import_image(&root, Path::new(&path), &defaults)).await?;
    let d = db_lock(&db)?;
    d.upsert_project(&pipeline::summary(&p))?;
    d.set_setting("lastProjectId", &p.id)?;
    Ok(p)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeResult {
    project: Project,
    notes: Vec<String>,
}

#[tauri::command]
pub async fn analyze_project(state: State<'_, AppState>, id: String) -> R<AnalyzeResult> {
    let root = state.projects_dir.clone();
    let db = state.db.clone();
    let cache = state.cache.clone();
    let defaults = defaults_from(&*db_lock(&db)?);
    let (project, notes) = blocking(move || {
        let mut p = pipeline::read_project(&root, &id)?;
        let loaded = get_loaded(&cache, &root, &p)?;
        let notes = pipeline::analyze_project(&root, &mut p, &loaded, &defaults)?;
        // a máscara de primeiro plano mudou: atualiza o cache
        if let Ok(mut c) = cache.lock() {
            *c = None;
        }
        Ok((p, notes))
    })
    .await?;
    db_lock(&db)?.upsert_project(&pipeline::summary(&project))?;
    Ok(AnalyzeResult { project, notes })
}

#[tauri::command]
pub async fn load_project(state: State<'_, AppState>, id: String) -> R<Project> {
    let root = state.projects_dir.clone();
    let db = state.db.clone();
    let p = blocking(move || {
        let p = pipeline::read_project(&root, &id)?;
        pipeline::cleanup_orphans(&root, &p);
        Ok(p)
    })
    .await?;
    db_lock(&db)?.set_setting("lastProjectId", &p.id)?;
    Ok(p)
}

#[tauri::command]
pub async fn save_project(state: State<'_, AppState>, project: Project) -> R<String> {
    let root = state.projects_dir.clone();
    let db = state.db.clone();
    let mut p = project;
    p.name = pipeline::safe_project_name(&p.name);
    p.updated_at = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
    let saved = p.clone();
    blocking(move || pipeline::write_project(&root, &saved)).await?;
    db_lock(&db)?.upsert_project(&pipeline::summary(&p))?;
    Ok(p.updated_at)
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> R<Vec<ProjectSummary>> {
    let db = db_lock(&state.db)?;
    let list = db.list_projects()?;
    // remove do índice projetos cuja pasta foi apagada fora do app
    let mut out = Vec::new();
    for p in list {
        if state.projects_dir.join(&p.id).join("project.json").exists() || state.projects_dir.join(&p.id).join("project.backup.json").exists() {
            out.push(p);
        } else {
            let _ = db.delete_project(&p.id);
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn duplicate_project(state: State<'_, AppState>, id: String) -> R<ProjectSummary> {
    let root = state.projects_dir.clone();
    let p = blocking(move || pipeline::duplicate_project(&root, &id)).await?;
    let s = pipeline::summary(&p);
    db_lock(&state.db)?.upsert_project(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn rename_project(state: State<'_, AppState>, id: String, name: String) -> R<()> {
    let mut p = pipeline::read_project(&state.projects_dir, &id)?;
    p.name = pipeline::safe_project_name(&name);
    pipeline::write_project(&state.projects_dir, &p)?;
    db_lock(&state.db)?.upsert_project(&pipeline::summary(&p))
}

#[tauri::command]
pub fn delete_project(state: State<'_, AppState>, id: String) -> R<()> {
    if let Ok(mut c) = state.cache.lock() {
        if c.as_ref().map(|(cid, _)| cid == &id).unwrap_or(false) {
            *c = None;
        }
    }
    pipeline::delete_project_files(&state.projects_dir, &id)?;
    let db = db_lock(&state.db)?;
    db.delete_project(&id)?;
    if db.get_setting("lastProjectId")?.as_deref() == Some(id.as_str()) {
        db.set_setting("lastProjectId", "")?;
    }
    Ok(())
}

// ------------------------------------------------------------------ adesivos

#[tauri::command]
pub async fn recompute_sticker(state: State<'_, AppState>, project: Project, sticker: Sticker) -> R<Sticker> {
    let root = state.projects_dir.clone();
    blocking(move || {
        let mut s = sticker;
        pipeline::recompute_contour(&root, &project, &mut s)?;
        Ok(s)
    })
    .await
}

#[tauri::command]
pub async fn recompute_all(state: State<'_, AppState>, project: Project) -> R<Vec<Sticker>> {
    let root = state.projects_dir.clone();
    blocking(move || {
        let mut out = Vec::new();
        for s in &project.stickers {
            let mut s = s.clone();
            pipeline::recompute_contour(&root, &project, &mut s)?;
            out.push(s);
        }
        Ok(out)
    })
    .await
}

#[tauri::command]
pub async fn edit_sticker_mask(state: State<'_, AppState>, project: Project, sticker: Sticker, strokes: Vec<Stroke>) -> R<Sticker> {
    let root = state.projects_dir.clone();
    let cache = state.cache.clone();
    blocking(move || {
        let l = get_loaded(&cache, &root, &project)?;
        pipeline::edit_mask(&root, &project, &l, &sticker, &strokes)
    })
    .await
}

#[tauri::command]
pub async fn split_sticker(state: State<'_, AppState>, project: Project, sticker: Sticker) -> R<Vec<Sticker>> {
    let root = state.projects_dir.clone();
    let cache = state.cache.clone();
    blocking(move || {
        let l = get_loaded(&cache, &root, &project)?;
        pipeline::split_sticker(&root, &project, &l, &sticker)
    })
    .await
}

#[tauri::command]
pub async fn merge_stickers(state: State<'_, AppState>, project: Project, a: Sticker, b: Sticker) -> R<Sticker> {
    let root = state.projects_dir.clone();
    let cache = state.cache.clone();
    blocking(move || {
        let l = get_loaded(&cache, &root, &project)?;
        pipeline::merge_stickers(&root, &project, &l, &a, &b)
    })
    .await
}

#[tauri::command]
pub async fn add_sticker_from_rect(state: State<'_, AppState>, project: Project, rect: [f64; 4]) -> R<Sticker> {
    let root = state.projects_dir.clone();
    let cache = state.cache.clone();
    blocking(move || {
        let l = get_loaded(&cache, &root, &project)?;
        pipeline::add_from_rect(&root, &project, &l, rect)
    })
    .await
}

#[tauri::command]
pub async fn duplicate_sticker(state: State<'_, AppState>, project: Project, sticker: Sticker) -> R<Sticker> {
    let root = state.projects_dir.clone();
    blocking(move || pipeline::duplicate_sticker(&root, &project, &sticker)).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutResponse {
    stickers: Vec<Sticker>,
    not_placed: Vec<String>,
}

#[tauri::command]
pub fn auto_layout(project: Project) -> R<LayoutResponse> {
    let mut p = project;
    let r = layout::auto_layout(&mut p);
    Ok(LayoutResponse { stickers: p.stickers, not_placed: r.not_placed })
}

#[tauri::command]
pub fn check_layout(project: Project) -> R<Vec<String>> {
    Ok(layout::check_layout(&project))
}

// ------------------------------------------------------------------ exportação

#[tauri::command]
pub async fn export_project(state: State<'_, AppState>, project: Project) -> R<ExportResult> {
    let root = state.projects_dir.clone();
    let (out_root, material_name, scale) = {
        let db = db_lock(&state.db)?;
        let mat = match project.material_id {
            Some(id) => {
                let _ = db.mark_used(id);
                db.get_material(id)?.map(|m| m.name)
            }
            None => None,
        };
        (export_root(&db), mat, dxf_scale(&db))
    };
    let pid = project.id.clone();
    let res = blocking(move || {
        let dir = pipeline::project_dir(&root, &pid);
        exporters::export_project(&project, &dir, &ExportOptions { out_root: &out_root, material_name, dxf_scale: scale })
    })
    .await?;
    Ok(res)
}

#[tauri::command]
pub async fn export_calibration(state: State<'_, AppState>) -> R<String> {
    let (out_root, scale) = {
        let db = db_lock(&state.db)?;
        (export_root(&db), dxf_scale(&db))
    };
    blocking(move || exporters::export_calibration(&out_root, scale)).await
}

// ------------------------------------------------------------------ materiais

#[tauri::command]
pub fn list_materials(state: State<'_, AppState>) -> R<Vec<Material>> {
    db_lock(&state.db)?.list_materials()
}

#[tauri::command]
pub fn save_material(state: State<'_, AppState>, material: Material) -> R<Material> {
    db_lock(&state.db)?.save_material(&material)
}

#[tauri::command]
pub fn delete_material(state: State<'_, AppState>, id: i64) -> R<()> {
    db_lock(&state.db)?.delete_material(id)
}

#[tauri::command]
pub fn duplicate_material(state: State<'_, AppState>, id: i64) -> R<Material> {
    db_lock(&state.db)?.duplicate_material(id)
}

#[tauri::command]
pub fn set_material_favorite(state: State<'_, AppState>, id: i64, favorite: bool) -> R<()> {
    db_lock(&state.db)?.set_favorite(id, favorite)
}

#[tauri::command]
pub fn mark_material_used(state: State<'_, AppState>, id: i64) -> R<()> {
    db_lock(&state.db)?.mark_used(id)
}

#[tauri::command]
pub fn list_material_tests(state: State<'_, AppState>, material_id: i64) -> R<Vec<MaterialTest>> {
    db_lock(&state.db)?.list_tests(material_id)
}

#[tauri::command]
pub fn save_material_test(state: State<'_, AppState>, test: MaterialTest) -> R<()> {
    db_lock(&state.db)?.save_test(&test)
}

#[tauri::command]
pub fn delete_material_test(state: State<'_, AppState>, id: i64) -> R<()> {
    db_lock(&state.db)?.delete_test(id)
}

/// Maior tamanho igual (lado maior, mm) para os adesivos escolhidos, com todos cabendo na folha.
#[tauri::command]
pub async fn max_uniform_size(project: Project, ids: Vec<String>) -> R<f64> {
    blocking(move || Ok(layout::max_uniform_size(&project, &ids))).await
}

/// Quanto diminuir todos os adesivos (por igual) para caberem na folha. 1.0 = já cabem.
#[tauri::command]
pub async fn shrink_factor(project: Project) -> R<f64> {
    blocking(move || Ok(layout::shrink_factor(&project))).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintOutcome {
    /// false = o usuário cancelou a janela de impressão
    pub printed: bool,
    pub warnings: Vec<String>,
}

/// Abre a janela de impressão do Windows (com as Preferências da impressora) e imprime a
/// folha em tamanho real exato.
#[tauri::command]
pub async fn print_sheet(app: tauri::AppHandle, path: String, width_mm: f64, height_mm: f64, inset_mm: f64) -> R<PrintOutcome> {
    let p = PathBuf::from(&path);
    if !p.is_file() || p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()) != Some("png".into()) {
        return Err("Não encontrei a folha para imprimir. Prepare os arquivos de novo.".into());
    }
    #[cfg(windows)]
    {
        use tauri::Manager;
        let owner = app
            .get_webview_window("main")
            .and_then(|w| w.hwnd().ok())
            .map(|h| h.0 as isize)
            .ok_or("Janela principal não encontrada.")?;
        // a janela de impressão precisa rodar na thread da interface
        let (tx, rx) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || {
            let _ = tx.send(crate::printing::choose_printer(owner));
        })
        .map_err(|e| format!("Não consegui abrir a janela de impressão: {e}"))?;
        blocking(move || {
            let choice = match rx.recv().map_err(|_| "A janela de impressão fechou sem resposta.".to_string())?? {
                Some(c) => c,
                None => return Ok(PrintOutcome { printed: false, warnings: vec![] }),
            };
            let img = image::open(&p).map_err(|e| format!("Não consegui ler a folha: {e}"))?.to_rgb8();
            let rep = crate::printing::print_image(&choice, &img, width_mm, height_mm, inset_mm)?;
            Ok(PrintOutcome { printed: true, warnings: rep.warnings })
        })
        .await
    }
    #[cfg(not(windows))]
    {
        let _ = (app, width_mm, height_mm, inset_mm);
        Err("Impressão disponível só no Windows.".into())
    }
}
