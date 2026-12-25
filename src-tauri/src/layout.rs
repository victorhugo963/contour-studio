//! Montagem automática da cartela (MaxRects, "Best Short Side Fit"), com rotação
//! opcional de 90°. Trabalha com a caixa da linha de corte já girada, de modo que
//! nenhum corte ultrapassa as margens e não há sobreposição.

use crate::geometry::{bounds, transform_point, Pt};
use crate::models::{Project, Sheet, Sticker};

#[derive(Clone, Copy, Debug)]
struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

impl Rect {
    fn contains(&self, o: &Rect) -> bool {
        o.x >= self.x - 1e-9 && o.y >= self.y - 1e-9 && o.x + o.w <= self.x + self.w + 1e-9 && o.y + o.h <= self.y + self.h + 1e-9
    }
}

struct MaxRects {
    free: Vec<Rect>,
}

impl MaxRects {
    fn new(r: Rect) -> Self {
        MaxRects { free: vec![r] }
    }

    fn find(&self, w: f64, h: f64) -> Option<(Rect, f64, f64)> {
        let mut best: Option<(Rect, f64, f64)> = None;
        for f in &self.free {
            if w <= f.w + 1e-9 && h <= f.h + 1e-9 {
                let short = (f.w - w).min(f.h - h);
                let long = (f.w - w).max(f.h - h);
                // preferência: topo-esquerda (leitura natural), depois melhor encaixe
                let score = (f.y * 1000.0 + short, long + f.x * 0.001);
                let better = match &best {
                    None => true,
                    Some((_, s1, s2)) => score.0 < *s1 - 1e-9 || ((score.0 - *s1).abs() <= 1e-9 && score.1 < *s2),
                };
                if better {
                    best = Some((Rect { x: f.x, y: f.y, w, h }, score.0, score.1));
                }
            }
        }
        best
    }

    fn place(&mut self, used: Rect) {
        let mut new_free = Vec::new();
        for f in self.free.drain(..) {
            let intersects = !(used.x >= f.x + f.w || used.x + used.w <= f.x || used.y >= f.y + f.h || used.y + used.h <= f.y);
            if !intersects {
                new_free.push(f);
                continue;
            }
            if used.x > f.x {
                new_free.push(Rect { x: f.x, y: f.y, w: used.x - f.x, h: f.h });
            }
            if used.x + used.w < f.x + f.w {
                new_free.push(Rect { x: used.x + used.w, y: f.y, w: f.x + f.w - (used.x + used.w), h: f.h });
            }
            if used.y > f.y {
                new_free.push(Rect { x: f.x, y: f.y, w: f.w, h: used.y - f.y });
            }
            if used.y + used.h < f.y + f.h {
                new_free.push(Rect { x: f.x, y: used.y + used.h, w: f.w, h: f.y + f.h - (used.y + used.h) });
            }
        }
        // remove retângulos contidos em outros
        let mut pruned: Vec<Rect> = Vec::new();
        for (i, a) in new_free.iter().enumerate() {
            if a.w <= 1e-9 || a.h <= 1e-9 {
                continue;
            }
            let contained = new_free.iter().enumerate().any(|(j, b)| i != j && b.contains(a) && !(a.contains(b) && j > i));
            if !contained {
                pruned.push(*a);
            }
        }
        self.free = pruned;
    }
}

/// Linha de corte do adesivo em mm na folha, considerando escala, rotação e posição.
pub fn sticker_contour_mm(project: &Project, s: &Sticker) -> Vec<Pt> {
    let k = project.base_mm_per_px * s.scale;
    s.contour.iter().map(|p| transform_point(*p, s.center, k, s.rotation, [s.x, s.y])).collect()
}

fn rotated_bounds(project: &Project, s: &Sticker, rot: f64) -> (f64, f64, f64, f64) {
    let k = project.base_mm_per_px * s.scale;
    let pts: Vec<Pt> = s.contour.iter().map(|p| transform_point(*p, s.center, k, rot, [0.0, 0.0])).collect();
    bounds(&pts)
}

pub struct LayoutResult {
    pub placed: usize,
    pub not_placed: Vec<String>,
}

/// Organiza automaticamente os adesivos aprovados. Altera x, y e rotação.
pub fn auto_layout(project: &mut Project) -> LayoutResult {
    let sheet: Sheet = project.sheet.clone();
    let sp = sheet.spacing_mm.max(0.0);
    let area = Rect {
        x: sheet.margin_mm - sp / 2.0,
        y: sheet.margin_mm - sp / 2.0,
        w: sheet.width_mm - 2.0 * sheet.margin_mm + sp,
        h: sheet.height_mm - 2.0 * sheet.margin_mm + sp,
    };
    let mut bins = MaxRects::new(area);
    // áreas das marcas de registro ficam livres
    for r in crate::regmarks::keepout(&sheet) {
        bins.place(Rect { x: r[0] - sp / 2.0, y: r[1] - sp / 2.0, w: r[2] + sp, h: r[3] + sp });
    }

    let mut order: Vec<usize> = (0..project.stickers.len()).filter(|&i| project.stickers[i].approved && !project.stickers[i].contour.is_empty()).collect();
    let snapshot = project.clone();
    order.sort_by(|&a, &b| {
        let ba = rotated_bounds(&snapshot, &snapshot.stickers[a], snapshot.stickers[a].rotation);
        let bb = rotated_bounds(&snapshot, &snapshot.stickers[b], snapshot.stickers[b].rotation);
        let ka = (ba.2 - ba.0).max(ba.3 - ba.1) * 1000.0 + (ba.2 - ba.0) * (ba.3 - ba.1);
        let kb = (bb.2 - bb.0).max(bb.3 - bb.1) * 1000.0 + (bb.2 - bb.0) * (bb.3 - bb.1);
        kb.partial_cmp(&ka).unwrap()
    });

    let mut placed = Vec::new();
    let mut not_placed = Vec::new();
    let (mut off_x, mut off_y) = (0.0f64, 0.0f64);
    for i in order {
        let s = &snapshot.stickers[i];
        let base_rot = s.rotation;
        let mut options = vec![base_rot];
        // só gira quando o adesivo não cabe na posição atual (desenhos deitados confundem)
        if sheet.allow_rotation {
            let b = rotated_bounds(&snapshot, s, base_rot);
            if bins.find(b.2 - b.0 + sp, b.3 - b.1 + sp).is_none() {
                options.push((base_rot + 90.0) % 360.0);
            }
        }
        let mut best: Option<(Rect, f64, (f64, f64, f64, f64), f64, f64)> = None;
        for rot in options {
            let b = rotated_bounds(&snapshot, s, rot);
            let w = b.2 - b.0 + sp;
            let h = b.3 - b.1 + sp;
            if let Some((r, s1, s2)) = bins.find(w, h) {
                let better = match &best {
                    None => true,
                    Some((_, _, _, b1, b2)) => s1 < *b1 - 1e-9 || ((s1 - *b1).abs() <= 1e-9 && s2 < *b2),
                };
                if better {
                    best = Some((r, rot, b, s1, s2));
                }
            }
        }
        match best {
            Some((r, rot, b, _, _)) => {
                bins.place(r);
                let st = &mut project.stickers[i];
                st.rotation = rot;
                st.x = r.x + sp / 2.0 - b.0;
                st.y = r.y + sp / 2.0 - b.1;
                placed.push(i);
            }
            None => {
                // fica ao lado da folha, visível e fácil de identificar
                let b = rotated_bounds(&snapshot, s, base_rot);
                let st = &mut project.stickers[i];
                st.x = sheet.width_mm + 15.0 - b.0 + off_x;
                st.y = sheet.margin_mm - b.1 + off_y;
                off_y += b.3 - b.1 + sp;
                if off_y > sheet.height_mm {
                    off_y = 0.0;
                    off_x += 80.0;
                }
                not_placed.push(st.name.clone());
            }
        }
    }

    // centraliza horizontalmente o conjunto
    if !placed.is_empty() {
        let mut minx = f64::MAX;
        let mut maxx = f64::MIN;
        for &i in &placed {
            let (x0, _, x1, _) = bounds(&sticker_contour_mm(project, &project.stickers[i]));
            minx = minx.min(x0);
            maxx = maxx.max(x1);
        }
        let left = sheet.margin_mm;
        let right = sheet.width_mm - sheet.margin_mm;
        let shift = ((right - maxx) - (minx - left)) / 2.0;
        if shift > 0.0 {
            for &i in &placed {
                project.stickers[i].x += shift;
            }
        }
    }
    LayoutResult { placed: placed.len(), not_placed }
}

/// Verifica sobreposições e limites (usado na exportação).
pub fn check_layout(project: &Project) -> Vec<String> {
    use crate::geometry::point_in_polygon;
    let mut warnings = Vec::new();
    let s = &project.sheet;
    let polys: Vec<(String, Vec<Pt>)> = project
        .stickers
        .iter()
        .filter(|st| st.approved)
        .map(|st| (st.name.clone(), sticker_contour_mm(project, st)))
        .collect();
    for (name, p) in &polys {
        let (x0, y0, x1, y1) = bounds(p);
        if x0 < s.margin_mm - 0.01 || y0 < s.margin_mm - 0.01 || x1 > s.width_mm - s.margin_mm + 0.01 || y1 > s.height_mm - s.margin_mm + 0.01 {
            warnings.push(format!("\"{name}\" está fora da área segura da folha."));
        } else if crate::regmarks::hits_keepout(s, p) {
            warnings.push(format!("\"{name}\" está em cima ou muito perto de uma marca de registro."));
        }
    }
    let seg_x = |a: Pt, b: Pt, c: Pt, d: Pt| {
        let o = |p: Pt, q: Pt, r: Pt| (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        o(a, b, c) * o(a, b, d) < 0.0 && o(c, d, a) * o(c, d, b) < 0.0
    };
    for i in 0..polys.len() {
        for j in i + 1..polys.len() {
            let (a, b) = (&polys[i].1, &polys[j].1);
            let ba = bounds(a);
            let bb = bounds(b);
            if ba.2 < bb.0 || bb.2 < ba.0 || ba.3 < bb.1 || bb.3 < ba.1 {
                continue;
            }
            let mut hit = point_in_polygon(a[0], b) || point_in_polygon(b[0], a);
            if !hit {
                'outer: for m in 0..a.len() {
                    for n in 0..b.len() {
                        if seg_x(a[m], a[(m + 1) % a.len()], b[n], b[(n + 1) % b.len()]) {
                            hit = true;
                            break 'outer;
                        }
                    }
                }
            }
            if hit {
                warnings.push(format!("\"{}\" e \"{}\" estão sobrepostos.", polys[i].0, polys[j].0));
            }
        }
    }
    warnings
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::circle;

    fn project_with(n: usize, size_mm: f64, sheet: Sheet) -> Project {
        let mut p = Project::default();
        p.base_mm_per_px = 0.1;
        p.sheet = sheet;
        for i in 0..n {
            let r = size_mm / 2.0 / 0.1;
            p.stickers.push(Sticker {
                id: format!("s{i}"),
                name: format!("Adesivo {i}"),
                contour: circle(500.0, 500.0, r, 64),
                center: [500.0, 500.0],
                ..Default::default()
            });
        }
        p
    }

    #[test]
    fn a4_layout_has_no_overlap_and_respects_margins() {
        let no_marks = Sheet { reg_marks: false, ..Default::default() };
        let mut p = project_with(12, 50.0, no_marks);
        let r = auto_layout(&mut p);
        assert_eq!(r.placed, 12, "{:?}", r.not_placed);
        assert!(check_layout(&p).is_empty(), "{:?}", check_layout(&p));
    }

    #[test]
    fn layout_keeps_registration_marks_free() {
        let mut p = project_with(30, 30.0, Sheet::default());
        let r = auto_layout(&mut p);
        assert!(r.placed > 0);
        for s in p.stickers.iter().filter(|s| !r.not_placed.contains(&s.name)) {
            assert!(!crate::regmarks::hits_keepout(&p.sheet, &sticker_contour_mm(&p, s)), "{} em cima da marca", s.name);
        }
        assert!(check_layout(&p).iter().all(|w| !w.contains("marca")), "{:?}", check_layout(&p));
    }

    #[test]
    fn a3_fits_more_than_a4() {
        let a3 = Sheet { format: "A3".into(), width_mm: 297.0, height_mm: 420.0, ..Default::default() };
        let mut p4 = project_with(26, 50.0, Sheet::default());
        let mut p3 = project_with(26, 50.0, a3);
        let r4 = auto_layout(&mut p4);
        let r3 = auto_layout(&mut p3);
        assert_eq!(r3.placed, 26);
        assert!(r3.placed > r4.placed);
        assert!(!r4.not_placed.is_empty());
        assert!(check_layout(&p3).is_empty(), "{:?}", check_layout(&p3));
    }

    #[test]
    fn rotates_long_items_to_fit() {
        // faixa de 240 x 30 mm não cabe deitada em A4 retrato com margem 20 (170 mm úteis)
        let mut p = Project::default();
        p.base_mm_per_px = 1.0;
        p.stickers.push(Sticker {
            id: "a".into(),
            name: "faixa".into(),
            contour: vec![[0.0, 0.0], [240.0, 0.0], [240.0, 30.0], [0.0, 30.0]],
            center: [120.0, 15.0],
            ..Default::default()
        });
        let r = auto_layout(&mut p);
        assert_eq!(r.placed, 1);
        assert_eq!(p.stickers[0].rotation, 90.0);
        assert!(check_layout(&p).is_empty());
    }
}
