//! Testes de integração ponta a ponta: imagens sintéticas geradas em código passam
//! pelo pipeline real (importar → analisar → editar → montar → exportar) e os
//! arquivos gerados (PNG, DXF, JSON) são lidos de volta e conferidos.

use contour_studio_lib::database::Db;
use contour_studio_lib::exporters::{self, dxf::parse_polylines, ExportOptions};
use contour_studio_lib::geometry::{area, bounds, is_self_intersecting, Pt};
use contour_studio_lib::layout::{auto_layout, check_layout, sticker_contour_mm};
use contour_studio_lib::models::{BackgroundMode, Material, Project};
use contour_studio_lib::pipeline::{self, Defaults, Stroke};
use image::{Rgba, RgbaImage};
use std::path::{Path, PathBuf};

// ------------------------------------------------------------------ utilidades

struct Env {
    _tmp: tempfile::TempDir,
    root: PathBuf,
    out: PathBuf,
    input: PathBuf,
}

fn env() -> Env {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("projetos");
    let out = tmp.path().join("saida");
    let input = tmp.path().join("entrada");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::create_dir_all(&input).unwrap();
    Env { _tmp: tmp, root, out, input }
}

const CLEAR: Rgba<u8> = Rgba([0, 0, 0, 0]);
const WHITE: Rgba<u8> = Rgba([255, 255, 255, 255]);

/// Pinta os pixels cujo centro satisfaz `inside`.
fn paint(img: &mut RgbaImage, color: Rgba<u8>, inside: impl Fn(f64, f64) -> bool) {
    for y in 0..img.height() {
        for x in 0..img.width() {
            if inside(x as f64 + 0.5, y as f64 + 0.5) {
                img.put_pixel(x, y, color);
            }
        }
    }
}

fn disk(cx: f64, cy: f64, r: f64) -> impl Fn(f64, f64) -> bool {
    move |x, y| (x - cx).powi(2) + (y - cy).powi(2) <= r * r
}

fn rect(x0: f64, y0: f64, x1: f64, y1: f64) -> impl Fn(f64, f64) -> bool {
    move |x, y| x >= x0 && x <= x1 && y >= y0 && y <= y1
}

fn save_png(img: &RgbaImage, path: &Path) {
    img.save_with_format(path, image::ImageFormat::Png).unwrap();
}

fn save_jpg(img: &RgbaImage, path: &Path) {
    let rgb = image::DynamicImage::ImageRgba8(img.clone()).to_rgb8();
    let f = std::fs::File::create(path).unwrap();
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(f, 92);
    enc.encode_image(&rgb).unwrap();
}

fn save_webp_lossless(img: &RgbaImage, path: &Path) {
    let f = std::fs::File::create(path).unwrap();
    let enc = image::codecs::webp::WebPEncoder::new_lossless(f);
    enc.encode(img.as_raw(), img.width(), img.height(), image::ExtendedColorType::Rgba8).unwrap();
}

/// Importa, carrega e analisa: devolve o projeto pronto, as imagens e os avisos.
fn run(env: &Env, img_path: &Path, defaults: &Defaults) -> (Project, pipeline::Loaded, Vec<String>) {
    let mut p = pipeline::import_image(&env.root, img_path, defaults).expect("importar");
    let loaded = pipeline::load_images(&env.root, &p).expect("carregar");
    let notes = pipeline::analyze_project(&env.root, &mut p, &loaded, defaults).expect("analisar");
    (p, loaded, notes)
}

fn five_colors() -> [Rgba<u8>; 5] {
    [Rgba([200, 30, 40, 255]), Rgba([30, 120, 200, 255]), Rgba([30, 150, 60, 255]), Rgba([120, 40, 160, 255]), Rgba([220, 120, 20, 255])]
}

fn dxf_text(folder: &str, name: &str) -> String {
    std::fs::read_to_string(Path::new(folder).join(name)).unwrap()
}

fn read_png_info(path: &Path) -> (u32, u32, Option<png::PixelDimensions>) {
    let dec = png::Decoder::new(std::fs::File::open(path).unwrap());
    let reader = dec.read_info().unwrap();
    let info = reader.info();
    (info.width, info.height, info.pixel_dims)
}

fn export(env: &Env, p: &Project, scale: f64) -> contour_studio_lib::models::ExportResult {
    exporters::export_project(p, &pipeline::project_dir(&env.root, &p.id), &ExportOptions { out_root: &env.out, material_name: Some("Vinil adesivo".into()), dxf_scale: scale }).expect("exportar")
}

// ------------------------------------------------------------------ detecção

#[test]
fn transparent_png_with_five_characters_gives_five_stickers() {
    let e = env();
    let mut img = RgbaImage::from_pixel(1200, 400, CLEAR);
    for (i, c) in five_colors().iter().enumerate() {
        paint(&mut img, *c, disk(120.0 + 240.0 * i as f64, 200.0, 80.0));
    }
    let path = e.input.join("cinco.png");
    save_png(&img, &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    assert_eq!(p.source.mode, BackgroundMode::Transparent);
    assert_eq!(p.stickers.len(), 5);
    for s in &p.stickers {
        assert!(!s.has_white_border, "{} não deveria ter borda branca", s.name);
        assert!(s.contour.len() >= 8);
        assert!(!is_self_intersecting(&s.contour));
    }
    assert!(check_layout(&p).is_empty(), "{:?}", check_layout(&p));
}

#[test]
fn white_background_jpg_with_white_eyes_has_no_internal_cut_lines() {
    let e = env();
    let mut img = RgbaImage::from_pixel(1000, 400, WHITE);
    let r = 90.0;
    let centers = [150.0, 500.0, 850.0];
    for (i, &cx) in centers.iter().enumerate() {
        paint(&mut img, five_colors()[i], disk(cx, 200.0, r));
        // olhos brancos com pupila: detalhes brancos internos que NÃO podem virar corte
        paint(&mut img, WHITE, disk(cx - 30.0, 180.0, 16.0));
        paint(&mut img, WHITE, disk(cx + 30.0, 180.0, 16.0));
        paint(&mut img, Rgba([10, 10, 10, 255]), disk(cx - 30.0, 182.0, 6.0));
        paint(&mut img, Rgba([10, 10, 10, 255]), disk(cx + 30.0, 182.0, 6.0));
        // boca branca
        paint(&mut img, WHITE, rect(cx - 25.0, 235.0, cx + 25.0, 245.0));
    }
    let path = e.input.join("olhos.jpg");
    save_jpg(&img, &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    assert_eq!(p.source.mode, BackgroundMode::Solid);
    assert_eq!(p.stickers.len(), 3);
    for s in &p.stickers {
        assert!(!s.use_existing_border, "{}: olhos brancos foram tomados por borda", s.name);
        // um único polígono fechado com área ≈ disco preenchido + margem de 3 mm
        let poly = sticker_contour_mm(&p, s);
        let k = p.base_mm_per_px * s.scale;
        let expect = std::f64::consts::PI * (r * k + s.offset_mm).powi(2);
        let got = area(&poly);
        assert!((got - expect).abs() / expect < 0.03, "{}: área {got:.1} mm², esperado {expect:.1} mm²", s.name);
        assert!(!is_self_intersecting(&poly));
    }
    // o DXF tem exatamente uma polilinha por adesivo (sem linhas nos olhos/boca)
    let res = export(&e, &p, 1.0);
    let polys = parse_polylines(&dxf_text(&res.folder, "linhas_corte.dxf"));
    assert_eq!(polys.len(), 3);
}

#[test]
fn webp_input_is_supported() {
    let e = env();
    let mut img = RgbaImage::from_pixel(900, 300, CLEAR);
    for i in 0..3 {
        paint(&mut img, five_colors()[i], disk(150.0 + 300.0 * i as f64, 150.0, 90.0));
    }
    let path = e.input.join("personagens.webp");
    save_webp_lossless(&img, &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    assert_eq!(p.source.file, "original.webp");
    assert_eq!((p.source.width, p.source.height), (900, 300));
    assert_eq!(p.stickers.len(), 3);
}

#[test]
fn unsupported_format_is_rejected() {
    let e = env();
    let path = e.input.join("arquivo.bmp");
    std::fs::write(&path, b"BM").unwrap();
    assert!(pipeline::import_image(&e.root, &path, &Defaults::default()).is_err());
}

#[test]
fn five_character_sheet_on_white_exports_end_to_end() {
    let e = env();
    let mut img = RgbaImage::from_pixel(1400, 900, WHITE);
    let c = five_colors();
    // 1: boneco com cabeça e corpo separados por 4 px (deve continuar 1 adesivo)
    paint(&mut img, c[0], disk(200.0, 160.0, 70.0));
    paint(&mut img, c[0], rect(140.0, 234.0, 260.0, 380.0));
    // 2: estrela-ish (losango)
    paint(&mut img, c[1], |x, y| (x - 600.0).abs() + (y - 250.0).abs() <= 140.0);
    // 3: elipse
    paint(&mut img, c[2], |x, y| ((x - 1050.0) / 180.0).powi(2) + ((y - 250.0) / 110.0).powi(2) <= 1.0);
    // 4: triângulo
    paint(&mut img, c[3], |x, y| y <= 820.0 && y >= 560.0 && (x - 350.0).abs() <= (y - 560.0) * 0.6);
    // 5: retângulo com furo branco (furo não vira corte)
    paint(&mut img, c[4], rect(800.0, 560.0, 1200.0, 820.0));
    paint(&mut img, WHITE, rect(950.0, 640.0, 1050.0, 740.0));
    let path = e.input.join("cartela.png");
    save_png(&img, &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    assert_eq!(p.stickers.len(), 5, "detecção: {:?}", p.stickers.iter().map(|s| &s.mask_size).collect::<Vec<_>>());
    assert!(check_layout(&p).is_empty(), "{:?}", check_layout(&p));
    let res = export(&e, &p, 1.0);
    assert_eq!(res.sticker_count, 5);
    for f in &res.files {
        assert!(Path::new(f).exists(), "faltou {f}");
    }
    let polys = parse_polylines(&dxf_text(&res.folder, "linhas_corte.dxf"));
    assert_eq!(polys.len(), 5);
    // JSON exportado é válido e contém as linhas em mm
    let json: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(Path::new(&res.folder).join("projeto.json")).unwrap()).unwrap();
    assert_eq!(json["units"], "mm");
    assert_eq!(json["cutLinesMm"].as_array().unwrap().len(), 5);
    // PDF começa com o cabeçalho correto
    let pdf = std::fs::read(Path::new(&res.folder).join("previa.pdf")).unwrap();
    assert!(pdf.starts_with(b"%PDF-"));
}

#[test]
fn existing_white_border_is_detected_and_followed() {
    let e = env();
    let mut img = RgbaImage::from_pixel(800, 400, CLEAR);
    // adesivo com borda branca de 14 px já desenhada
    paint(&mut img, WHITE, disk(200.0, 200.0, 104.0));
    paint(&mut img, Rgba([200, 30, 40, 255]), disk(200.0, 200.0, 90.0));
    // adesivo sem borda
    paint(&mut img, Rgba([30, 120, 200, 255]), disk(600.0, 200.0, 104.0));
    let path = e.input.join("borda.png");
    save_png(&img, &path);
    let (p, _, notes) = run(&e, &path, &Defaults::default());
    assert_eq!(p.stickers.len(), 2);
    let with = p.stickers.iter().find(|s| s.center[0] < 400.0).unwrap();
    let without = p.stickers.iter().find(|s| s.center[0] > 400.0).unwrap();
    assert!(with.has_white_border && with.use_existing_border);
    assert!(!without.has_white_border && !without.use_existing_border);
    assert!(notes.iter().any(|n| n.contains("borda branca")));
    // com borda existente o corte segue a própria borda (margem 0)
    let k = p.base_mm_per_px * with.scale;
    let (x0, _, x1, _) = bounds(&sticker_contour_mm(&p, with));
    let expect = 208.0 * k;
    assert!(((x1 - x0) - expect).abs() < 0.3, "largura {:.2} mm, esperado {:.2} mm", x1 - x0, expect);
}

#[test]
fn touching_characters_can_be_split_and_merged() {
    let e = env();
    let mut img = RgbaImage::from_pixel(700, 300, CLEAR);
    let col = Rgba([30, 120, 200, 255]);
    paint(&mut img, col, disk(150.0, 150.0, 100.0));
    paint(&mut img, col, disk(550.0, 150.0, 100.0));
    paint(&mut img, col, rect(240.0, 148.0, 460.0, 152.0)); // ponte fina de ~4 px
    let path = e.input.join("grudados.png");
    save_png(&img, &path);
    let (mut p, loaded, _) = run(&e, &path, &Defaults::default());
    assert_eq!(p.stickers.len(), 1, "ponte deveria uni-los na detecção");
    let parts = pipeline::split_sticker(&e.root, &p, &loaded, &p.stickers[0]).expect("separar");
    assert_eq!(parts.len(), 2);
    // cada parte fica com um disco inteiro (+ no máximo metade da ponte fina)
    let left = parts.iter().find(|s| s.center[0] < 350.0).expect("parte esquerda");
    let right = parts.iter().find(|s| s.center[0] > 350.0).expect("parte direita");
    assert!(left.mask_origin[0] <= 51 && left.mask_origin[0] + left.mask_size[0] as i64 <= 352, "{:?} {:?}", left.mask_origin, left.mask_size);
    assert!(right.mask_origin[0] >= 348 && right.mask_origin[0] + right.mask_size[0] as i64 >= 649, "{:?} {:?}", right.mask_origin, right.mask_size);
    for s in &parts {
        assert!(s.mask_size[1] <= 202, "parte alta demais: {:?}", s.mask_size);
        assert!(pipeline::project_dir(&e.root, &p.id).join(&s.mask_file).exists());
    }
    let merged = pipeline::merge_stickers(&e.root, &p, &loaded, &parts[0], &parts[1]).expect("juntar");
    assert!(merged.mask_size[0] > 400);
    p.stickers = parts;
    let r = auto_layout(&mut p);
    assert!(r.not_placed.is_empty());
    assert!(check_layout(&p).is_empty());
}

// ------------------------------------------------------------------ precisão em mm

#[test]
fn circle_contour_with_3mm_offset_is_accurate_on_sheet() {
    let e = env();
    let mut img = RgbaImage::from_pixel(500, 500, CLEAR);
    paint(&mut img, Rgba([200, 30, 40, 255]), disk(250.0, 250.0, 200.0));
    let path = e.input.join("circulo.png");
    save_png(&img, &path);
    let defaults = Defaults { sticker_size_mm: 60.0, ..Default::default() };
    let (p, _, _) = run(&e, &path, &defaults);
    assert_eq!(p.stickers.len(), 1);
    let s = &p.stickers[0];
    assert_eq!(s.offset_mm, 3.0);
    let k = p.base_mm_per_px * s.scale;
    assert!((k - 60.0 / 400.0).abs() < 1e-9, "mm/px {k}");
    let poly = sticker_contour_mm(&p, s);
    let (x0, y0, x1, y1) = bounds(&poly);
    let expect_d = 60.0 + 6.0;
    assert!(((x1 - x0) - expect_d).abs() <= 0.2, "largura {:.3} mm", x1 - x0);
    assert!(((y1 - y0) - expect_d).abs() <= 0.2, "altura {:.3} mm", y1 - y0);
    let (cx, cy) = ((x0 + x1) / 2.0, (y0 + y1) / 2.0);
    for q in &poly {
        let d = ((q[0] - cx).powi(2) + (q[1] - cy).powi(2)).sqrt();
        assert!((d - 33.0).abs() <= 0.2, "raio {d:.3} mm");
    }
}

#[test]
fn offset_presets_change_contour_size() {
    let e = env();
    let mut img = RgbaImage::from_pixel(500, 500, CLEAR);
    paint(&mut img, Rgba([30, 150, 60, 255]), disk(250.0, 250.0, 200.0));
    let path = e.input.join("preset.png");
    save_png(&img, &path);
    for (preset, mm) in [("fina", 1.5), ("media", 3.0), ("grossa", 5.0)] {
        let defaults = Defaults { border_preset: preset.into(), ..Default::default() };
        let (p, _, _) = run(&e, &path, &defaults);
        let (x0, _, x1, _) = bounds(&sticker_contour_mm(&p, &p.stickers[0]));
        assert!(((x1 - x0) - (60.0 + 2.0 * mm)).abs() <= 0.2, "{preset}: {:.3}", x1 - x0);
    }
}

// ------------------------------------------------------------------ folhas A4 / A3

fn grid_image(n: usize) -> RgbaImage {
    let mut img = RgbaImage::from_pixel(1200, 900, CLEAR);
    let cols = 5;
    for i in 0..n {
        let cx = 120.0 + 240.0 * (i % cols) as f64;
        let cy = 110.0 + 220.0 * (i / cols) as f64;
        paint(&mut img, five_colors()[i % 5], disk(cx, cy, 70.0 + (i % 3) as f64 * 15.0));
    }
    img
}

#[test]
fn a4_and_a3_layouts_have_no_overlap() {
    let e = env();
    let path = e.input.join("grade.png");
    save_png(&grid_image(12), &path);
    for (fmt, w, h) in [("A4", 210.0, 297.0), ("A3", 297.0, 420.0)] {
        let defaults = Defaults { sheet_format: fmt.into(), sticker_size_mm: 50.0, ..Default::default() };
        let (mut p, _, _) = run(&e, &path, &defaults);
        assert_eq!(p.stickers.len(), 12, "{fmt}");
        assert_eq!((p.sheet.width_mm, p.sheet.height_mm), (w, h));
        assert!(check_layout(&p).is_empty(), "{fmt}: {:?}", check_layout(&p));
        // reorganizar de novo continua sem sobreposição e dentro das margens
        let r = auto_layout(&mut p);
        assert!(r.not_placed.is_empty(), "{fmt}: {:?}", r.not_placed);
        assert!(check_layout(&p).is_empty(), "{fmt}: {:?}", check_layout(&p));
    }
}

#[test]
fn check_layout_detects_overlap() {
    let e = env();
    let path = e.input.join("grade2.png");
    save_png(&grid_image(2), &path);
    let (mut p, _, _) = run(&e, &path, &Defaults::default());
    assert_eq!(p.stickers.len(), 2);
    p.stickers[1].x = p.stickers[0].x + 5.0;
    p.stickers[1].y = p.stickers[0].y;
    assert!(check_layout(&p).iter().any(|w| w.contains("sobrepostos")));
}

// ------------------------------------------------------------------ exportação

#[test]
fn exported_png_has_300_dpi_and_a4_size() {
    let e = env();
    let path = e.input.join("png.png");
    save_png(&grid_image(3), &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    let res = export(&e, &p, 1.0);
    let (w, h, dims) = read_png_info(&Path::new(&res.folder).join("arte_impressao.png"));
    assert_eq!((w, h), (2480, 3508));
    let d = dims.expect("pHYs ausente");
    assert_eq!((d.xppu, d.yppu), (11811, 11811));
    assert_eq!(d.unit, png::Unit::Meter);
}

#[test]
fn exported_png_a3_size() {
    let e = env();
    let path = e.input.join("png3.png");
    save_png(&grid_image(2), &path);
    let (p, _, _) = run(&e, &path, &Defaults { sheet_format: "A3".into(), ..Default::default() });
    let res = export(&e, &p, 1.0);
    let (w, h, dims) = read_png_info(&Path::new(&res.folder).join("arte_impressao.png"));
    assert_eq!((w, h), (3508, 4961));
    assert_eq!(dims.unwrap().xppu, 11811);
}

#[test]
fn printed_art_is_placed_where_the_cut_line_is() {
    // o centro de cada adesivo na arte impressa deve ter a cor do desenho
    let e = env();
    let path = e.input.join("pos.png");
    save_png(&grid_image(4), &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    let res = export(&e, &p, 1.0);
    let art = image::open(Path::new(&res.folder).join("arte_impressao.png")).unwrap().to_rgba8();
    let k = 300.0 / 25.4;
    for s in &p.stickers {
        let (x0, y0, x1, y1) = bounds(&sticker_contour_mm(&p, s));
        let (cx, cy) = ((x0 + x1) / 2.0 * k, (y0 + y1) / 2.0 * k);
        let px = art.get_pixel(cx as u32, cy as u32).0;
        assert!(px[0].min(px[1]).min(px[2]) < 230, "{}: centro está branco {:?}", s.name, px);
        // logo fora da linha de corte é papel branco
        let out = art.get_pixel(((x1 + 1.0) * k) as u32, cy as u32).0;
        assert_eq!(&out[..3], &[255, 255, 255], "{}", s.name);
    }
}

fn dxf_header_value(dxf: &str, var: &str) -> Option<String> {
    let lines: Vec<&str> = dxf.lines().map(|l| l.trim()).collect();
    let i = lines.iter().position(|l| *l == var)?;
    lines.get(i + 2).map(|s| s.to_string())
}

#[test]
fn dxf_is_mm_closed_on_cut_layer_and_matches_contours() {
    let e = env();
    let path = e.input.join("dxf.png");
    save_png(&grid_image(5), &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    let res = export(&e, &p, 1.0);
    let text = dxf_text(&res.folder, "linhas_corte.dxf");
    assert_eq!(dxf_header_value(&text, "$INSUNITS").as_deref(), Some("4"));
    assert_eq!(dxf_header_value(&text, "$ACADVER").as_deref(), Some("AC1009"));
    assert!(text.trim_end().ends_with("EOF"));
    assert!(!text.contains("TEXT") && !text.contains("IMAGE"));
    let polys = parse_polylines(&text);
    assert_eq!(polys.len(), p.stickers.len());
    let h = p.sheet.height_mm;
    let expected: Vec<Vec<Pt>> = p.stickers.iter().map(|s| sticker_contour_mm(&p, s)).collect();
    for (layer, closed, pts) in &polys {
        assert_eq!(layer, "CUT");
        assert!(*closed, "polilinha aberta");
        assert!(pts.len() >= 3);
        // cada vértice corresponde a um ponto do contorno (x, H − y), escala 1:1
        let (bx0, by0, bx1, by1) = bounds(pts);
        let m = expected
            .iter()
            .find(|c| {
                let (x0, y0, x1, y1) = bounds(c);
                (x0 - bx0).abs() < 0.01 && (x1 - bx1).abs() < 0.01 && ((h - y1) - by0).abs() < 0.01 && ((h - y0) - by1).abs() < 0.01
            })
            .expect("polilinha sem adesivo correspondente");
        for q in pts {
            let ok = m.iter().any(|c| (c[0] - q[0]).abs() < 0.002 && ((h - c[1]) - q[1]).abs() < 0.002);
            assert!(ok, "vértice {:?} não está no contorno", q);
        }
    }
    // cut_bounds informado na tela final bate com o DXF
    let all: Vec<Pt> = polys.iter().flat_map(|p| p.2.clone()).collect();
    let (x0, y0, x1, y1) = bounds(&all);
    assert!((res.cut_bounds[0] - x0).abs() < 0.01);
    assert!((res.cut_bounds[2] - (x1 - x0)).abs() < 0.01);
    assert!((res.cut_bounds[1] - (h - y1)).abs() < 0.01);
    assert!((res.cut_bounds[3] - (y1 - y0)).abs() < 0.01);
}

#[test]
fn dxf_scale_factor_is_applied() {
    let e = env();
    let path = e.input.join("escala.png");
    save_png(&grid_image(1), &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    let a = parse_polylines(&dxf_text(&export(&e, &p, 1.0).folder, "linhas_corte.dxf"));
    let b = parse_polylines(&dxf_text(&export(&e, &p, 0.5).folder, "linhas_corte.dxf"));
    let (ax0, _, ax1, _) = bounds(&a[0].2);
    let (bx0, _, bx1, _) = bounds(&b[0].2);
    assert!(((bx1 - bx0) - (ax1 - ax0) * 0.5).abs() < 0.01);
}

#[test]
fn identical_stickers_in_same_place_produce_one_polyline() {
    let e = env();
    let path = e.input.join("dup.png");
    save_png(&grid_image(2), &path);
    let (mut p, _, _) = run(&e, &path, &Defaults::default());
    let mut copy = pipeline::duplicate_sticker(&e.root, &p, &p.stickers[0]).expect("duplicar");
    assert!((copy.x - p.stickers[0].x - 8.0).abs() < 1e-9);
    let dir = pipeline::project_dir(&e.root, &p.id);
    assert!(dir.join(&copy.mask_file).exists() && dir.join(&copy.cutout_file).exists());
    copy.x = p.stickers[0].x;
    copy.y = p.stickers[0].y;
    p.stickers.push(copy);
    let res = export(&e, &p, 1.0);
    let polys = parse_polylines(&dxf_text(&res.folder, "linhas_corte.dxf"));
    assert_eq!(polys.len(), 2, "3 adesivos, 2 iguais no mesmo lugar -> 2 polilinhas");
    assert!(res.warnings.iter().any(|w| w.contains("duplicada")), "{:?}", res.warnings);
}

#[test]
fn calibration_square_is_exactly_50mm() {
    let e = env();
    let folder = exporters::export_calibration(&e.out, 1.0).expect("calibração");
    let text = dxf_text(&folder, "calibracao.dxf");
    assert_eq!(dxf_header_value(&text, "$INSUNITS").as_deref(), Some("4"));
    let polys = parse_polylines(&text);
    assert_eq!(polys.len(), 2);
    let sq = polys.iter().find(|p| p.2.len() == 4).expect("quadrado");
    let tri = polys.iter().find(|p| p.2.len() == 3).expect("triângulo");
    assert!(sq.1 && tri.1 && sq.0 == "CUT");
    let (x0, y0, x1, y1) = bounds(&sq.2);
    assert!(((x1 - x0) - 50.0).abs() < 1e-9 && ((y1 - y0) - 50.0).abs() < 1e-9, "{} x {}", x1 - x0, y1 - y0);
    assert!((x0 - 40.0).abs() < 1e-9 && (y1 - (297.0 - 60.0)).abs() < 1e-9);
    // triângulo no canto superior esquerdo (Y do DXF para cima)
    let (tx0, _, _, ty1) = bounds(&tri.2);
    assert!(tx0 < x0 + 10.0 && ty1 > y1 - 10.0);
    let (w, h, dims) = read_png_info(&Path::new(&folder).join("calibracao.png"));
    assert_eq!((w, h), (2480, 3508));
    assert_eq!(dims.unwrap().xppu, 11811);
    assert!(Path::new(&folder).join("LEIA-ME.txt").exists());

    // com fator de correção 50/49 o quadrado vai a 51,0204 mm
    let folder2 = exporters::export_calibration(&e.out, 50.0 / 49.0).unwrap();
    assert_ne!(folder, folder2);
    let p2 = parse_polylines(&dxf_text(&folder2, "calibracao.dxf"));
    let sq2 = p2.iter().find(|p| p.2.len() == 4).unwrap();
    let (a, _, b, _) = bounds(&sq2.2);
    assert!(((b - a) - 50.0 * 50.0 / 49.0).abs() < 0.001);
}

// ------------------------------------------------------------------ edição

#[test]
fn edit_mask_add_and_erase() {
    let e = env();
    let mut img = RgbaImage::from_pixel(400, 400, CLEAR);
    paint(&mut img, Rgba([200, 30, 40, 255]), disk(200.0, 200.0, 100.0));
    let path = e.input.join("editar.png");
    save_png(&img, &path);
    let (p, loaded, _) = run(&e, &path, &Defaults::default());
    let s = p.stickers[0].clone();
    let before = area(&s.contour);
    let added = pipeline::edit_mask(&e.root, &p, &loaded, &s, &[Stroke { x: 300.0, y: 200.0, r: 30.0, add: true }]).expect("adicionar");
    assert_eq!(added.rev, s.rev + 1);
    assert!(added.mask_size[0] > s.mask_size[0]);
    assert!(area(&added.contour) > before);
    let erased = pipeline::edit_mask(&e.root, &p, &loaded, &s, &[Stroke { x: 200.0, y: 200.0, r: 60.0, add: false }]).expect("apagar");
    // apagar o miolo não cria linha interna: o contorno externo continua igual
    assert!((area(&erased.contour) - before).abs() / before < 0.01);
    assert!(pipeline::edit_mask(&e.root, &p, &loaded, &s, &[Stroke { x: 200.0, y: 200.0, r: 300.0, add: false }]).is_err());
}

#[test]
fn add_sticker_from_rect() {
    let e = env();
    let path = e.input.join("ret.png");
    save_png(&grid_image(3), &path);
    let (p, loaded, _) = run(&e, &path, &Defaults::default());
    let s = pipeline::add_from_rect(&e.root, &p, &loaded, [30.0, 20.0, 190.0, 190.0]).expect("adicionar desenho");
    assert!(!s.contour.is_empty());
    assert!(s.mask_size[0] <= 172 && s.mask_size[0] >= 130, "{:?}", s.mask_size);
    assert_eq!((s.x, s.y), (p.sheet.width_mm / 2.0, p.sheet.height_mm / 2.0));
    // área vazia: vira um adesivo retangular do tamanho marcado (comportamento documentado)
    let empty = pipeline::add_from_rect(&e.root, &p, &loaded, [600.0, 780.0, 100.0, 80.0]).expect("área vazia");
    assert_eq!(empty.mask_size, [100, 80]);
    // área pequena demais é recusada
    assert!(pipeline::add_from_rect(&e.root, &p, &loaded, [600.0, 800.0, 1.0, 1.0]).is_err());
}

#[test]
fn complex_background_falls_back_to_whole_image() {
    let e = env();
    let mut img = RgbaImage::new(300, 200);
    for (x, y, px) in img.enumerate_pixels_mut() {
        *px = Rgba([((x * 7 + y * 3) % 256) as u8, ((x * 13) % 256) as u8, ((y * 11) % 256) as u8, 255]);
    }
    let path = e.input.join("complexo.jpg");
    save_jpg(&img, &path);
    let (p, _, notes) = run(&e, &path, &Defaults::default());
    assert_eq!(p.source.mode, BackgroundMode::Complex);
    assert_eq!(p.stickers.len(), 1);
    assert!(notes.iter().any(|n| n.contains("Adicionar desenho")));
}

// ------------------------------------------------------------------ projetos e banco

#[test]
fn project_files_roundtrip_backup_duplicate_delete() {
    let e = env();
    let path = e.input.join("proj.png");
    save_png(&grid_image(2), &path);
    let (mut p, _, _) = run(&e, &path, &Defaults::default());
    let dir = pipeline::project_dir(&e.root, &p.id);
    let r = pipeline::read_project(&e.root, &p.id).unwrap();
    assert_eq!(r.stickers.len(), 2);
    assert_eq!(r.step, 2);

    p.name = "Versão nova".into();
    pipeline::write_project(&e.root, &p).unwrap();
    assert_eq!(pipeline::read_project(&e.root, &p.id).unwrap().name, "Versão nova");
    assert!(dir.join("project.backup.json").exists());

    // project.json corrompido -> recupera da cópia de segurança (versão anterior)
    std::fs::write(dir.join("project.json"), "{ corrompido").unwrap();
    let rec = pipeline::read_project(&e.root, &p.id).expect("recuperar do backup");
    assert_eq!(rec.id, p.id);
    assert_eq!(rec.stickers.len(), 2);
    std::fs::write(dir.join("project.backup.json"), "xx").unwrap();
    assert!(pipeline::read_project(&e.root, &p.id).is_err());

    pipeline::write_project(&e.root, &p).unwrap();
    let d = pipeline::duplicate_project(&e.root, &p.id).unwrap();
    assert_ne!(d.id, p.id);
    assert!(d.name.ends_with("(cópia)"));
    let ddir = pipeline::project_dir(&e.root, &d.id);
    for s in &d.stickers {
        assert!(ddir.join(&s.mask_file).exists() && ddir.join(&s.cutout_file).exists());
    }
    assert_eq!(pipeline::read_project(&e.root, &d.id).unwrap().stickers.len(), 2);

    assert!(pipeline::delete_project_files(&e.root, "../fora").is_err());
    assert!(pipeline::delete_project_files(&e.root, "").is_err());
    pipeline::delete_project_files(&e.root, &d.id).unwrap();
    assert!(!ddir.exists());
    assert!(dir.exists());
}

#[test]
fn database_persists_project_index_settings_and_materials() {
    let e = env();
    let db_path = e.root.join("atelie.db");
    let path = e.input.join("db.png");
    save_png(&grid_image(3), &path);
    let (p, _, _) = run(&e, &path, &Defaults::default());
    let mat_id;
    {
        let db = Db::open(&db_path).unwrap();
        db.upsert_project(&pipeline::summary(&p)).unwrap();
        db.set_setting("defaultBorder", "grossa").unwrap();
        let m = db
            .save_material(&Material { name: "Meu vinil fosco".into(), category: "Vinil".into(), finish: "fosco".into(), notes: "lâmina 2".into(), ..Default::default() })
            .unwrap();
        mat_id = m.id.unwrap();
        assert!(!m.builtin);
    }
    let db = Db::open(&db_path).unwrap();
    let list = db.list_projects().unwrap();
    let s = list.iter().find(|s| s.id == p.id).expect("projeto no índice");
    assert_eq!(s.sticker_count, 3);
    assert_eq!(s.thumbnail.as_deref(), Some("thumb.png"));
    assert_eq!(db.get_setting("defaultBorder").unwrap().as_deref(), Some("grossa"));
    let m = db.get_material(mat_id).unwrap().expect("material salvo");
    assert_eq!(m.name, "Meu vinil fosco");
    assert!(db.list_materials().unwrap().iter().any(|x| x.builtin), "biblioteca padrão");

    // atualizar (upsert) não duplica
    let mut sum = pipeline::summary(&p);
    sum.name = "Renomeado".into();
    db.upsert_project(&sum).unwrap();
    let list = db.list_projects().unwrap();
    assert_eq!(list.iter().filter(|s| s.id == p.id).count(), 1);
    assert_eq!(list.iter().find(|s| s.id == p.id).unwrap().name, "Renomeado");
    db.delete_project(&p.id).unwrap();
    assert!(db.list_projects().unwrap().iter().all(|s| s.id != p.id));
}
