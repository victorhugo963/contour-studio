//! Criação da linha de corte: offset euclidiano real + suavização + vetorização.

use super::mask::Mask;
use crate::geometry::contour::{gaussian_blur, outer_contour};
use crate::geometry::{bounds, circle, min_enclosing_circle, rounded_rect, simplify_closed, validate, Pt};
use crate::models::CutShape;

pub struct CutParams {
    /// margem em pixels de trabalho
    pub offset_px: f64,
    /// milímetros por pixel de trabalho (já considerando a escala do adesivo)
    pub mm_per_px: f64,
    pub smoothing: u8,
    pub shape: CutShape,
}

pub struct CutResult {
    pub contour: Vec<Pt>,
    pub warning: Option<String>,
}

fn smoothing_sigma_mm(level: u8) -> f64 {
    match level {
        0 => 0.0,
        1 => 0.15,
        2 => 0.35,
        _ => 0.75,
    }
}

/// Calcula a linha de corte externa (coordenadas absolutas em pixels de trabalho).
pub fn compute_cut(mask: &Mask, origin: [i64; 2], p: &CutParams) -> Result<CutResult, String> {
    if mask.count() == 0 {
        return Err("Este adesivo ficou vazio. Use 'Corrigir contorno' para pintar o desenho.".into());
    }
    let filled = mask.fill_holes();
    let mm_per_px = p.mm_per_px.max(1e-6);
    let sigma = (smoothing_sigma_mm(p.smoothing) / mm_per_px).min(40.0);
    let offset = p.offset_px.max(0.0);
    let mut warning = None;

    // Raios de fechamento testados para unir partes soltas numa única linha fechada.
    let diag = ((mask.width.pow(2) + mask.height.pow(2)) as f64).sqrt();
    let mut closings = vec![0.0f64];
    let mut r = (1.0 / mm_per_px).max(2.0); // começa com ~1 mm
    while r < diag * 0.25 {
        closings.push(r);
        r *= 1.6;
    }

    // Conectividade é verificada DEPOIS da suavização: uma ponte fina poderia
    // desaparecer no desfoque e deixar parte do desenho fora do corte.
    let build = |cr: f64, keep_largest: bool| -> (Mask, Vec<f32>, i64, usize) {
        let pad = (offset + cr + sigma * 3.0 + 4.0).ceil() as i64;
        let w = mask.width + 2 * pad as usize;
        let h = mask.height + 2 * pad as usize;
        let mut m = filled.crop(-pad, -pad, w, h).dilate(offset as f32);
        if cr > 0.0 {
            m = m.close(cr as f32);
        }
        if keep_largest {
            m = m.keep_largest();
        }
        let m = m.fill_holes();
        let field: Vec<f32> = m.data.iter().map(|&v| v as f32).collect();
        let field = gaussian_blur(&field, m.width, m.height, sigma as f32);
        let thr = Mask { width: m.width, height: m.height, data: field.iter().map(|&v| (v >= 0.5) as u8).collect() };
        let parts = thr.components().1.len() - 1;
        (m, field, pad, parts)
    };
    let mut chosen: Option<(Mask, Vec<f32>, i64)> = None;
    for &cr in &closings {
        let (m, field, pad, parts) = build(cr, false);
        if parts <= 1 {
            if cr > 0.0 {
                warning = Some("Partes soltas do desenho foram unidas em um único adesivo.".into());
            }
            chosen = Some((m, field, pad));
            break;
        }
    }
    let (m, field, pad) = match chosen {
        Some(c) => c,
        None => {
            let (m, field, pad, _) = build(0.0, true);
            warning = Some("Algumas partes pequenas ficaram fora da linha de corte.".into());
            (m, field, pad)
        }
    };
    let raw = outer_contour(&field, m.width, m.height).ok_or("Não foi possível criar a linha de corte.")?;
    let ox = (origin[0] - pad) as f64;
    let oy = (origin[1] - pad) as f64;
    let abs: Vec<Pt> = raw.iter().map(|q| [q[0] + ox, q[1] + oy]).collect();

    let eps = (0.04 / mm_per_px).max(0.25);
    let simplified = simplify_closed(&abs, eps);

    let shaped: Vec<Pt> = match p.shape {
        CutShape::Contour => simplified,
        CutShape::Rect => {
            let (x0, y0, x1, y1) = bounds(&simplified);
            rounded_rect(x0, y0, x1, y1, 0.0)
        }
        CutShape::Rounded => {
            let (x0, y0, x1, y1) = bounds(&simplified);
            rounded_rect(x0, y0, x1, y1, 3.0 / mm_per_px)
        }
        CutShape::Circle => {
            let (cx, cy, r) = min_enclosing_circle(&simplified);
            circle(cx, cy, r, 120)
        }
    };
    let contour = validate(&shaped).ok_or("A linha de corte ficou inválida.")?;
    Ok(CutResult { contour, warning })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::{area, is_self_intersecting};

    fn disk(r: f32) -> Mask {
        let s = (r * 2.0 + 4.0) as usize;
        let mut m = Mask::new(s, s);
        m.paint_circle(s as f32 / 2.0, s as f32 / 2.0, r, true);
        m
    }

    #[test]
    fn offset_3mm_is_accurate() {
        // 0,1 mm por pixel -> 3 mm = 30 px; disco de raio 100 px -> corte em 130 px
        let m = disk(100.0);
        let c = (m.width as f64 / 2.0, m.height as f64 / 2.0);
        let res = compute_cut(&m, [0, 0], &CutParams { offset_px: 30.0, mm_per_px: 0.1, smoothing: 2, shape: CutShape::Contour }).unwrap();
        for p in &res.contour {
            let d = ((p[0] - c.0).powi(2) + (p[1] - c.1).powi(2)).sqrt();
            // tolerância de 1 px = 0,1 mm
            assert!((d - 130.0).abs() < 1.0, "distância {d}");
        }
        assert!(!is_self_intersecting(&res.contour));
    }

    #[test]
    fn interior_holes_do_not_create_cut_lines() {
        let mut m = disk(60.0);
        let c = m.width as f32 / 2.0;
        m.paint_circle(c - 20.0, c, 10.0, false);
        m.paint_circle(c + 20.0, c, 10.0, false);
        let res = compute_cut(&m, [0, 0], &CutParams { offset_px: 10.0, mm_per_px: 0.1, smoothing: 1, shape: CutShape::Contour }).unwrap();
        let expect = std::f64::consts::PI * 70.0 * 70.0;
        assert!((area(&res.contour) - expect).abs() / expect < 0.02);
    }

    #[test]
    fn separated_parts_become_single_closed_line() {
        let mut m = Mask::new(200, 80);
        m.paint_circle(40.0, 40.0, 30.0, true);
        m.paint_circle(160.0, 40.0, 30.0, true); // vão de 60 px
        let res = compute_cut(&m, [0, 0], &CutParams { offset_px: 10.0, mm_per_px: 0.1, smoothing: 2, shape: CutShape::Contour }).unwrap();
        assert!(res.warning.is_some());
        let (x0, _, x1, _) = bounds(&res.contour);
        assert!(x0 < 5.0 && x1 > 195.0);
    }

    #[test]
    fn geometric_shapes() {
        let m = disk(50.0);
        for shape in [CutShape::Rect, CutShape::Rounded, CutShape::Circle] {
            let res = compute_cut(&m, [0, 0], &CutParams { offset_px: 10.0, mm_per_px: 0.1, smoothing: 0, shape: shape.clone() }).unwrap();
            assert!(res.contour.len() >= 4);
            let (x0, y0, x1, y1) = bounds(&res.contour);
            assert!(((x1 - x0) - 120.0).abs() < 2.0, "{:?} largura {}", shape, x1 - x0);
            assert!(((y1 - y0) - 120.0).abs() < 2.0);
        }
    }
}
