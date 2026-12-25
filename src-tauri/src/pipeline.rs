//! Fluxo de trabalho dos projetos (independente do Tauri, para poder ser testado).

use crate::exporters::sanitize_name;
use crate::image_processing::cutline::{compute_cut, CutParams};
use crate::image_processing::mask::Mask;
use crate::image_processing::segment::{self, Region};
use crate::image_processing::{load_rgba, make_work_image, render_cutout, save_png};
use crate::layout::auto_layout;
use crate::models::{BackgroundMode, Project, ProjectSummary, Sticker};
use image::RgbaImage;
use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub struct Loaded {
    pub original: RgbaImage,
    pub work: RgbaImage,
    pub work_scale: f64,
    pub fg: Mask,
}

#[derive(Clone, Debug)]
pub struct Defaults {
    pub border_preset: String,
    pub sticker_size_mm: f64,
    pub sheet_format: String,
    pub margin_mm: f64,
}

impl Default for Defaults {
    fn default() -> Self {
        Defaults { border_preset: "media".into(), sticker_size_mm: 60.0, sheet_format: "A4".into(), margin_mm: 20.0 }
    }
}

pub fn preset_mm(preset: &str) -> f64 {
    match preset {
        "fina" => 1.5,
        "grossa" => 5.0,
        _ => 3.0,
    }
}

pub fn sheet_size(format: &str) -> (f64, f64) {
    match format {
        "A3" => (297.0, 420.0),
        "Carta" => (215.9, 279.4),
        _ => (210.0, 297.0),
    }
}

fn now() -> String {
    chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()[..12].to_string()
}

// ---------------------------------------------------------------- arquivos

pub fn project_dir(root: &Path, id: &str) -> PathBuf {
    root.join(id)
}

pub fn write_project(root: &Path, p: &Project) -> Result<(), String> {
    let dir = project_dir(root, &p.id);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Não foi possível salvar o projeto: {e}"))?;
    let tmp = dir.join("project.json.tmp");
    let fin = dir.join("project.json");
    let json = serde_json::to_string_pretty(p).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, json).map_err(|e| format!("Não foi possível salvar o projeto: {e}"))?;
    // mantém a versão anterior como cópia de recuperação
    if fin.exists() {
        let _ = std::fs::copy(&fin, dir.join("project.backup.json"));
    }
    std::fs::rename(&tmp, &fin).map_err(|e| format!("Não foi possível salvar o projeto: {e}"))?;
    Ok(())
}

pub fn read_project(root: &Path, id: &str) -> Result<Project, String> {
    let dir = project_dir(root, id);
    let main = dir.join("project.json");
    let parse = |p: &Path| -> Result<Project, String> {
        let txt = std::fs::read_to_string(p).map_err(|e| e.to_string())?;
        serde_json::from_str::<Project>(&txt).map_err(|e| e.to_string())
    };
    match parse(&main) {
        Ok(p) => Ok(p),
        Err(_) => parse(&dir.join("project.backup.json")).map_err(|_| "Este projeto não pôde ser aberto (arquivo danificado ou apagado).".to_string()),
    }
}

pub fn summary(p: &Project) -> ProjectSummary {
    ProjectSummary {
        id: p.id.clone(),
        name: p.name.clone(),
        created_at: p.created_at.clone(),
        updated_at: p.updated_at.clone(),
        thumbnail: if p.source.thumbnail.is_empty() { None } else { Some(p.source.thumbnail.clone()) },
        sticker_count: p.stickers.iter().filter(|s| s.approved).count() as i64,
        step: p.step as i64,
    }
}

/// Remove máscaras/recortes que não são mais usados (chamado ao abrir o projeto).
pub fn cleanup_orphans(root: &Path, p: &Project) {
    let dir = project_dir(root, &p.id);
    let used: std::collections::HashSet<String> = p.stickers.iter().flat_map(|s| [s.mask_file.replace('\\', "/"), s.cutout_file.replace('\\', "/")]).collect();
    for sub in ["masks", "cutouts"] {
        if let Ok(rd) = std::fs::read_dir(dir.join(sub)) {
            for e in rd.flatten() {
                let rel = format!("{sub}/{}", e.file_name().to_string_lossy());
                if !used.contains(&rel) {
                    let _ = std::fs::remove_file(e.path());
                }
            }
        }
    }
}

// ---------------------------------------------------------------- importação

pub fn import_image(root: &Path, src: &Path, defaults: &Defaults) -> Result<Project, String> {
    let ext = src.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if !["png", "jpg", "jpeg", "webp"].contains(&ext.as_str()) {
        return Err("Formato não suportado. Use imagens PNG, JPG, JPEG ou WEBP.".into());
    }
    let img = load_rgba(src)?;
    let id = new_id();
    let dir = project_dir(root, &id);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Não foi possível criar o projeto: {e}"))?;
    let file = format!("original.{ext}");
    std::fs::copy(src, dir.join(&file)).map_err(|e| format!("Não foi possível copiar a imagem: {e}"))?;

    let (w, h) = img.dimensions();
    let ts = 480.0 / w.max(h) as f64;
    let thumb = if ts < 1.0 {
        image::imageops::resize(&img, ((w as f64 * ts) as u32).max(1), ((h as f64 * ts) as u32).max(1), image::imageops::FilterType::Triangle)
    } else {
        img.clone()
    };
    save_png(&thumb, &dir.join("thumb.png"))?;

    let mut p = Project::default();
    p.id = id;
    p.name = src.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "Meu projeto".into());
    p.created_at = now();
    p.updated_at = p.created_at.clone();
    p.source.file = file;
    p.source.original_name = src.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    p.source.width = w;
    p.source.height = h;
    p.source.thumbnail = "thumb.png".into();
    p.border_preset = defaults.border_preset.clone();
    let (sw, sh) = sheet_size(&defaults.sheet_format);
    p.sheet.format = defaults.sheet_format.clone();
    p.sheet.width_mm = sw;
    p.sheet.height_mm = sh;
    p.sheet.margin_mm = defaults.margin_mm;
    write_project(root, &p)?;
    Ok(p)
}

pub fn load_images(root: &Path, p: &Project) -> Result<Loaded, String> {
    let dir = project_dir(root, &p.id);
    let original = load_rgba(&dir.join(&p.source.file))?;
    let (work, work_scale) = make_work_image(&original);
    let fg_path = dir.join("foreground.png");
    let fg = match Mask::from_png_file(&fg_path) {
        Ok(m) if m.width == work.width() as usize && m.height == work.height() as usize => m,
        _ => segment::analyze(&work).foreground,
    };
    Ok(Loaded { original, work, work_scale, fg })
}

// ---------------------------------------------------------------- adesivos

fn mm_per_px(p: &Project, s: &Sticker) -> f64 {
    p.base_mm_per_px * s.scale
}

pub fn recompute_contour(root: &Path, p: &Project, s: &mut Sticker) -> Result<(), String> {
    let dir = project_dir(root, &p.id);
    let mask = Mask::from_png_file(&dir.join(&s.mask_file))?;
    let k = mm_per_px(p, s);
    let offset_mm = if s.use_existing_border { 0.0 } else { s.offset_mm.max(0.0) };
    let res = compute_cut(&mask, s.mask_origin, &CutParams { offset_px: offset_mm / k, mm_per_px: k, smoothing: s.smoothing, shape: s.shape.clone() })?;
    s.contour = res.contour;
    s.warning = res.warning;
    Ok(())
}

/// Grava máscara e recorte de uma região e calcula a linha de corte.
fn materialize(root: &Path, p: &Project, loaded: &Loaded, region: &Region, s: &mut Sticker) -> Result<(), String> {
    let dir = project_dir(root, &p.id);
    std::fs::create_dir_all(dir.join("masks")).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(dir.join("cutouts")).map_err(|e| e.to_string())?;
    s.mask_origin = region.origin;
    s.mask_size = [region.mask.width as u32, region.mask.height as u32];
    s.center = [region.origin[0] as f64 + region.mask.width as f64 / 2.0, region.origin[1] as f64 + region.mask.height as f64 / 2.0];
    s.mask_file = format!("masks/{}_{}.png", s.id, s.rev);
    s.cutout_file = format!("cutouts/{}_{}.png", s.id, s.rev);
    std::fs::write(dir.join(&s.mask_file), region.mask.to_png_bytes()?).map_err(|e| e.to_string())?;
    let fill = p.source.mode != BackgroundMode::Transparent;
    let cut = render_cutout(&loaded.original, loaded.work_scale, &region.mask, region.origin, fill);
    save_png(&cut.image, &dir.join(&s.cutout_file))?;
    s.cutout_origin = cut.origin;
    s.cutout_size = cut.size;
    recompute_contour(root, p, s)
}

fn region_of(root: &Path, p: &Project, s: &Sticker) -> Result<Region, String> {
    let mask = Mask::from_png_file(&project_dir(root, &p.id).join(&s.mask_file))?;
    Ok(Region { mask, origin: s.mask_origin })
}

fn remove_files(root: &Path, p: &Project, s: &Sticker) {
    let _ = (root, p, s); // arquivos antigos ficam para "desfazer"; limpeza ocorre ao abrir o projeto
}

/// Detecta os desenhos, cria os contornos e monta a cartela.
pub fn analyze_project(root: &Path, p: &mut Project, loaded: &Loaded, defaults: &Defaults) -> Result<Vec<String>, String> {
    let dir = project_dir(root, &p.id);
    let analysis = segment::analyze(&loaded.work);
    std::fs::write(dir.join("foreground.png"), analysis.foreground.to_png_bytes()?).map_err(|e| e.to_string())?;
    p.source.work_width = loaded.work.width();
    p.source.work_height = loaded.work.height();
    p.source.work_scale = loaded.work_scale;
    p.source.mode = analysis.mode.clone();
    p.source.bg_color = analysis.bg_color;
    p.source.analyzed = true;

    let mut notes = Vec::new();
    let mut regions = if analysis.mode == BackgroundMode::Complex {
        notes.push("O fundo desta imagem tem muitos detalhes. Usei a imagem inteira como um adesivo — use \"Adicionar desenho\" para marcar cada personagem.".to_string());
        let mut m = Mask::new(loaded.work.width() as usize, loaded.work.height() as usize);
        m.data.iter_mut().for_each(|v| *v = 1);
        vec![Region { mask: m, origin: [0, 0] }]
    } else {
        segment::find_regions(&analysis.foreground)
    };
    if regions.is_empty() {
        return Err("Não encontrei nenhum desenho nesta imagem. Ela parece estar vazia ou toda da mesma cor.".into());
    }
    if regions.len() > 150 {
        regions.truncate(150);
        notes.push("A imagem tem muitos elementos; mantive os 150 primeiros.".into());
    }

    let largest = regions.iter().map(|r| r.mask.width.max(r.mask.height)).max().unwrap_or(1) as f64;
    p.base_mm_per_px = defaults.sticker_size_mm / largest;
    p.border_preset = defaults.border_preset.clone();
    let offset = preset_mm(&p.border_preset);
    let mode = analysis.mode.clone();

    // processamento paralelo dos adesivos
    let snapshot: Arc<Project> = Arc::new(p.clone());
    let n_threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).min(8).max(1);
    let mut results: Vec<Option<Result<Sticker, String>>> = (0..regions.len()).map(|_| None).collect();
    std::thread::scope(|scope| {
        let chunks: Vec<Vec<usize>> = (0..n_threads).map(|t| (0..regions.len()).filter(|i| i % n_threads == t).collect()).collect();
        let handles: Vec<_> = chunks
            .into_iter()
            .map(|idxs| {
                let regions = &regions;
                let snapshot = snapshot.clone();
                let mode = mode.clone();
                scope.spawn(move || {
                    idxs.into_iter()
                        .map(|i| {
                            let r = &regions[i];
                            let border = mode != BackgroundMode::Complex && segment::has_white_border(&loaded.work, r);
                            let mut s = Sticker {
                                id: new_id(),
                                name: format!("Adesivo {}", i + 1),
                                has_white_border: border,
                                use_existing_border: border,
                                offset_mm: offset,
                                ..Default::default()
                            };
                            (i, materialize(root, &snapshot, loaded, r, &mut s).map(|_| s))
                        })
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        for h in handles {
            for (i, r) in h.join().unwrap_or_default() {
                results[i] = Some(r);
            }
        }
    });
    p.stickers.clear();
    for r in results.into_iter().flatten() {
        match r {
            Ok(s) => p.stickers.push(s),
            Err(e) => notes.push(e),
        }
    }
    if p.stickers.is_empty() {
        return Err("Não consegui criar os contornos desta imagem.".into());
    }
    if p.stickers.iter().any(|s| s.has_white_border) {
        notes.push("Alguns desenhos já têm borda branca: o corte vai seguir essa borda.".into());
    }

    // monta a folha; se não couber, reduz o tamanho até caber (até 8 tentativas)
    for attempt in 0..8 {
        let res = auto_layout(p);
        if res.not_placed.is_empty() {
            if attempt > 0 {
                notes.push("Diminuí um pouco o tamanho dos adesivos para caberem todos em uma folha.".into());
            }
            break;
        }
        if attempt == 7 {
            notes.push(format!("{} adesivo(s) não couberam na folha.", res.not_placed.len()));
            break;
        }
        p.base_mm_per_px *= 0.88;
        let snapshot = p.clone();
        for s in p.stickers.iter_mut() {
            recompute_contour(root, &snapshot, s)?;
        }
    }
    p.step = p.step.max(2);
    p.updated_at = now();
    write_project(root, p)?;
    Ok(notes)
}

#[derive(Deserialize, Clone, Debug)]
pub struct Stroke {
    pub x: f64,
    pub y: f64,
    pub r: f64,
    pub add: bool,
}

/// Corrige a máscara com pincel (adicionar/apagar), em pixels de trabalho absolutos.
pub fn edit_mask(root: &Path, p: &Project, loaded: &Loaded, s: &Sticker, strokes: &[Stroke]) -> Result<Sticker, String> {
    let region = region_of(root, p, s)?;
    let mut x0 = region.origin[0];
    let mut y0 = region.origin[1];
    let mut x1 = x0 + region.mask.width as i64;
    let mut y1 = y0 + region.mask.height as i64;
    for st in strokes.iter().filter(|s| s.add) {
        x0 = x0.min((st.x - st.r).floor() as i64);
        y0 = y0.min((st.y - st.r).floor() as i64);
        x1 = x1.max((st.x + st.r).ceil() as i64 + 1);
        y1 = y1.max((st.y + st.r).ceil() as i64 + 1);
    }
    let (iw, ih) = (loaded.work.width() as i64, loaded.work.height() as i64);
    x0 = x0.max(0);
    y0 = y0.max(0);
    x1 = x1.min(iw);
    y1 = y1.min(ih);
    let mut m = Mask::new((x1 - x0).max(1) as usize, (y1 - y0).max(1) as usize);
    for y in 0..region.mask.height {
        for x in 0..region.mask.width {
            if region.mask.get(x, y) {
                let gx = region.origin[0] + x as i64 - x0;
                let gy = region.origin[1] + y as i64 - y0;
                if gx >= 0 && gy >= 0 && (gx as usize) < m.width && (gy as usize) < m.height {
                    m.set(gx as usize, gy as usize, true);
                }
            }
        }
    }
    for st in strokes {
        m.paint_circle((st.x - x0 as f64) as f32, (st.y - y0 as f64) as f32, st.r as f32, st.add);
    }
    let b = m.bbox().ok_or("O adesivo ficou vazio. Desfaça a última correção.")?;
    let cropped = m.crop(b.x as i64, b.y as i64, b.w, b.h);
    let new_region = Region { mask: cropped, origin: [x0 + b.x as i64, y0 + b.y as i64] };
    let mut out = s.clone();
    // mantém o desenho no mesmo lugar da folha apesar da mudança de centro
    let old_center = s.center;
    out.rev += 1;
    materialize(root, p, loaded, &new_region, &mut out)?;
    let k = mm_per_px(p, s);
    let d = crate::geometry::transform_point(out.center, old_center, k, s.rotation, [s.x, s.y]);
    out.x = d[0];
    out.y = d[1];
    remove_files(root, p, s);
    Ok(out)
}

fn place_like(p: &Project, src: &Sticker, new: &mut Sticker) {
    let k = mm_per_px(p, src);
    let d = crate::geometry::transform_point(new.center, src.center, k, src.rotation, [src.x, src.y]);
    new.x = d[0];
    new.y = d[1];
}

pub fn split_sticker(root: &Path, p: &Project, loaded: &Loaded, s: &Sticker) -> Result<Vec<Sticker>, String> {
    let region = region_of(root, p, s)?;
    let parts = segment::split_region(&region).ok_or("Não encontrei um jeito seguro de separar este desenho. Use \"Corrigir contorno\" e apague a ligação entre as partes.")?;
    let mut out = Vec::new();
    for (i, r) in parts.iter().enumerate() {
        let mut n = Sticker {
            id: new_id(),
            name: format!("{} ({})", s.name, i + 1),
            rev: 0,
            ..s.clone()
        };
        materialize(root, p, loaded, r, &mut n)?;
        place_like(p, s, &mut n);
        n.has_white_border = segment::has_white_border(&loaded.work, r);
        out.push(n);
    }
    Ok(out)
}

pub fn merge_stickers(root: &Path, p: &Project, loaded: &Loaded, a: &Sticker, b: &Sticker) -> Result<Sticker, String> {
    let ra = region_of(root, p, a)?;
    let rb = region_of(root, p, b)?;
    let r = segment::merge_regions(&ra, &rb);
    let mut n = Sticker { id: new_id(), rev: 0, ..a.clone() };
    materialize(root, p, loaded, &r, &mut n)?;
    place_like(p, a, &mut n);
    Ok(n)
}

pub fn add_from_rect(root: &Path, p: &Project, loaded: &Loaded, rect: [f64; 4]) -> Result<Sticker, String> {
    let (iw, ih) = (loaded.work.width() as f64, loaded.work.height() as f64);
    let x0 = rect[0].max(0.0).min(iw - 1.0);
    let y0 = rect[1].max(0.0).min(ih - 1.0);
    let x1 = (rect[0] + rect[2]).max(0.0).min(iw);
    let y1 = (rect[1] + rect[3]).max(0.0).min(ih);
    let r = segment::region_from_rect(&loaded.fg, x0 as i64, y0 as i64, (x1 - x0) as usize, (y1 - y0) as usize).ok_or("Marque uma área maior.")?;
    let mut s = Sticker {
        id: new_id(),
        name: format!("Adesivo {}", p.stickers.len() + 1),
        offset_mm: preset_mm(&p.border_preset),
        ..Default::default()
    };
    s.has_white_border = segment::has_white_border(&loaded.work, &r);
    s.use_existing_border = s.has_white_border;
    materialize(root, p, loaded, &r, &mut s)?;
    s.x = p.sheet.width_mm / 2.0;
    s.y = p.sheet.height_mm / 2.0;
    Ok(s)
}

pub fn duplicate_sticker(root: &Path, p: &Project, s: &Sticker) -> Result<Sticker, String> {
    let dir = project_dir(root, &p.id);
    let mut n = s.clone();
    n.id = new_id();
    n.rev = 0;
    n.name = format!("{} (cópia)", s.name);
    n.mask_file = format!("masks/{}_0.png", n.id);
    n.cutout_file = format!("cutouts/{}_0.png", n.id);
    std::fs::copy(dir.join(&s.mask_file), dir.join(&n.mask_file)).map_err(|e| e.to_string())?;
    std::fs::copy(dir.join(&s.cutout_file), dir.join(&n.cutout_file)).map_err(|e| e.to_string())?;
    n.x += 8.0;
    n.y += 8.0;
    Ok(n)
}

// ---------------------------------------------------------------- projetos

pub fn duplicate_project(root: &Path, id: &str) -> Result<Project, String> {
    let mut p = read_project(root, id)?;
    let new = new_id();
    let src = project_dir(root, id);
    let dst = project_dir(root, &new);
    copy_dir(&src, &dst).map_err(|e| format!("Não foi possível duplicar: {e}"))?;
    p.id = new;
    p.name = format!("{} (cópia)", p.name);
    p.created_at = now();
    p.updated_at = p.created_at.clone();
    write_project(root, &p)?;
    Ok(p)
}

fn copy_dir(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for e in std::fs::read_dir(src)? {
        let e = e?;
        let t = dst.join(e.file_name());
        if e.file_type()?.is_dir() {
            copy_dir(&e.path(), &t)?;
        } else {
            std::fs::copy(e.path(), t)?;
        }
    }
    Ok(())
}

pub fn delete_project_files(root: &Path, id: &str) -> Result<(), String> {
    if id.is_empty() || id.contains('/') || id.contains('\\') || id.contains("..") {
        return Err("Projeto inválido.".into());
    }
    let dir = project_dir(root, id);
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| format!("Não foi possível excluir: {e}"))?;
    }
    Ok(())
}

pub fn safe_project_name(name: &str) -> String {
    let n = name.trim();
    if n.is_empty() { "Meu projeto".into() } else { n.chars().take(80).collect() }
}

#[allow(dead_code)]
pub fn export_folder_name(p: &Project) -> String {
    sanitize_name(&p.name)
}
