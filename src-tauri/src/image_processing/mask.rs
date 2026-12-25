//! Máscara binária (1 = desenho, 0 = fundo) e operações morfológicas.

use super::distance::edt_squared;
use std::collections::VecDeque;

#[derive(Clone, Debug)]
pub struct Mask {
    pub width: usize,
    pub height: usize,
    pub data: Vec<u8>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BBox {
    pub x: usize,
    pub y: usize,
    pub w: usize,
    pub h: usize,
}

impl Mask {
    pub fn new(width: usize, height: usize) -> Self {
        Mask { width, height, data: vec![0; width * height] }
    }

    #[inline]
    pub fn get(&self, x: usize, y: usize) -> bool {
        self.data[y * self.width + x] != 0
    }

    #[inline]
    pub fn get_i(&self, x: i64, y: i64) -> bool {
        if x < 0 || y < 0 || x >= self.width as i64 || y >= self.height as i64 {
            return false;
        }
        self.data[y as usize * self.width + x as usize] != 0
    }

    #[inline]
    pub fn set(&mut self, x: usize, y: usize, v: bool) {
        self.data[y * self.width + x] = v as u8;
    }

    pub fn count(&self) -> usize {
        self.data.iter().filter(|&&v| v != 0).count()
    }

    pub fn bbox(&self) -> Option<BBox> {
        let (mut x0, mut y0, mut x1, mut y1) = (usize::MAX, usize::MAX, 0usize, 0usize);
        let mut any = false;
        for y in 0..self.height {
            let row = &self.data[y * self.width..(y + 1) * self.width];
            for (x, &v) in row.iter().enumerate() {
                if v != 0 {
                    any = true;
                    x0 = x0.min(x);
                    x1 = x1.max(x);
                    y0 = y0.min(y);
                    y1 = y1.max(y);
                }
            }
        }
        if !any {
            return None;
        }
        Some(BBox { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 })
    }

    /// Recorta uma região (pode ultrapassar os limites; fora vira 0).
    pub fn crop(&self, x: i64, y: i64, w: usize, h: usize) -> Mask {
        let mut out = Mask::new(w, h);
        for yy in 0..h {
            for xx in 0..w {
                if self.get_i(x + xx as i64, y + yy as i64) {
                    out.data[yy * w + xx] = 1;
                }
            }
        }
        out
    }

    /// Rotula componentes conectados (vizinhança 8). Retorna (rótulos, áreas).
    /// Rótulo 0 = fundo; componentes começam em 1.
    pub fn components(&self) -> (Vec<u32>, Vec<usize>) {
        let (w, h) = (self.width, self.height);
        let mut labels = vec![0u32; w * h];
        let mut areas = vec![0usize];
        let mut queue = VecDeque::new();
        let mut next = 1u32;
        for start in 0..w * h {
            if self.data[start] == 0 || labels[start] != 0 {
                continue;
            }
            labels[start] = next;
            queue.push_back(start);
            let mut area = 0usize;
            while let Some(i) = queue.pop_front() {
                area += 1;
                let x = (i % w) as i64;
                let y = (i / w) as i64;
                for dy in -1i64..=1 {
                    for dx in -1i64..=1 {
                        if dx == 0 && dy == 0 {
                            continue;
                        }
                        let nx = x + dx;
                        let ny = y + dy;
                        if nx < 0 || ny < 0 || nx >= w as i64 || ny >= h as i64 {
                            continue;
                        }
                        let j = ny as usize * w + nx as usize;
                        if self.data[j] != 0 && labels[j] == 0 {
                            labels[j] = next;
                            queue.push_back(j);
                        }
                    }
                }
            }
            areas.push(area);
            next += 1;
        }
        (labels, areas)
    }

    /// Mantém apenas o maior componente.
    pub fn keep_largest(&self) -> Mask {
        let (labels, areas) = self.components();
        if areas.len() <= 2 {
            return self.clone();
        }
        let best = (1..areas.len()).max_by_key(|&i| areas[i]).unwrap() as u32;
        let mut out = Mask::new(self.width, self.height);
        for i in 0..labels.len() {
            out.data[i] = (labels[i] == best) as u8;
        }
        out
    }

    /// Remove componentes com área menor que `min_area`.
    pub fn remove_small(&self, min_area: usize) -> Mask {
        let (labels, areas) = self.components();
        let mut out = Mask::new(self.width, self.height);
        for i in 0..labels.len() {
            let l = labels[i] as usize;
            out.data[i] = (l != 0 && areas[l] >= min_area) as u8;
        }
        out
    }

    /// Preenche buracos: tudo que não é alcançável a partir da borda pelo fundo
    /// (vizinhança 4) passa a ser desenho. Assim, partes brancas internas
    /// (olhos, dentes, brilhos) nunca geram linhas de corte internas.
    pub fn fill_holes(&self) -> Mask {
        let (w, h) = (self.width, self.height);
        let mut outside = vec![false; w * h];
        let mut queue = VecDeque::new();
        let push = |i: usize, outside: &mut Vec<bool>, queue: &mut VecDeque<usize>| {
            if self.data[i] == 0 && !outside[i] {
                outside[i] = true;
                queue.push_back(i);
            }
        };
        for x in 0..w {
            push(x, &mut outside, &mut queue);
            push((h - 1) * w + x, &mut outside, &mut queue);
        }
        for y in 0..h {
            push(y * w, &mut outside, &mut queue);
            push(y * w + w - 1, &mut outside, &mut queue);
        }
        while let Some(i) = queue.pop_front() {
            let x = i % w;
            let y = i / w;
            if x > 0 { push(i - 1, &mut outside, &mut queue); }
            if x + 1 < w { push(i + 1, &mut outside, &mut queue); }
            if y > 0 { push(i - w, &mut outside, &mut queue); }
            if y + 1 < h { push(i + w, &mut outside, &mut queue); }
        }
        let mut out = Mask::new(w, h);
        for i in 0..w * h {
            out.data[i] = (!outside[i]) as u8;
        }
        out
    }

    /// Distância euclidiana (não ao quadrado) de cada pixel até o desenho.
    pub fn distance_to_foreground(&self) -> Vec<f32> {
        let d = edt_squared(self.width, self.height, |i| self.data[i] != 0);
        d.into_iter().map(|v| v.sqrt()).collect()
    }

    /// Distância de cada pixel até o fundo (0 para pixels de fundo).
    pub fn distance_to_background(&self) -> Vec<f32> {
        // Considera fora da imagem como fundo: usa uma moldura de 1px.
        let (w, h) = (self.width + 2, self.height + 2);
        let d = edt_squared(w, h, |i| {
            let x = i % w;
            let y = i / w;
            if x == 0 || y == 0 || x == w - 1 || y == h - 1 {
                return true;
            }
            self.data[(y - 1) * self.width + (x - 1)] == 0
        });
        let mut out = vec![0f32; self.width * self.height];
        for y in 0..self.height {
            for x in 0..self.width {
                out[y * self.width + x] = d[(y + 1) * w + (x + 1)].sqrt();
            }
        }
        out
    }

    /// Dilatação euclidiana por `r` pixels (offset para fora).
    pub fn dilate(&self, r: f32) -> Mask {
        if r <= 0.0 {
            return self.clone();
        }
        let d = edt_squared(self.width, self.height, |i| self.data[i] != 0);
        let r2 = r * r;
        Mask { width: self.width, height: self.height, data: d.iter().map(|&v| (v <= r2) as u8).collect() }
    }

    /// Erosão euclidiana por `r` pixels (offset para dentro).
    pub fn erode(&self, r: f32) -> Mask {
        if r <= 0.0 {
            return self.clone();
        }
        let d = self.distance_to_background();
        Mask { width: self.width, height: self.height, data: d.iter().map(|&v| (v > r) as u8).collect() }
    }

    /// Fechamento morfológico: une partes próximas sem engordar o desenho.
    pub fn close(&self, r: f32) -> Mask {
        self.dilate(r).erode(r)
    }

    pub fn or(&mut self, other: &Mask) {
        for i in 0..self.data.len() {
            self.data[i] |= other.data[i];
        }
    }

    /// Desenha um círculo cheio (pincel de correção).
    pub fn paint_circle(&mut self, cx: f32, cy: f32, r: f32, value: bool) {
        let x0 = ((cx - r).floor().max(0.0)) as usize;
        let y0 = ((cy - r).floor().max(0.0)) as usize;
        let x1 = ((cx + r).ceil() as i64).min(self.width as i64 - 1);
        let y1 = ((cy + r).ceil() as i64).min(self.height as i64 - 1);
        if x1 < 0 || y1 < 0 {
            return;
        }
        let r2 = r * r;
        for y in y0..=(y1 as usize) {
            for x in x0..=(x1 as usize) {
                let dx = x as f32 + 0.5 - cx;
                let dy = y as f32 + 0.5 - cy;
                if dx * dx + dy * dy <= r2 {
                    self.set(x, y, value);
                }
            }
        }
    }

    /// Codificação PNG em tons de cinza (0/255).
    pub fn to_png_bytes(&self) -> Result<Vec<u8>, String> {
        let mut out = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut out, self.width as u32, self.height as u32);
            enc.set_color(png::ColorType::Grayscale);
            enc.set_depth(png::BitDepth::Eight);
            let mut wr = enc.write_header().map_err(|e| e.to_string())?;
            let bytes: Vec<u8> = self.data.iter().map(|&v| if v != 0 { 255 } else { 0 }).collect();
            wr.write_image_data(&bytes).map_err(|e| e.to_string())?;
        }
        Ok(out)
    }

    pub fn from_png_file(path: &std::path::Path) -> Result<Mask, String> {
        let img = image::open(path).map_err(|e| format!("Não foi possível ler a máscara: {e}"))?.to_luma8();
        let (w, h) = img.dimensions();
        Ok(Mask { width: w as usize, height: h as usize, data: img.as_raw().iter().map(|&v| (v >= 128) as u8).collect() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn disk(w: usize, h: usize, cx: f32, cy: f32, r: f32) -> Mask {
        let mut m = Mask::new(w, h);
        m.paint_circle(cx, cy, r, true);
        m
    }

    #[test]
    fn components_counts_separate_blobs() {
        let mut m = disk(100, 50, 20.0, 25.0, 10.0);
        m.or(&disk(100, 50, 70.0, 25.0, 10.0));
        let (_, areas) = m.components();
        assert_eq!(areas.len() - 1, 2);
    }

    #[test]
    fn fill_holes_fills_interior_white() {
        let mut m = disk(60, 60, 30.0, 30.0, 25.0);
        m.paint_circle(30.0, 30.0, 8.0, false); // "olho" branco interno
        assert!(!m.get(30, 30));
        let f = m.fill_holes();
        assert!(f.get(30, 30));
        assert!(!f.get(1, 1));
    }

    #[test]
    fn dilate_is_euclidean() {
        let m = disk(200, 200, 100.0, 100.0, 20.0);
        let d = m.dilate(30.0);
        // raio esperado ~50 em todas as direções, inclusive diagonal
        assert!(d.get(100, 149));
        assert!(!d.get(100, 152));
        let diag = 100.0 + 49.0 / 2f32.sqrt();
        assert!(d.get(diag as usize, diag as usize));
        let diag_out = 100.0 + 52.0 / 2f32.sqrt();
        assert!(!d.get(diag_out as usize + 1, diag_out as usize + 1));
    }

    #[test]
    fn close_joins_near_parts() {
        let mut m = disk(100, 40, 30.0, 20.0, 12.0);
        m.or(&disk(100, 40, 57.0, 20.0, 12.0)); // separados por ~3px
        assert_eq!(m.components().1.len() - 1, 2);
        let c = m.close(4.0);
        assert_eq!(c.components().1.len() - 1, 1);
    }
}
