//! Transformada de distância euclidiana exata (Felzenszwalb & Huttenlocher, 2012).
//!
//! É a base do "offset geométrico real": a margem de N milímetros é obtida
//! selecionando todos os pixels cuja distância euclidiana até o desenho é <= N.
//! Diferente de uma dilatação por quadrado/cruz, o resultado é isotrópico
//! (cantos arredondados corretamente), igual a um offset vetorial.

const INF: f32 = 1.0e20;

/// Transformada 1D da distância ao quadrado (envelope inferior de parábolas).
fn dt_1d(f: &[f32], d: &mut [f32], v: &mut [usize], z: &mut [f32]) {
    let n = f.len();
    if n == 0 {
        return;
    }
    let mut k = 0usize;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for q in 1..n {
        loop {
            let p = v[k];
            let s = ((f[q] + (q * q) as f32) - (f[p] + (p * p) as f32)) / (2.0 * q as f32 - 2.0 * p as f32);
            if s <= z[k] {
                if k == 0 {
                    // nunca deveria ocorrer com z[0] = -INF, mas protege contra NaN
                    v[0] = q;
                    z[0] = -INF;
                    z[1] = INF;
                    break;
                }
                k -= 1;
                continue;
            }
            k += 1;
            v[k] = q;
            z[k] = s;
            z[k + 1] = INF;
            break;
        }
    }
    k = 0;
    for q in 0..n {
        while z[k + 1] < q as f32 {
            k += 1;
        }
        let p = v[k];
        let diff = q as f32 - p as f32;
        d[q] = diff * diff + f[p];
    }
}

/// Retorna, para cada pixel, a distância euclidiana AO QUADRADO até o pixel
/// mais próximo em que `is_target` é verdadeiro. Se não houver alvo, retorna INF.
pub fn edt_squared(width: usize, height: usize, is_target: impl Fn(usize) -> bool) -> Vec<f32> {
    let mut grid = vec![0f32; width * height];
    for i in 0..width * height {
        grid[i] = if is_target(i) { 0.0 } else { INF };
    }
    let maxn = width.max(height);
    let mut f = vec![0f32; maxn];
    let mut d = vec![0f32; maxn];
    let mut v = vec![0usize; maxn];
    let mut z = vec![0f32; maxn + 1];

    // colunas
    for x in 0..width {
        for y in 0..height {
            f[y] = grid[y * width + x];
        }
        dt_1d(&f[..height], &mut d[..height], &mut v[..height], &mut z[..height + 1]);
        for y in 0..height {
            grid[y * width + x] = d[y];
        }
    }
    // linhas
    for y in 0..height {
        let row = &mut grid[y * width..(y + 1) * width];
        f[..width].copy_from_slice(row);
        dt_1d(&f[..width], &mut d[..width], &mut v[..width], &mut z[..width + 1]);
        row.copy_from_slice(&d[..width]);
    }
    grid
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_point_distances_are_euclidean() {
        let w = 21;
        let h = 15;
        let d = edt_squared(w, h, |i| i == 7 * w + 10);
        for y in 0..h {
            for x in 0..w {
                let expect = ((x as f32 - 10.0).powi(2) + (y as f32 - 7.0).powi(2)) as f32;
                assert!((d[y * w + x] - expect).abs() < 1e-3, "({x},{y})");
            }
        }
    }

    #[test]
    fn two_points_nearest_wins() {
        let w = 30;
        let d = edt_squared(w, 1, |i| i == 0 || i == 29);
        assert_eq!(d[5], 25.0);
        assert_eq!(d[25], 16.0);
    }
}
