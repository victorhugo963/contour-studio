//! Gera imagens de exemplo (5 personagens simples) para testar o app.
//! Uso: cargo run --example gerar_exemplos -- <pasta_de_saida>

use image::{Rgba, RgbaImage};

fn disk(img: &mut RgbaImage, cx: f32, cy: f32, r: f32, c: [u8; 4]) {
    let (w, h) = img.dimensions();
    let x0 = (cx - r - 2.0).max(0.0) as u32;
    let y0 = (cy - r - 2.0).max(0.0) as u32;
    let x1 = ((cx + r + 2.0) as u32).min(w - 1);
    let y1 = ((cy + r + 2.0) as u32).min(h - 1);
    for y in y0..=y1 {
        for x in x0..=x1 {
            let d = ((x as f32 + 0.5 - cx).powi(2) + (y as f32 + 0.5 - cy).powi(2)).sqrt();
            let a = (r - d + 0.5).clamp(0.0, 1.0) * (c[3] as f32 / 255.0);
            if a <= 0.0 {
                continue;
            }
            let p = img.get_pixel_mut(x, y);
            let pa = p.0[3] as f32 / 255.0;
            let oa = a + pa * (1.0 - a);
            for i in 0..3 {
                let v = (c[i] as f32 * a + p.0[i] as f32 * pa * (1.0 - a)) / oa.max(1e-6);
                p.0[i] = v.round() as u8;
            }
            p.0[3] = (oa * 255.0).round() as u8;
        }
    }
}

fn character(img: &mut RgbaImage, cx: f32, cy: f32, s: f32, body: [u8; 4], kind: usize) {
    let outline = [40, 30, 60, 255];
    match kind {
        0 => {
            // gatinho: orelhas + corpo
            disk(img, cx - 0.55 * s, cy - 0.75 * s, 0.32 * s, outline);
            disk(img, cx + 0.55 * s, cy - 0.75 * s, 0.32 * s, outline);
            disk(img, cx - 0.55 * s, cy - 0.75 * s, 0.26 * s, body);
            disk(img, cx + 0.55 * s, cy - 0.75 * s, 0.26 * s, body);
        }
        1 => {
            // ursinho: orelhas redondas destacadas
            disk(img, cx - 0.7 * s, cy - 0.7 * s, 0.3 * s, outline);
            disk(img, cx + 0.7 * s, cy - 0.7 * s, 0.3 * s, outline);
        }
        2 => {
            // nuvem
            disk(img, cx - 0.7 * s, cy + 0.2 * s, 0.55 * s, outline);
            disk(img, cx + 0.7 * s, cy + 0.2 * s, 0.55 * s, outline);
            disk(img, cx - 0.7 * s, cy + 0.2 * s, 0.5 * s, body);
            disk(img, cx + 0.7 * s, cy + 0.2 * s, 0.5 * s, body);
        }
        3 => {
            // estrelinha solta perto (deve ficar no mesmo adesivo)
            disk(img, cx + 1.25 * s, cy - 0.9 * s, 0.16 * s, [255, 200, 40, 255]);
        }
        _ => {}
    }
    disk(img, cx, cy, s, outline);
    disk(img, cx, cy, s * 0.93, body);
    // olhos brancos (detalhes internos que NÃO podem virar corte)
    disk(img, cx - 0.35 * s, cy - 0.1 * s, 0.22 * s, [255, 255, 255, 255]);
    disk(img, cx + 0.35 * s, cy - 0.1 * s, 0.22 * s, [255, 255, 255, 255]);
    disk(img, cx - 0.32 * s, cy - 0.08 * s, 0.1 * s, outline);
    disk(img, cx + 0.38 * s, cy - 0.08 * s, 0.1 * s, outline);
    disk(img, cx - 0.55 * s, cy + 0.3 * s, 0.12 * s, [255, 150, 180, 200]);
    disk(img, cx + 0.55 * s, cy + 0.3 * s, 0.12 * s, [255, 150, 180, 200]);
}

fn main() {
    let out = std::env::args().nth(1).unwrap_or_else(|| "exemplos".into());
    std::fs::create_dir_all(&out).unwrap();
    let (w, h) = (2400u32, 1600u32);
    let mut img = RgbaImage::from_pixel(w, h, Rgba([0, 0, 0, 0]));
    let colors = [[255, 196, 120, 255], [170, 120, 80, 255], [180, 215, 255, 255], [190, 240, 170, 255], [250, 170, 220, 255]];
    let pos = [(420.0, 450.0), (1200.0, 450.0), (1950.0, 480.0), (750.0, 1150.0), (1650.0, 1150.0)];
    for (i, (x, y)) in pos.iter().enumerate() {
        character(&mut img, *x, *y, 230.0, colors[i], i);
    }
    img.save(format!("{out}/personagens_fundo_transparente.png")).unwrap();

    let mut white = RgbaImage::from_pixel(w, h, Rgba([255, 255, 255, 255]));
    for (i, (x, y)) in pos.iter().enumerate() {
        character(&mut white, *x, *y, 230.0, colors[i], i);
    }
    let rgb = image::DynamicImage::ImageRgba8(white).to_rgb8();
    rgb.save_with_format(format!("{out}/personagens_fundo_branco.jpg"), image::ImageFormat::Jpeg).unwrap();

    // adesivos com borda branca já existente
    let mut bordered = RgbaImage::from_pixel(w, h, Rgba([0, 0, 0, 0]));
    for (i, (x, y)) in pos.iter().enumerate().take(3) {
        disk(&mut bordered, *x, *y, 300.0, [255, 255, 255, 255]);
        character(&mut bordered, *x, *y, 230.0, colors[i], 4);
    }
    bordered.save(format!("{out}/adesivos_com_borda_branca.png")).unwrap();
    println!("Exemplos gerados em {out}");
}
