//! Arte de impressão em PNG com escala física correta (metadado de DPI no PNG).

use crate::geometry::{bounds, transform_point, Pt};
use crate::layout::sticker_contour_mm;
use crate::models::Project;
use image::{Rgba, RgbaImage};
use std::path::Path;

pub const PRINT_DPI: f64 = 300.0;

pub fn mm_to_px(mm: f64, dpi: f64) -> f64 {
    mm / 25.4 * dpi
}

fn parse_hex(c: &str) -> [u8; 3] {
    let s = c.trim_start_matches('#');
    if s.len() == 6 {
        if let Ok(v) = u32::from_str_radix(s, 16) {
            return [(v >> 16) as u8, (v >> 8) as u8, v as u8];
        }
    }
    [255, 255, 255]
}

/// Preenche um polígono (coordenadas em px) com a cor dada — regra par/ímpar.
pub fn fill_polygon(img: &mut RgbaImage, poly: &[Pt], color: [u8; 3]) {
    if poly.len() < 3 {
        return;
    }
    let (_, y0, _, y1) = bounds(poly);
    let h = img.height() as i64;
    let w = img.width() as i64;
    let ys = (y0.floor() as i64).max(0);
    let ye = (y1.ceil() as i64).min(h - 1);
    let n = poly.len();
    let mut xs: Vec<f64> = Vec::new();
    for y in ys..=ye {
        let cy = y as f64 + 0.5;
        xs.clear();
        for i in 0..n {
            let a = poly[i];
            let b = poly[(i + 1) % n];
            if (a[1] <= cy && b[1] > cy) || (b[1] <= cy && a[1] > cy) {
                xs.push(a[0] + (cy - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
            }
        }
        xs.sort_by(|a, b| a.partial_cmp(b).unwrap());
        for pair in xs.chunks(2) {
            if pair.len() < 2 {
                break;
            }
            let xa = ((pair[0] - 0.5).ceil() as i64).max(0);
            let xb = ((pair[1] - 0.5).floor() as i64).min(w - 1);
            for x in xa..=xb {
                img.put_pixel(x as u32, y as u32, Rgba([color[0], color[1], color[2], 255]));
            }
        }
    }
}

fn sample_bilinear_premul(img: &RgbaImage, x: f64, y: f64) -> [f32; 4] {
    let fx = x - 0.5;
    let fy = y - 0.5;
    let x0 = fx.floor() as i64;
    let y0 = fy.floor() as i64;
    let tx = (fx - x0 as f64) as f32;
    let ty = (fy - y0 as f64) as f32;
    let get = |xx: i64, yy: i64| -> [f32; 4] {
        if xx < 0 || yy < 0 || xx >= img.width() as i64 || yy >= img.height() as i64 {
            return [0.0; 4];
        }
        let p = img.get_pixel(xx as u32, yy as u32).0;
        let a = p[3] as f32 / 255.0;
        [p[0] as f32 * a, p[1] as f32 * a, p[2] as f32 * a, a]
    };
    let (p00, p10, p01, p11) = (get(x0, y0), get(x0 + 1, y0), get(x0, y0 + 1), get(x0 + 1, y0 + 1));
    let mut out = [0f32; 4];
    for c in 0..4 {
        let a = p00[c] * (1.0 - tx) + p10[c] * tx;
        let b = p01[c] * (1.0 - tx) + p11[c] * tx;
        out[c] = a * (1.0 - ty) + b * ty;
    }
    out
}

/// Renderiza a folha inteira (fundo branco) na resolução pedida.
pub fn render_sheet(project: &Project, project_dir: &Path, dpi: f64) -> Result<RgbaImage, String> {
    let wpx = mm_to_px(project.sheet.width_mm, dpi).round() as u32;
    let hpx = mm_to_px(project.sheet.height_mm, dpi).round() as u32;
    let mut img = RgbaImage::from_pixel(wpx, hpx, Rgba([255, 255, 255, 255]));
    let mm2px = dpi / 25.4;
    let border = parse_hex(&project.border_color);

    for s in project.stickers.iter().filter(|s| s.approved) {
        if border != [255, 255, 255] {
            let poly: Vec<Pt> = sticker_contour_mm(project, s).iter().map(|p| [p[0] * mm2px, p[1] * mm2px]).collect();
            fill_polygon(&mut img, &poly, border);
        }
        let path = project_dir.join(&s.cutout_file);
        let cut = image::open(&path).map_err(|e| format!("Não encontrei a arte do adesivo \"{}\": {e}", s.name))?.to_rgba8();
        let k = project.base_mm_per_px * s.scale; // mm por pixel de trabalho
        let src_per_work_x = cut.width() as f64 / s.cutout_size[0].max(1e-9);
        let src_per_work_y = cut.height() as f64 / s.cutout_size[1].max(1e-9);

        // caixa do recorte na folha
        let o = s.cutout_origin;
        let sz = s.cutout_size;
        let corners: Vec<Pt> = [[o[0], o[1]], [o[0] + sz[0], o[1]], [o[0] + sz[0], o[1] + sz[1]], [o[0], o[1] + sz[1]]]
            .iter()
            .map(|p| {
                let q = transform_point(*p, s.center, k, s.rotation, [s.x, s.y]);
                [q[0] * mm2px, q[1] * mm2px]
            })
            .collect();
        let (bx0, by0, bx1, by1) = bounds(&corners);
        let ux0 = (bx0.floor() as i64).max(0);
        let uy0 = (by0.floor() as i64).max(0);
        let ux1 = (bx1.ceil() as i64).min(wpx as i64 - 1);
        let uy1 = (by1.ceil() as i64).min(hpx as i64 - 1);
        let a = (-s.rotation).to_radians();
        let (sn, cs) = a.sin_cos();
        for v in uy0..=uy1 {
            for u in ux0..=ux1 {
                let mx = (u as f64 + 0.5) / mm2px - s.x;
                let my = (v as f64 + 0.5) / mm2px - s.y;
                // rotação inversa e escala inversa -> pixels de trabalho
                let lx = (mx * cs - my * sn) / k + s.center[0];
                let ly = (mx * sn + my * cs) / k + s.center[1];
                let sx = (lx - o[0]) * src_per_work_x;
                let sy = (ly - o[1]) * src_per_work_y;
                if sx < -1.0 || sy < -1.0 || sx > cut.width() as f64 + 1.0 || sy > cut.height() as f64 + 1.0 {
                    continue;
                }
                let p = sample_bilinear_premul(&cut, sx, sy);
                if p[3] <= 0.001 {
                    continue;
                }
                let dst = img.get_pixel_mut(u as u32, v as u32);
                let inv = 1.0 - p[3];
                for c in 0..3 {
                    dst.0[c] = (p[c] + dst.0[c] as f32 * inv).round().clamp(0.0, 255.0) as u8;
                }
            }
        }
    }
    Ok(img)
}

/// Grava PNG RGB com metadado de resolução (pHYs), para manter a escala física.
pub fn save_png_with_dpi(img: &RgbaImage, path: &Path, dpi: f64) -> Result<(), String> {
    let file = std::fs::File::create(path).map_err(|e| format!("Não foi possível criar {}: {e}", path.display()))?;
    let w = std::io::BufWriter::new(file);
    let mut enc = png::Encoder::new(w, img.width(), img.height());
    enc.set_color(png::ColorType::Rgb);
    enc.set_depth(png::BitDepth::Eight);
    let ppm = (dpi / 0.0254).round() as u32;
    enc.set_pixel_dims(Some(png::PixelDimensions { xppu: ppm, yppu: ppm, unit: png::Unit::Meter }));
    let mut wr = enc.write_header().map_err(|e| e.to_string())?;
    let rgb: Vec<u8> = img.as_raw().chunks(4).flat_map(|p| [p[0], p[1], p[2]]).collect();
    wr.write_image_data(&rgb).map_err(|e| e.to_string())?;
    Ok(())
}

/// Desenha as marcas de registro (pretas) na imagem da folha.
pub fn draw_reg_marks(img: &mut RgbaImage, sheet: &crate::models::Sheet, dpi: f64) {
    let k = dpi / 25.4;
    let (w, h) = (img.width() as i64, img.height() as i64);
    for r in crate::regmarks::mark_rects(sheet) {
        let x0 = (r[0] * k).round() as i64;
        let y0 = (r[1] * k).round() as i64;
        let x1 = ((r[0] + r[2]) * k).round() as i64;
        let y1 = ((r[1] + r[3]) * k).round() as i64;
        for y in y0.max(0)..y1.min(h) {
            for x in x0.max(0)..x1.min(w) {
                img.put_pixel(x as u32, y as u32, Rgba([0, 0, 0, 255]));
            }
        }
    }
}
