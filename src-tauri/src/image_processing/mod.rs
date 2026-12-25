//! Motor de identificação de desenhos e criação de contornos.

pub mod cutline;
pub mod distance;
pub mod mask;
pub mod segment;

use image::{imageops::FilterType, RgbaImage};
use mask::Mask;
use std::path::Path;

/// Maior lado da imagem usada na detecção. Os recortes impressos usam sempre
/// a imagem original em resolução total.
pub const WORK_MAX_SIDE: u32 = 3000;

pub fn load_rgba(path: &Path) -> Result<RgbaImage, String> {
    let reader = image::ImageReader::open(path)
        .map_err(|e| format!("Não foi possível abrir a imagem: {e}"))?
        .with_guessed_format()
        .map_err(|e| format!("Formato de imagem não reconhecido: {e}"))?;
    let mut reader = reader;
    reader.no_limits();
    let img = reader
        .decode()
        .map_err(|e| format!("Esta imagem não pôde ser lida. Tente salvar como PNG ou JPG. ({e})"))?;
    Ok(img.to_rgba8())
}

/// Reduz a imagem para a resolução de trabalho. Retorna (imagem, escala original/trabalho).
pub fn make_work_image(img: &RgbaImage) -> (RgbaImage, f64) {
    let (w, h) = img.dimensions();
    let side = w.max(h);
    if side <= WORK_MAX_SIDE {
        return (img.clone(), 1.0);
    }
    let s = WORK_MAX_SIDE as f64 / side as f64;
    let nw = ((w as f64 * s).round() as u32).max(1);
    let nh = ((h as f64 * s).round() as u32).max(1);
    let small = image::imageops::resize(img, nw, nh, FilterType::Triangle);
    (small, w as f64 / nw as f64)
}

pub struct Cutout {
    pub image: RgbaImage,
    /// posição/tamanho em pixels de trabalho
    pub origin: [f64; 2],
    pub size: [f64; 2],
}

fn sample_mask_bilinear(m: &Mask, x: f64, y: f64) -> f32 {
    // (x, y) em coordenadas da máscara, centro do pixel em +0.5
    let fx = x - 0.5;
    let fy = y - 0.5;
    let x0 = fx.floor() as i64;
    let y0 = fy.floor() as i64;
    let tx = (fx - x0 as f64) as f32;
    let ty = (fy - y0 as f64) as f32;
    let g = |xx: i64, yy: i64| m.get_i(xx, yy) as u8 as f32;
    let a = g(x0, y0) * (1.0 - tx) + g(x0 + 1, y0) * tx;
    let b = g(x0, y0 + 1) * (1.0 - tx) + g(x0 + 1, y0 + 1) * tx;
    a * (1.0 - ty) + b * ty
}

/// Recorta a arte do desenho na imagem original (resolução total) usando a máscara.
/// `fill_interior`: em fundo liso, os brancos internos fazem parte da arte.
pub fn render_cutout(original: &RgbaImage, work_scale: f64, mask: &Mask, origin: [i64; 2], fill_interior: bool) -> Cutout {
    let m = if fill_interior { mask.fill_holes() } else { mask.clone() };
    let pad = 2.0;
    let wx0 = origin[0] as f64 - pad;
    let wy0 = origin[1] as f64 - pad;
    let wx1 = origin[0] as f64 + m.width as f64 + pad;
    let wy1 = origin[1] as f64 + m.height as f64 + pad;
    let (ow, oh) = (original.width() as i64, original.height() as i64);
    let ox0 = ((wx0 * work_scale).floor() as i64).clamp(0, ow);
    let oy0 = ((wy0 * work_scale).floor() as i64).clamp(0, oh);
    let ox1 = ((wx1 * work_scale).ceil() as i64).clamp(0, ow);
    let oy1 = ((wy1 * work_scale).ceil() as i64).clamp(0, oh);
    let cw = (ox1 - ox0).max(1) as u32;
    let ch = (oy1 - oy0).max(1) as u32;
    let mut out = RgbaImage::new(cw, ch);
    for y in 0..ch {
        for x in 0..cw {
            let gx = ox0 + x as i64;
            let gy = oy0 + y as i64;
            if gx >= ow || gy >= oh {
                continue;
            }
            let p = original.get_pixel(gx as u32, gy as u32).0;
            // centro do pixel original em coordenadas de trabalho
            let wx = (gx as f64 + 0.5) / work_scale - origin[0] as f64;
            let wy = (gy as f64 + 0.5) / work_scale - origin[1] as f64;
            let a = sample_mask_bilinear(&m, wx, wy);
            if a <= 0.0 {
                continue;
            }
            let alpha = (p[3] as f32 * a).round().clamp(0.0, 255.0) as u8;
            out.put_pixel(x, y, image::Rgba([p[0], p[1], p[2], alpha]));
        }
    }
    Cutout {
        image: out,
        origin: [ox0 as f64 / work_scale, oy0 as f64 / work_scale],
        size: [cw as f64 / work_scale, ch as f64 / work_scale],
    }
}

/// Grava um PNG RGBA.
pub fn save_png(img: &RgbaImage, path: &Path) -> Result<(), String> {
    img.save_with_format(path, image::ImageFormat::Png).map_err(|e| format!("Erro ao salvar imagem: {e}"))
}
