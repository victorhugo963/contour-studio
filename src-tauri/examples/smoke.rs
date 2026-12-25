//! Execução ponta a ponta: cargo run --release --example smoke -- <imagem> <pasta_saida>
use contour_studio_lib::{exporters, pipeline};
use std::path::Path;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let img = Path::new(&args[1]);
    let out = Path::new(&args[2]);
    let root = out.join("projetos");
    std::fs::create_dir_all(&root).unwrap();
    let t = std::time::Instant::now();
    let d = pipeline::Defaults::default();
    let mut p = pipeline::import_image(&root, img, &d).unwrap();
    let l = pipeline::load_images(&root, &p).unwrap();
    let notes = pipeline::analyze_project(&root, &mut p, &l, &d).unwrap();
    println!("modo {:?}, {} adesivos em {:?}", p.source.mode, p.stickers.len(), t.elapsed());
    for n in &notes { println!("  nota: {n}"); }
    for s in &p.stickers {
        println!("  {} pts={} borda_existente={} aviso={:?}", s.name, s.contour.len(), s.has_white_border, s.warning);
    }
    let dir = pipeline::project_dir(&root, &p.id);
    let r = exporters::export_project(&p, &dir, &exporters::ExportOptions { out_root: &out.join("saida"), material_name: Some("Teste".into()), dxf_scale: 1.0 }).unwrap();
    println!("exportado em {:?}: {:?} avisos={:?} bounds={:?}", t.elapsed(), r.folder, r.warnings, r.cut_bounds);
    println!("PREVIEW={}", r.preview_file);
}
