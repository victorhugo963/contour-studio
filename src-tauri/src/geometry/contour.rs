//! Extração de contorno externo com precisão subpixel (marching squares).

use super::polygon::{area, Pt};
use std::collections::HashMap;

/// Desfoque gaussiano separável sobre um campo f32.
pub fn gaussian_blur(field: &[f32], w: usize, h: usize, sigma: f32) -> Vec<f32> {
    if sigma <= 0.05 {
        return field.to_vec();
    }
    let radius = (sigma * 3.0).ceil() as i64;
    let mut kernel: Vec<f32> = (-radius..=radius).map(|i| (-(i * i) as f32 / (2.0 * sigma * sigma)).exp()).collect();
    let sum: f32 = kernel.iter().sum();
    kernel.iter_mut().for_each(|k| *k /= sum);
    let mut tmp = vec![0f32; w * h];
    for y in 0..h {
        for x in 0..w {
            let mut acc = 0.0;
            for (ki, k) in kernel.iter().enumerate() {
                let xx = (x as i64 + ki as i64 - radius).clamp(0, w as i64 - 1) as usize;
                acc += field[y * w + xx] * k;
            }
            tmp[y * w + x] = acc;
        }
    }
    let mut out = vec![0f32; w * h];
    for y in 0..h {
        for x in 0..w {
            let mut acc = 0.0;
            for (ki, k) in kernel.iter().enumerate() {
                let yy = (y as i64 + ki as i64 - radius).clamp(0, h as i64 - 1) as usize;
                acc += tmp[yy * w + x] * k;
            }
            out[y * w + x] = acc;
        }
    }
    out
}

#[derive(Clone, Copy, Hash, PartialEq, Eq, Debug)]
enum EdgeKey {
    H(u32, u32),
    V(u32, u32),
}

/// Extrai todos os laços de iso-linha 0.5 de um campo (valores fora = 0).
/// Coordenadas retornadas: pixel (x, y) tem centro em (x + 0.5, y + 0.5).
pub fn iso_loops(field: &[f32], w: usize, h: usize, level: f32) -> Vec<Vec<Pt>> {
    // campo com moldura de 1 célula de zeros para garantir laços fechados
    let pw = w + 2;
    let ph = h + 2;
    let f = |x: usize, y: usize| -> f32 {
        if x == 0 || y == 0 || x == pw - 1 || y == ph - 1 {
            0.0
        } else {
            field[(y - 1) * w + (x - 1)]
        }
    };
    let pos = |k: EdgeKey| -> Pt {
        match k {
            EdgeKey::H(x, y) => {
                let (x, y) = (x as usize, y as usize);
                let a = f(x, y);
                let b = f(x + 1, y);
                let t = if (b - a).abs() < 1e-9 { 0.5 } else { ((level - a) / (b - a)).clamp(0.0, 1.0) };
                [x as f64 + t as f64 - 0.5, y as f64 - 0.5]
            }
            EdgeKey::V(x, y) => {
                let (x, y) = (x as usize, y as usize);
                let a = f(x, y);
                let b = f(x, y + 1);
                let t = if (b - a).abs() < 1e-9 { 0.5 } else { ((level - a) / (b - a)).clamp(0.0, 1.0) };
                [x as f64 - 0.5, y as f64 + t as f64 - 0.5]
            }
        }
    };

    let mut adj: HashMap<EdgeKey, Vec<EdgeKey>> = HashMap::new();
    let link = |a: EdgeKey, b: EdgeKey, adj: &mut HashMap<EdgeKey, Vec<EdgeKey>>| {
        adj.entry(a).or_default().push(b);
        adj.entry(b).or_default().push(a);
    };
    for y in 0..ph - 1 {
        for x in 0..pw - 1 {
            let tl = f(x, y) >= level;
            let tr = f(x + 1, y) >= level;
            let br = f(x + 1, y + 1) >= level;
            let bl = f(x, y + 1) >= level;
            let idx = (tl as u8) << 3 | (tr as u8) << 2 | (br as u8) << 1 | (bl as u8);
            if idx == 0 || idx == 15 {
                continue;
            }
            let (xu, yu) = (x as u32, y as u32);
            let top = EdgeKey::H(xu, yu);
            let bottom = EdgeKey::H(xu, yu + 1);
            let left = EdgeKey::V(xu, yu);
            let right = EdgeKey::V(xu + 1, yu);
            let center = (f(x, y) + f(x + 1, y) + f(x + 1, y + 1) + f(x, y + 1)) / 4.0 >= level;
            match idx {
                1 | 14 => link(left, bottom, &mut adj),
                2 | 13 => link(bottom, right, &mut adj),
                3 | 12 => link(left, right, &mut adj),
                4 | 11 => link(top, right, &mut adj),
                6 | 9 => link(top, bottom, &mut adj),
                7 | 8 => link(left, top, &mut adj),
                5 => {
                    if center {
                        link(left, top, &mut adj);
                        link(bottom, right, &mut adj);
                    } else {
                        link(top, right, &mut adj);
                        link(left, bottom, &mut adj);
                    }
                }
                10 => {
                    if center {
                        link(top, right, &mut adj);
                        link(left, bottom, &mut adj);
                    } else {
                        link(left, top, &mut adj);
                        link(bottom, right, &mut adj);
                    }
                }
                _ => {}
            }
        }
    }

    let mut visited: HashMap<EdgeKey, bool> = HashMap::with_capacity(adj.len());
    let mut loops = Vec::new();
    let keys: Vec<EdgeKey> = adj.keys().copied().collect();
    for start in keys {
        if visited.contains_key(&start) {
            continue;
        }
        let mut lp = Vec::new();
        let mut prev: Option<EdgeKey> = None;
        let mut cur = start;
        loop {
            visited.insert(cur, true);
            lp.push(pos(cur));
            let nbrs = &adj[&cur];
            let next = nbrs.iter().copied().find(|n| Some(*n) != prev && !visited.contains_key(n));
            match next {
                Some(n) => {
                    prev = Some(cur);
                    cur = n;
                }
                None => break,
            }
        }
        if lp.len() >= 3 {
            loops.push(lp);
        }
    }
    loops
}

/// Retorna o laço de maior área (contorno externo).
pub fn outer_contour(field: &[f32], w: usize, h: usize) -> Option<Vec<Pt>> {
    iso_loops(field, w, h, 0.5)
        .into_iter()
        .max_by(|a, b| area(a).partial_cmp(&area(b)).unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn square_contour_area() {
        let (w, h) = (20, 20);
        let mut f = vec![0f32; w * h];
        for y in 5..15 {
            for x in 5..15 {
                f[y * w + x] = 1.0;
            }
        }
        let c = outer_contour(&f, w, h).unwrap();
        // 10x10 pixels -> contorno a meio caminho entre centros: ~10x10 com cantos chanfrados
        let a = area(&c);
        assert!(a > 95.0 && a < 101.0, "area {a}");
    }

    #[test]
    fn circle_contour_is_round() {
        let (w, h) = (100, 100);
        let mut f = vec![0f32; w * h];
        for y in 0..h {
            for x in 0..w {
                let d = ((x as f32 + 0.5 - 50.0).powi(2) + (y as f32 + 0.5 - 50.0).powi(2)).sqrt();
                f[y * w + x] = (30.0 - d + 0.5).clamp(0.0, 1.0);
            }
        }
        let c = outer_contour(&f, w, h).unwrap();
        for p in &c {
            let d = ((p[0] - 50.0).powi(2) + (p[1] - 50.0).powi(2)).sqrt();
            assert!((d - 30.0).abs() < 0.8, "raio {d}");
        }
    }
}
