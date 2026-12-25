//! Identificação e separação dos desenhos.
//!
//! Estratégias:
//! - Fundo transparente: canal alfa.
//! - Fundo liso (branco ou de cor única): cor do fundo estimada pela moldura da
//!   imagem + flood fill a partir das bordas. Áreas brancas internas que não tocam
//!   o fundo externo continuam sendo parte do desenho.
//! - Fundo complexo: não há separação confiável; a imagem inteira vira um único
//!   adesivo e o usuário marca os desenhos manualmente ("Adicionar desenho").
//!
//! Depois, componentes conectados são agrupados por proximidade (um personagem
//! com detalhes soltos continua sendo um adesivo só).

use super::mask::{BBox, Mask};
use crate::models::BackgroundMode;
use image::RgbaImage;
use std::collections::VecDeque;

pub struct Analysis {
    pub mode: BackgroundMode,
    pub bg_color: [u8; 3],
    pub foreground: Mask,
}

#[derive(Clone, Debug)]
pub struct Region {
    /// máscara recortada (pixels de trabalho)
    pub mask: Mask,
    /// posição do canto superior esquerdo da máscara na imagem de trabalho
    pub origin: [i64; 2],
}

fn color_dist(a: [u8; 3], b: [u8; 3]) -> f32 {
    let dr = a[0] as f32 - b[0] as f32;
    let dg = a[1] as f32 - b[1] as f32;
    let db = a[2] as f32 - b[2] as f32;
    (dr * dr + dg * dg + db * db).sqrt()
}

fn median(v: &mut Vec<u8>) -> u8 {
    v.sort_unstable();
    v[v.len() / 2]
}

pub fn analyze(img: &RgbaImage) -> Analysis {
    let (w, h) = (img.width() as usize, img.height() as usize);
    let raw = img.as_raw();
    let total = w * h;

    // 1) Transparência
    let transparent = (0..total).filter(|&i| raw[i * 4 + 3] < 16).count();
    if transparent as f64 > total as f64 * 0.005 {
        let mut m = Mask::new(w, h);
        for i in 0..total {
            m.data[i] = (raw[i * 4 + 3] >= 48) as u8;
        }
        return Analysis { mode: BackgroundMode::Transparent, bg_color: [255, 255, 255], foreground: m };
    }

    // 2) Moldura da imagem para estimar o fundo
    let ring = 2usize.min(w / 4).min(h / 4).max(1);
    let mut border_idx = Vec::new();
    for y in 0..h {
        for x in 0..w {
            if x < ring || y < ring || x >= w - ring || y >= h - ring {
                border_idx.push(y * w + x);
            }
        }
    }
    let px = |i: usize| [raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2]];
    let mut rs: Vec<u8> = border_idx.iter().map(|&i| raw[i * 4]).collect();
    let mut gs: Vec<u8> = border_idx.iter().map(|&i| raw[i * 4 + 1]).collect();
    let mut bs: Vec<u8> = border_idx.iter().map(|&i| raw[i * 4 + 2]).collect();
    let bg = [median(&mut rs), median(&mut gs), median(&mut bs)];
    let mut dists: Vec<f32> = border_idx.iter().map(|&i| color_dist(px(i), bg)).collect();
    let uniform = dists.iter().filter(|&&d| d <= 30.0).count() as f64 / dists.len().max(1) as f64;

    if uniform < 0.6 {
        let mut m = Mask::new(w, h);
        m.data.iter_mut().for_each(|v| *v = 1);
        return Analysis { mode: BackgroundMode::Complex, bg_color: bg, foreground: m };
    }

    // tolerância adaptativa ao ruído do fundo (ex.: compressão JPG)
    let mut close: Vec<f32> = dists.drain(..).filter(|&d| d <= 30.0).collect();
    close.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let p95 = close.get((close.len() as f64 * 0.95) as usize).copied().unwrap_or(0.0);
    let tol = (p95 * 1.5 + 14.0).clamp(18.0, 60.0);

    // 3) Flood fill do fundo a partir das bordas (vizinhança 4)
    let is_bg = |i: usize| color_dist(px(i), bg) <= tol;
    let mut reached = vec![false; total];
    let mut q = VecDeque::new();
    for &i in &border_idx {
        if is_bg(i) && !reached[i] {
            reached[i] = true;
            q.push_back(i);
        }
    }
    while let Some(i) = q.pop_front() {
        let x = i % w;
        let y = i / w;
        let mut visit = |j: usize, q: &mut VecDeque<usize>| {
            if !reached[j] && is_bg(j) {
                reached[j] = true;
                q.push_back(j);
            }
        };
        if x > 0 { visit(i - 1, &mut q); }
        if x + 1 < w { visit(i + 1, &mut q); }
        if y > 0 { visit(i - w, &mut q); }
        if y + 1 < h { visit(i + w, &mut q); }
    }
    let mut m = Mask::new(w, h);
    for i in 0..total {
        m.data[i] = (!reached[i]) as u8;
    }
    Analysis { mode: BackgroundMode::Solid, bg_color: bg, foreground: m }
}

/// Agrupa o primeiro plano em desenhos individuais.
pub fn find_regions(fg: &Mask) -> Vec<Region> {
    let (w, h) = (fg.width, fg.height);
    let diag = ((w * w + h * h) as f64).sqrt();
    let speck = ((w * h) as f64 * 0.00003).max(12.0) as usize;
    let clean = fg.remove_small(speck);
    if clean.count() == 0 {
        return vec![];
    }
    // une partes separadas por até ~0,6% da diagonal
    let group_gap = (diag * 0.006).max(3.0) as f32;
    let grouped = clean.dilate(group_gap / 2.0);
    let (labels, areas) = grouped.components();

    let n = areas.len();
    let mut boxes: Vec<Option<(usize, usize, usize, usize)>> = vec![None; n];
    let mut fg_area = vec![0usize; n];
    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            if clean.data[i] == 0 {
                continue;
            }
            let l = labels[i] as usize;
            fg_area[l] += 1;
            boxes[l] = Some(match boxes[l] {
                None => (x, y, x, y),
                Some((x0, y0, x1, y1)) => (x0.min(x), y0.min(y), x1.max(x), y1.max(y)),
            });
        }
    }
    let largest = fg_area.iter().copied().max().unwrap_or(0);
    let min_area = ((largest as f64) * 0.01).max(80.0) as usize;

    let mut regions = Vec::new();
    for l in 1..n {
        let Some((x0, y0, x1, y1)) = boxes[l] else { continue };
        if fg_area[l] < min_area {
            continue;
        }
        let bw = x1 - x0 + 1;
        let bh = y1 - y0 + 1;
        let mut m = Mask::new(bw, bh);
        for yy in 0..bh {
            for xx in 0..bw {
                let i = (y0 + yy) * w + (x0 + xx);
                if clean.data[i] != 0 && labels[i] as usize == l {
                    m.data[yy * bw + xx] = 1;
                }
            }
        }
        regions.push(Region { mask: m, origin: [x0 as i64, y0 as i64] });
    }
    sort_reading_order(&mut regions);
    regions
}

/// Ordena como leitura: linhas de cima para baixo, da esquerda para a direita.
pub fn sort_reading_order(regions: &mut Vec<Region>) {
    if regions.is_empty() {
        return;
    }
    let avg_h = regions.iter().map(|r| r.mask.height as f64).sum::<f64>() / regions.len() as f64;
    regions.sort_by(|a, b| {
        let ay = a.origin[1] as f64 + a.mask.height as f64 / 2.0;
        let by = b.origin[1] as f64 + b.mask.height as f64 / 2.0;
        let ra = (ay / (avg_h * 0.75)).floor();
        let rb = (by / (avg_h * 0.75)).floor();
        ra.partial_cmp(&rb).unwrap().then(a.origin[0].cmp(&b.origin[0]))
    });
}

/// Detecta se o desenho já tem uma borda branca (ou bem clara) ao redor.
pub fn has_white_border(img: &RgbaImage, region: &Region) -> bool {
    let m = &region.mask;
    let dist = m.distance_to_background();
    let diag = ((img.width().pow(2) + img.height().pow(2)) as f64).sqrt();
    let rw = (diag * 0.002).max(2.0) as f32;
    let (mut outer_total, mut outer_white, mut inner_total, mut inner_white) = (0usize, 0usize, 0usize, 0usize);
    for y in 0..m.height {
        for x in 0..m.width {
            let d = dist[y * m.width + x];
            if d <= 0.0 {
                continue;
            }
            let gx = x as i64 + region.origin[0];
            let gy = y as i64 + region.origin[1];
            if gx < 0 || gy < 0 || gx >= img.width() as i64 || gy >= img.height() as i64 {
                continue;
            }
            let p = img.get_pixel(gx as u32, gy as u32).0;
            let white = p[3] >= 200 && p[0].min(p[1]).min(p[2]) >= 225;
            if d <= rw {
                outer_total += 1;
                outer_white += white as usize;
            } else if d <= rw * 4.0 {
                inner_total += 1;
                inner_white += white as usize;
            }
        }
    }
    let frac = |a: usize, t: usize| if t == 0 { 0.0 } else { a as f64 / t as f64 };
    frac(outer_white, outer_total) >= 0.75 || frac(inner_white, inner_total) >= 0.8
}

fn region_from_full(mask: &Mask, origin: [i64; 2]) -> Option<Region> {
    let b: BBox = mask.bbox()?;
    let m = mask.crop(b.x as i64, b.y as i64, b.w, b.h);
    Some(Region { mask: m, origin: [origin[0] + b.x as i64, origin[1] + b.y as i64] })
}

/// Separa um desenho que ficou grudado em outro.
/// 1) Se já há partes desconectadas, separa por partes.
/// 2) Senão, procura um "estrangulamento": erode até surgirem dois núcleos e
///    distribui os pixels pelo núcleo mais próximo (watershed simplificado).
pub fn split_region(region: &Region) -> Option<Vec<Region>> {
    let m = &region.mask;
    let total = m.count();
    if total == 0 {
        return None;
    }
    let min_part = ((total as f64) * 0.03).max(20.0) as usize;

    let (labels, areas) = m.components();
    let big: Vec<usize> = (1..areas.len()).filter(|&l| areas[l] >= min_part).collect();
    if big.len() >= 2 {
        let mut out = Vec::new();
        for &l in &big {
            let mut part = Mask::new(m.width, m.height);
            for i in 0..labels.len() {
                part.data[i] = (labels[i] as usize == l) as u8;
            }
            if let Some(r) = region_from_full(&part, region.origin) {
                out.push(r);
            }
        }
        sort_reading_order(&mut out);
        return Some(out);
    }

    let dist = m.distance_to_background();
    let maxd = dist.iter().cloned().fold(0.0f32, f32::max);
    let step = (maxd / 40.0).max(1.0);
    let mut t = step;
    while t < maxd * 0.85 {
        let mut core = Mask::new(m.width, m.height);
        for i in 0..dist.len() {
            core.data[i] = (dist[i] > t) as u8;
        }
        let (cl, ca) = core.components();
        let seeds: Vec<usize> = (1..ca.len()).filter(|&l| ca[l] >= (min_part / 8).max(6)).collect();
        if seeds.len() >= 2 {
            // crescimento a partir dos núcleos (BFS geodésico dentro da máscara)
            let w = m.width;
            let mut owner = vec![0u32; dist.len()];
            let mut q = VecDeque::new();
            for i in 0..cl.len() {
                if seeds.contains(&(cl[i] as usize)) {
                    owner[i] = cl[i];
                    q.push_back(i);
                }
            }
            while let Some(i) = q.pop_front() {
                let x = (i % w) as i64;
                let y = (i / w) as i64;
                for (dx, dy) in [(1i64, 0i64), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)] {
                    let nx = x + dx;
                    let ny = y + dy;
                    if nx < 0 || ny < 0 || nx >= w as i64 || ny >= m.height as i64 {
                        continue;
                    }
                    let j = ny as usize * w + nx as usize;
                    if m.data[j] != 0 && owner[j] == 0 {
                        owner[j] = owner[i];
                        q.push_back(j);
                    }
                }
            }
            let mut out = Vec::new();
            for &s in &seeds {
                let mut part = Mask::new(m.width, m.height);
                for i in 0..owner.len() {
                    part.data[i] = (owner[i] as usize == s) as u8;
                }
                if part.count() >= min_part {
                    if let Some(r) = region_from_full(&part, region.origin) {
                        out.push(r);
                    }
                }
            }
            if out.len() >= 2 {
                sort_reading_order(&mut out);
                return Some(out);
            }
        }
        t += step;
    }
    None
}

/// Junta duas regiões em uma.
pub fn merge_regions(a: &Region, b: &Region) -> Region {
    let x0 = a.origin[0].min(b.origin[0]);
    let y0 = a.origin[1].min(b.origin[1]);
    let x1 = (a.origin[0] + a.mask.width as i64).max(b.origin[0] + b.mask.width as i64);
    let y1 = (a.origin[1] + a.mask.height as i64).max(b.origin[1] + b.mask.height as i64);
    let (w, h) = ((x1 - x0) as usize, (y1 - y0) as usize);
    let mut m = Mask::new(w, h);
    for r in [a, b] {
        for y in 0..r.mask.height {
            for x in 0..r.mask.width {
                if r.mask.get(x, y) {
                    m.set((r.origin[0] - x0) as usize + x, (r.origin[1] - y0) as usize + y, true);
                }
            }
        }
    }
    Region { mask: m, origin: [x0, y0] }
}

/// Cria uma região a partir de um retângulo marcado pelo usuário: usa o primeiro
/// plano dentro do retângulo; se não houver, usa o retângulo inteiro.
pub fn region_from_rect(fg: &Mask, x: i64, y: i64, w: usize, h: usize) -> Option<Region> {
    if w < 2 || h < 2 {
        return None;
    }
    let inside = fg.crop(x, y, w, h).fill_holes();
    let min = ((w * h) as f64 * 0.01) as usize;
    if inside.count() > min.max(10) {
        let cleaned = inside.remove_small(((w * h) as f64 * 0.001).max(4.0) as usize);
        if let Some(r) = region_from_full(&cleaned, [x, y]) {
            return Some(r);
        }
    }
    let mut full = Mask::new(w, h);
    full.data.iter_mut().for_each(|v| *v = 1);
    Some(Region { mask: full, origin: [x, y] })
}
