//! Operações sobre polígonos fechados (lista de pontos, sem repetir o primeiro no fim).

pub type Pt = [f64; 2];

pub fn signed_area(p: &[Pt]) -> f64 {
    let n = p.len();
    if n < 3 {
        return 0.0;
    }
    let mut a = 0.0;
    for i in 0..n {
        let j = (i + 1) % n;
        a += p[i][0] * p[j][1] - p[j][0] * p[i][1];
    }
    a * 0.5
}

pub fn area(p: &[Pt]) -> f64 {
    signed_area(p).abs()
}

pub fn bounds(p: &[Pt]) -> (f64, f64, f64, f64) {
    let mut minx = f64::MAX;
    let mut miny = f64::MAX;
    let mut maxx = f64::MIN;
    let mut maxy = f64::MIN;
    for q in p {
        minx = minx.min(q[0]);
        miny = miny.min(q[1]);
        maxx = maxx.max(q[0]);
        maxy = maxy.max(q[1]);
    }
    (minx, miny, maxx, maxy)
}

fn perp_dist(p: Pt, a: Pt, b: Pt) -> f64 {
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    let len2 = dx * dx + dy * dy;
    if len2 < 1e-18 {
        return ((p[0] - a[0]).powi(2) + (p[1] - a[1]).powi(2)).sqrt();
    }
    let t = (((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2).clamp(0.0, 1.0);
    let px = a[0] + t * dx;
    let py = a[1] + t * dy;
    ((p[0] - px).powi(2) + (p[1] - py).powi(2)).sqrt()
}

fn rdp(points: &[Pt], eps: f64, out: &mut Vec<Pt>) {
    // versão iterativa para evitar estouro de pilha em contornos longos
    let n = points.len();
    if n < 3 {
        out.extend_from_slice(points);
        return;
    }
    let mut keep = vec![false; n];
    keep[0] = true;
    keep[n - 1] = true;
    let mut stack = vec![(0usize, n - 1)];
    while let Some((s, e)) = stack.pop() {
        if e <= s + 1 {
            continue;
        }
        let mut dmax = 0.0;
        let mut idx = s;
        for i in s + 1..e {
            let d = perp_dist(points[i], points[s], points[e]);
            if d > dmax {
                dmax = d;
                idx = i;
            }
        }
        if dmax > eps {
            keep[idx] = true;
            stack.push((s, idx));
            stack.push((idx, e));
        }
    }
    for i in 0..n {
        if keep[i] {
            out.push(points[i]);
        }
    }
}

/// Simplificação Douglas-Peucker para polígono fechado.
pub fn simplify_closed(p: &[Pt], eps: f64) -> Vec<Pt> {
    let n = p.len();
    if n < 4 || eps <= 0.0 {
        return p.to_vec();
    }
    // divide no ponto mais distante do primeiro para não depender do início
    let mut far = 0;
    let mut dmax = -1.0;
    for i in 0..n {
        let d = (p[i][0] - p[0][0]).powi(2) + (p[i][1] - p[0][1]).powi(2);
        if d > dmax {
            dmax = d;
            far = i;
        }
    }
    let mut a: Vec<Pt> = p[0..=far].to_vec();
    let mut b: Vec<Pt> = p[far..].to_vec();
    b.push(p[0]);
    let mut ra = Vec::new();
    let mut rb = Vec::new();
    rdp(&a, eps, &mut ra);
    rdp(&b, eps, &mut rb);
    a.clear();
    a.extend_from_slice(&ra);
    a.pop(); // remove "far" duplicado
    a.extend_from_slice(&rb);
    a.pop(); // remove p[0] duplicado
    if a.len() < 3 {
        return p.to_vec();
    }
    a
}

/// Remove pontos repetidos/quase repetidos e colineares.
pub fn clean(p: &[Pt], tol: f64) -> Vec<Pt> {
    let mut out: Vec<Pt> = Vec::with_capacity(p.len());
    for q in p {
        if let Some(last) = out.last() {
            if (q[0] - last[0]).abs() <= tol && (q[1] - last[1]).abs() <= tol {
                continue;
            }
        }
        out.push(*q);
    }
    while out.len() > 1 {
        let f = out[0];
        let l = out[out.len() - 1];
        if (f[0] - l[0]).abs() <= tol && (f[1] - l[1]).abs() <= tol {
            out.pop();
        } else {
            break;
        }
    }
    // colineares exatos
    let mut changed = true;
    while changed && out.len() > 3 {
        changed = false;
        let n = out.len();
        let mut res = Vec::with_capacity(n);
        for i in 0..n {
            let a = out[(i + n - 1) % n];
            let b = out[i];
            let c = out[(i + 1) % n];
            let cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
            if cross.abs() < 1e-12 {
                changed = true;
                continue;
            }
            res.push(b);
        }
        if res.len() < 3 {
            break;
        }
        out = res;
    }
    out
}

fn seg_intersect(a: Pt, b: Pt, c: Pt, d: Pt) -> bool {
    fn orient(p: Pt, q: Pt, r: Pt) -> f64 {
        (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    }
    let o1 = orient(a, b, c);
    let o2 = orient(a, b, d);
    let o3 = orient(c, d, a);
    let o4 = orient(c, d, b);
    (o1 * o2 < 0.0) && (o3 * o4 < 0.0)
}

/// Verifica se o polígono cruza a si mesmo (O(n²), suficiente para contornos simplificados).
pub fn is_self_intersecting(p: &[Pt]) -> bool {
    let n = p.len();
    if n < 4 {
        return false;
    }
    for i in 0..n {
        let a = p[i];
        let b = p[(i + 1) % n];
        for j in i + 2..n {
            if i == 0 && j == n - 1 {
                continue;
            }
            let c = p[j];
            let d = p[(j + 1) % n];
            if seg_intersect(a, b, c, d) {
                return true;
            }
        }
    }
    false
}

pub fn point_in_polygon(pt: Pt, poly: &[Pt]) -> bool {
    let mut inside = false;
    let n = poly.len();
    let mut j = n - 1;
    for i in 0..n {
        let (xi, yi) = (poly[i][0], poly[i][1]);
        let (xj, yj) = (poly[j][0], poly[j][1]);
        if ((yi > pt[1]) != (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) {
            inside = !inside;
        }
        j = i;
    }
    inside
}

/// Fecho convexo (monotone chain) — usado como recurso de segurança.
pub fn convex_hull(points: &[Pt]) -> Vec<Pt> {
    let mut pts: Vec<Pt> = points.to_vec();
    pts.sort_by(|a, b| a[0].partial_cmp(&b[0]).unwrap().then(a[1].partial_cmp(&b[1]).unwrap()));
    pts.dedup();
    if pts.len() < 3 {
        return pts;
    }
    let cross = |o: Pt, a: Pt, b: Pt| (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    let mut lower: Vec<Pt> = Vec::new();
    for p in &pts {
        while lower.len() >= 2 && cross(lower[lower.len() - 2], lower[lower.len() - 1], *p) <= 0.0 {
            lower.pop();
        }
        lower.push(*p);
    }
    let mut upper: Vec<Pt> = Vec::new();
    for p in pts.iter().rev() {
        while upper.len() >= 2 && cross(upper[upper.len() - 2], upper[upper.len() - 1], *p) <= 0.0 {
            upper.pop();
        }
        upper.push(*p);
    }
    lower.pop();
    upper.pop();
    lower.extend(upper);
    lower
}

/// Garante polígono válido: limpo, fechado, sem auto-interseção e com orientação
/// anti-horária no sistema de coordenadas da imagem (y para baixo -> área negativa).
/// Retorna None se não houver geometria utilizável.
pub fn validate(p: &[Pt]) -> Option<Vec<Pt>> {
    let mut q = clean(p, 1e-6);
    if q.len() < 3 {
        return None;
    }
    if is_self_intersecting(&q) {
        q = convex_hull(&q);
    }
    if q.len() < 3 || area(&q) < 1e-6 {
        return None;
    }
    if signed_area(&q) > 0.0 {
        q.reverse();
    }
    Some(q)
}

/// Retângulo com cantos arredondados (raio `r`), em torno de um retângulo.
pub fn rounded_rect(x0: f64, y0: f64, x1: f64, y1: f64, r: f64) -> Vec<Pt> {
    let r = r.min((x1 - x0) / 2.0).min((y1 - y0) / 2.0).max(0.0);
    if r <= 1e-9 {
        return vec![[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    }
    let mut out = Vec::new();
    let steps = 10;
    let corners = [
        (x1 - r, y0 + r, -90.0f64),
        (x1 - r, y1 - r, 0.0),
        (x0 + r, y1 - r, 90.0),
        (x0 + r, y0 + r, 180.0),
    ];
    for (cx, cy, start) in corners {
        for s in 0..=steps {
            let a = (start + 90.0 * s as f64 / steps as f64).to_radians();
            out.push([cx + r * a.cos(), cy + r * a.sin()]);
        }
    }
    out
}

pub fn circle(cx: f64, cy: f64, r: f64, segments: usize) -> Vec<Pt> {
    (0..segments)
        .map(|i| {
            let a = std::f64::consts::TAU * i as f64 / segments as f64;
            [cx + r * a.cos(), cy + r * a.sin()]
        })
        .collect()
}

/// Círculo mínimo que contém os pontos (algoritmo de Welzl iterativo simples).
pub fn min_enclosing_circle(points: &[Pt]) -> (f64, f64, f64) {
    let mut pts = points.to_vec();
    // embaralhamento determinístico
    let n = pts.len();
    let mut seed: u64 = 0x9E3779B97F4A7C15;
    for i in (1..n).rev() {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        let j = (seed % (i as u64 + 1)) as usize;
        pts.swap(i, j);
    }
    let dist = |a: Pt, b: Pt| ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2)).sqrt();
    let circ2 = |a: Pt, b: Pt| ((a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0, dist(a, b) / 2.0);
    let circ3 = |a: Pt, b: Pt, c: Pt| {
        let d = 2.0 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
        if d.abs() < 1e-12 {
            // colineares: usa o maior par
            let (p, q) = if dist(a, b) >= dist(a, c) && dist(a, b) >= dist(b, c) {
                (a, b)
            } else if dist(a, c) >= dist(b, c) {
                (a, c)
            } else {
                (b, c)
            };
            return circ2(p, q);
        }
        let a2 = a[0] * a[0] + a[1] * a[1];
        let b2 = b[0] * b[0] + b[1] * b[1];
        let c2 = c[0] * c[0] + c[1] * c[1];
        let ux = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
        let uy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
        (ux, uy, dist([ux, uy], a))
    };
    let inside = |c: (f64, f64, f64), p: Pt| dist([c.0, c.1], p) <= c.2 + 1e-7;
    if pts.is_empty() {
        return (0.0, 0.0, 0.0);
    }
    let mut c = (pts[0][0], pts[0][1], 0.0);
    for i in 1..n {
        if inside(c, pts[i]) {
            continue;
        }
        c = (pts[i][0], pts[i][1], 0.0);
        for j in 0..i {
            if inside(c, pts[j]) {
                continue;
            }
            c = circ2(pts[i], pts[j]);
            for k in 0..j {
                if !inside(c, pts[k]) {
                    c = circ3(pts[i], pts[j], pts[k]);
                }
            }
        }
    }
    c
}

/// Transformação usada em todo o app (frontend e exportadores usam a mesma fórmula):
/// ponto_folha_mm = R(θ) · ((p − centro_origem) · k) + centro_folha
pub fn transform_point(p: Pt, src_center: Pt, k: f64, rot_deg: f64, dst_center: Pt) -> Pt {
    let a = rot_deg.to_radians();
    let (s, c) = a.sin_cos();
    let x = (p[0] - src_center[0]) * k;
    let y = (p[1] - src_center[1]) * k;
    [x * c - y * s + dst_center[0], x * s + y * c + dst_center[1]]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn simplify_keeps_square_corners() {
        let mut sq = Vec::new();
        for i in 0..10 { sq.push([i as f64, 0.0]); }
        for i in 0..10 { sq.push([10.0, i as f64]); }
        for i in 0..10 { sq.push([10.0 - i as f64, 10.0]); }
        for i in 0..10 { sq.push([0.0, 10.0 - i as f64]); }
        let s = simplify_closed(&sq, 0.1);
        assert_eq!(s.len(), 4);
        assert!((area(&s) - 100.0).abs() < 1e-9);
    }

    #[test]
    fn validate_fixes_orientation_and_duplicates() {
        let p = vec![[0.0, 0.0], [0.0, 0.0], [10.0, 0.0], [10.0, 10.0], [0.0, 10.0], [0.0, 0.0]];
        let v = validate(&p).unwrap();
        assert_eq!(v.len(), 4);
        assert!(signed_area(&v) < 0.0);
    }

    #[test]
    fn detects_self_intersection() {
        let bow = vec![[0.0, 0.0], [10.0, 10.0], [10.0, 0.0], [0.0, 10.0]];
        assert!(is_self_intersecting(&bow));
        let v = validate(&bow).unwrap();
        assert!(!is_self_intersecting(&v));
    }

    #[test]
    fn enclosing_circle_of_square() {
        let (cx, cy, r) = min_enclosing_circle(&[[0.0, 0.0], [2.0, 0.0], [2.0, 2.0], [0.0, 2.0], [1.0, 1.0]]);
        assert!((cx - 1.0).abs() < 1e-9 && (cy - 1.0).abs() < 1e-9);
        assert!((r - 2f64.sqrt()).abs() < 1e-9);
    }

    #[test]
    fn transform_rotates_about_center() {
        let p = transform_point([10.0, 0.0], [0.0, 0.0], 0.5, 90.0, [100.0, 100.0]);
        assert!((p[0] - 100.0).abs() < 1e-9 && (p[1] - 105.0).abs() < 1e-9);
    }
}
