//! Marcas de registro para "Imprimir pelo Contour Studio".
//!
//! Reproduz o desenho das marcas "Tipo 1" do Silhouette Studio (quadrado cheio no
//! canto superior esquerdo e cantoneiras em L no superior direito e inferior
//! esquerdo), com comprimento, distância da borda e espessura configuráveis.
//! As medidas precisam ser IGUAIS às do painel "Marcas de registro" do Silhouette
//! Studio; o encaixe exato só é confirmado com o teste de impressão + corte.

use crate::models::Sheet;

/// Lado do quadrado do canto superior esquerdo (mm).
pub const SQUARE_MM: f64 = 5.0;
/// Folga mínima entre adesivos e marcas (mm).
pub const CLEARANCE_MM: f64 = 3.0;

/// Retângulos cheios [x, y, largura, altura] em mm (origem no canto superior esquerdo).
pub fn mark_rects(s: &Sheet) -> Vec<[f64; 4]> {
    let (w, h) = (s.width_mm, s.height_mm);
    let i = s.reg_inset_mm.max(0.0);
    let l = s.reg_length_mm.max(1.0);
    let t = s.reg_thickness_mm.clamp(0.1, 5.0);
    let first: Vec<[f64; 4]> = if s.reg_style == "type1" {
        vec![[i, i, SQUARE_MM, SQUARE_MM]]
    } else {
        // superior esquerdo: ┌
        vec![[i, i, l, t], [i, i, t, l]]
    };
    let mut v = first;
    v.extend([
        // superior direito: ┐
        [w - i - l, i, l, t],
        [w - i - t, i, t, l],
        // inferior esquerdo: └
        [i, h - i - l, t, l],
        [i, h - i - t, l, t],
        // inferior direito: ┘ (a Cameo 5 procura os 4 cantos)
        [w - i - l, h - i - t, l, t],
        [w - i - t, h - i - l, t, l],
    ]);
    if s.reg_style == "type1" {
        v.truncate(5); // modelo antigo: sem o canto inferior direito
    }
    v
}

/// Áreas proibidas para adesivos (marca + folga), em mm.
pub fn keepout(s: &Sheet) -> Vec<[f64; 4]> {
    if !s.reg_marks {
        return vec![];
    }
    let (w, h) = (s.width_mm, s.height_mm);
    let i = s.reg_inset_mm.max(0.0);
    let l = s.reg_length_mm.max(1.0);
    let c = CLEARANCE_MM;
    vec![
        if s.reg_style == "type1" { [i - c, i - c, SQUARE_MM + 2.0 * c, SQUARE_MM + 2.0 * c] } else { [i - c, i - c, l + 2.0 * c, l + 2.0 * c] },
        [w - i - l - c, i - c, l + 2.0 * c, l + 2.0 * c],
        [i - c, h - i - l - c, l + 2.0 * c, l + 2.0 * c],
        [w - i - l - c, h - i - l - c, l + 2.0 * c, l + 2.0 * c],
    ]
    .into_iter()
    .take(if s.reg_style == "type1" { 3 } else { 4 })
    .collect()
}

/// true se o polígono (mm) invade alguma área proibida.
pub fn hits_keepout(s: &Sheet, poly: &[[f64; 2]]) -> bool {
    use crate::geometry::point_in_polygon;
    keepout(s).iter().any(|r| {
        let inside = |p: &[f64; 2]| p[0] > r[0] && p[0] < r[0] + r[2] && p[1] > r[1] && p[1] < r[1] + r[3];
        poly.iter().any(inside)
            || [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0], r[1] + r[3]], [r[0] + r[2], r[1] + r[3]]].iter().any(|c| point_in_polygon(*c, poly))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a4_marks_positions() {
        // padrão: 4 cantos em L
        let s = Sheet::default();
        let r = mark_rects(&s);
        assert_eq!(r.len(), 8);
        assert_eq!(r[0], [10.0, 10.0, 20.0, 0.5]);
        assert_eq!(r[1], [10.0, 10.0, 0.5, 20.0]);
        // L inferior direito termina a 10 mm das bordas direita e de baixo
        assert!((r[6][0] + r[6][2] - 200.0).abs() < 1e-9 && (r[6][1] + r[6][3] - 287.0).abs() < 1e-9);
        assert_eq!(keepout(&s).len(), 4);
        // modelo antigo: quadrado + 2 L
        let mut t = Sheet::default();
        t.reg_style = "type1".into();
        let r = mark_rects(&t);
        assert_eq!(r.len(), 5);
        assert_eq!(r[0], [10.0, 10.0, 5.0, 5.0]);
        assert!((r[1][0] + r[1][2] - 200.0).abs() < 1e-9);
        assert!((r[4][1] + r[4][3] - 287.0).abs() < 1e-9);
        assert_eq!(keepout(&t).len(), 3);
    }

    #[test]
    fn keepout_detects_corner_sticker() {
        let s = Sheet::default();
        let near_tr = vec![[185.0, 22.0], [195.0, 22.0], [195.0, 32.0], [185.0, 32.0]];
        let center = vec![[100.0, 140.0], [110.0, 140.0], [110.0, 150.0], [100.0, 150.0]];
        assert!(hits_keepout(&s, &near_tr));
        assert!(!hits_keepout(&s, &center));
        let mut off = s.clone();
        off.reg_marks = false;
        assert!(!hits_keepout(&off, &near_tr));
    }
}
