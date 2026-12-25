//! Exportação da produção: PNG (impressão), DXF (corte), PDF (prévia) e JSON (projeto).

pub mod dxf;
pub mod pdf;
pub mod png;

use crate::geometry::{bounds, Pt};
use crate::layout::{check_layout, sticker_contour_mm};
use crate::models::{ExportResult, Project};
use image::{Rgba, RgbaImage};
use std::path::{Path, PathBuf};

pub fn sanitize_name(name: &str) -> String {
    let mut s: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else if c == ' ' { '_' } else { '_' })
        .collect();
    while s.contains("__") {
        s = s.replace("__", "_");
    }
    let s = s.trim_matches('_').to_string();
    if s.is_empty() { "Minha_Cartela".into() } else { s.chars().take(60).collect() }
}

fn unique_folder(root: &Path, base: &str) -> PathBuf {
    let mut p = root.join(base);
    let mut i = 2;
    while p.exists() {
        p = root.join(format!("{base}_{i}"));
        i += 1;
    }
    p
}

fn cut_type_label(t: &str) -> &'static str {
    if t == "die" { "Corte completo (corta o adesivo e o papel de trás)" } else { "Meio-corte (corta só o adesivo, mantém o papel de trás)" }
}

pub fn instructions_text(project: &Project, cut_bounds: [f64; 4], material: Option<&str>, dxf_scale: f64) -> String {
    let s = &project.sheet;
    let mut t = String::new();
    t.push_str("COMO IMPRIMIR E CORTAR — Silhouette Studio Basic + Cameo 5\r\n");
    t.push_str("==========================================================\r\n\r\n");
    t.push_str(&format!("Folha: {} {} — {:.0} x {:.0} mm\r\n", s.format, s.orientation, s.width_mm, s.height_mm));
    t.push_str(&format!("Material: {}\r\n", material.unwrap_or("não escolhido")));
    t.push_str(&format!("Tipo de corte: {}\r\n", cut_type_label(&project.cut_type)));
    t.push_str(&format!("Adesivos: {}\r\n\r\n", project.stickers.iter().filter(|s| s.approved).count()));
    t.push_str("Arquivos desta pasta:\r\n");
    t.push_str("  arte_impressao.png  -> a arte que vai para a impressora (300 DPI, tamanho real)\r\n");
    t.push_str("  linhas_corte.dxf    -> as linhas que a Cameo vai cortar (milímetros, escala 1:1)\r\n");
    t.push_str("  previa.pdf          -> prévia para conferir\r\n");
    t.push_str("  projeto.json        -> dados do projeto\r\n");
    if s.reg_marks {
        t.push_str("  impressao_com_marcas.png -> a arte já com as marcas de registro (para imprimir pelo Contour Studio)\r\n\r\n");
        t.push_str("JEITO RÁPIDO — IMPRIMIR PELO CONTOUR STUDIO\r\n\r\n");
        t.push_str("1. No Contour Studio, clique em 'Imprimir a folha'. Imprima em tamanho real (100%), sem margens/ajuste à página.\r\n");
        t.push_str("2. No Silhouette Studio (só na primeira vez): Editar > Preferências > Importar > 'Abrir DXF' = 'Como está' (As-is).\r\n");
        t.push_str(&format!("3. Arquivo > Abrir > linhas_corte.dxf. Em 'Configurar página' escolha {} ({:.0} x {:.0} mm), {}.\r\n", s.format, s.width_mm, s.height_mm, s.orientation));
        t.push_str(&format!(
            "4. Em 'Marcas de registro': ative, Estilo Tipo 1, Comprimento {:.1} mm, Espessura {:.1} mm, Recuo/Margem {:.1} mm.\r\n   Esses números precisam ser IGUAIS aos que o Contour Studio imprimiu.\r\n",
            s.reg_length_mm, s.reg_thickness_mm, s.reg_inset_mm
        ));
        t.push_str(&format!("5. Confira: o grupo de linhas deve medir {:.1} x {:.1} mm, com o canto superior esquerdo em X = {:.1} mm, Y = {:.1} mm. Se não, mova para essa posição.\r\n", cut_bounds[2], cut_bounds[3], cut_bounds[0], cut_bounds[1]));
        t.push_str("6. Coloque a folha impressa na base de corte e carregue na Cameo 5. Ajuste o material e clique em Enviar.\r\n");
        t.push_str("   NÃO imprima de novo pelo Silhouette Studio.\r\n\r\n");
        t.push_str("ATENÇÃO: as marcas impressas pelo Contour Studio reproduzem as marcas Tipo 1 com as medidas acima.\r\n");
        t.push_str("Faça primeiro uma folha de teste. Se a Cameo não achar as marcas ou o corte sair deslocado, use o jeito tradicional abaixo.\r\n\r\n");
    } else {
        t.push_str("\r\n");
    }
    t.push_str("JEITO TRADICIONAL — IMPRIMIR PELO SILHOUETTE STUDIO\r\n\r\n");
    t.push_str(&format!("1. Abra o Silhouette Studio. No painel 'Configurar página', escolha o tamanho {} ({:.0} x {:.0} mm) e a orientação {}.\r\n", s.format, s.width_mm, s.height_mm, s.orientation));
    t.push_str("2. Ainda em 'Configurar página', abra 'Marcas de registro' e ative as marcas (Estilo: Tipo 1). Elas são as marcas oficiais do Silhouette Studio.\r\n");
    t.push_str("   Confira se nenhum adesivo fica em cima da área riscada perto das marcas. Se ficar, aumente a margem da folha no Contour Studio e prepare os arquivos de novo.\r\n");
    t.push_str("3. Menu Arquivo > Mesclar (Merge) > escolha arte_impressao.png.\r\n");
    t.push_str(&format!("   Selecione a imagem e confira o tamanho: deve ter {:.1} x {:.1} mm. Se estiver diferente, ajuste no painel Transformar/Escala com a proporção travada.\r\n", s.width_mm, s.height_mm));
    t.push_str("   Encoste a imagem no canto superior esquerdo da página (posição X = 0, Y = 0).\r\n");
    t.push_str("4. Menu Arquivo > Mesclar > escolha linhas_corte.dxf. Selecione todas as linhas e agrupe (Ctrl+G).\r\n");
    t.push_str(&format!("   O grupo deve medir {:.1} x {:.1} mm. Coloque o canto superior esquerdo do grupo em X = {:.1} mm, Y = {:.1} mm.\r\n", cut_bounds[2], cut_bounds[3], cut_bounds[0], cut_bounds[1]));
    t.push_str("   As linhas devem ficar exatamente em volta de cada desenho. Se o tamanho estiver errado, faça o Teste de calibração (Configurações).\r\n");
    t.push_str("5. No painel Enviar, deixe a imagem SEM corte e as linhas do DXF com CORTE.\r\n");
    t.push_str("6. Imprima (Arquivo > Imprimir) em tamanho real/100%. Não use 'Ajustar à página'.\r\n");
    t.push_str("7. Coloque a folha impressa na base de corte, alinhada ao canto, e carregue na Cameo 5.\r\n");
    t.push_str("8. No painel Enviar, escolha o material mais parecido e ajuste lâmina, força, velocidade e passadas.\r\n");
    t.push_str("   Use as anotações dos seus testes (Meus materiais). Sempre faça um 'Teste de corte' antes.\r\n");
    t.push_str("9. Clique em Enviar. A Cameo 5 lê as marcas de registro e corta.\r\n\r\n");
    t.push_str("IMPORTANTE\r\n");
    t.push_str("- O Silhouette Studio Basic não abre SVG nem PDF; por isso a arte (PNG) e o corte (DXF) vêm em arquivos separados.\r\n");
    t.push_str("- O alinhamento entre impressão e corte depende da impressora, da leitura das marcas e do papel. Faça um teste antes de produzir em quantidade.\r\n");
    if (dxf_scale - 1.0).abs() > 1e-9 {
        t.push_str(&format!("- O DXF foi gerado com fator de correção de escala {:.4} (definido em Configurações).\r\n", dxf_scale));
    }
    t
}

pub struct ExportOptions<'a> {
    pub out_root: &'a Path,
    pub material_name: Option<String>,
    pub dxf_scale: f64,
}

pub fn export_project(project: &Project, project_dir: &Path, opts: &ExportOptions) -> Result<ExportResult, String> {
    let approved: Vec<_> = project.stickers.iter().filter(|s| s.approved).collect();
    if approved.is_empty() {
        return Err("Não há adesivos aprovados para preparar.".into());
    }
    std::fs::create_dir_all(opts.out_root).map_err(|e| format!("Não foi possível criar a pasta de saída: {e}"))?;
    let date = chrono::Local::now().format("%Y-%m-%d_%Hh%M").to_string();
    let folder = unique_folder(opts.out_root, &format!("{}_{}", sanitize_name(&project.name), date));
    std::fs::create_dir_all(&folder).map_err(|e| format!("Não foi possível criar a pasta: {e}"))?;

    let warnings = check_layout(project);

    // PNG 300 DPI
    let sheet_img = png::render_sheet(project, project_dir, png::PRINT_DPI)?;
    let png_path = folder.join("arte_impressao.png");
    png::save_png_with_dpi(&sheet_img, &png_path, png::PRINT_DPI)?;

    // folha com marcas de registro, para imprimir direto pelo Contour Studio
    let mut print_paths: Vec<PathBuf> = Vec::new();
    let print_file = if project.sheet.reg_marks {
        let mut marked = sheet_img.clone();
        png::draw_reg_marks(&mut marked, &project.sheet, png::PRINT_DPI);
        let in_folder = folder.join("impressao_com_marcas.png");
        png::save_png_with_dpi(&marked, &in_folder, png::PRINT_DPI)?;
        let in_project = project_dir.join("impressao.png");
        png::save_png_with_dpi(&marked, &in_project, png::PRINT_DPI)?;
        print_paths.push(in_folder);
        Some(in_project.to_string_lossy().to_string())
    } else {
        None
    };

    // DXF
    let paths: Vec<Vec<Pt>> = approved.iter().map(|s| sticker_contour_mm(project, s)).collect();
    let (dxf_text, written) = dxf::build_dxf(&paths, project.sheet.width_mm, project.sheet.height_mm, opts.dxf_scale);
    let dxf_path = folder.join("linhas_corte.dxf");
    std::fs::write(&dxf_path, &dxf_text).map_err(|e| format!("Erro ao salvar DXF: {e}"))?;

    let all: Vec<Pt> = paths.iter().flatten().copied().collect();
    let (x0, y0, x1, y1) = bounds(&all);
    let cut_bounds = [x0, y0, x1 - x0, y1 - y0];

    // PDF (prévia em 150 DPI)
    let preview = image::imageops::resize(
        &sheet_img,
        (sheet_img.width() / 2).max(1),
        (sheet_img.height() / 2).max(1),
        image::imageops::FilterType::Triangle,
    );
    let rgb = image::DynamicImage::ImageRgba8(preview.clone()).to_rgb8();
    let mut jpeg = Vec::new();
    {
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 88);
        enc.encode_image(&rgb).map_err(|e| format!("Erro ao gerar prévia: {e}"))?;
    }
    let s = &project.sheet;
    let info = vec![
        format!("Folha: {} {} ({:.0} x {:.0} mm)", s.format, s.orientation, s.width_mm, s.height_mm),
        format!("Material: {}", opts.material_name.clone().unwrap_or_else(|| "não escolhido".into())),
        format!("Tipo de corte: {}", cut_type_label(&project.cut_type)),
        format!("Quantidade de adesivos: {}", approved.len()),
        format!("Área das linhas de corte: {:.1} x {:.1} mm, a partir de X {:.1} mm, Y {:.1} mm", cut_bounds[2], cut_bounds[3], cut_bounds[0], cut_bounds[1]),
        String::new(),
        "#Adesivos".into(),
    ]
    .into_iter()
    .chain(approved.iter().map(|st| {
        let (a, b, c, d) = bounds(&sticker_contour_mm(project, st));
        format!("- {}: {:.1} x {:.1} mm (margem {:.1} mm)", st.name, c - a, d - b, if st.use_existing_border { 0.0 } else { st.offset_mm })
    }))
    .chain([String::new(), "#Lembretes".into(), "- Imprima em 100% (tamanho real), sem ajustar à página.".into(), "- Use as marcas de registro do Silhouette Studio.".into(), "- Faça um teste de corte antes da produção.".into()])
    .collect::<Vec<_>>();
    let pdf_bytes = pdf::build_pdf(&pdf::PdfInput {
        sheet_w_mm: s.width_mm,
        sheet_h_mm: s.height_mm,
        jpeg: &jpeg,
        jpeg_w: rgb.width(),
        jpeg_h: rgb.height(),
        cut_paths_mm: &paths,
        title: &format!("Prévia — {}", project.name),
        info_lines: &info,
    });
    let pdf_path = folder.join("previa.pdf");
    std::fs::write(&pdf_path, pdf_bytes).map_err(|e| format!("Erro ao salvar PDF: {e}"))?;

    // prévia leve para a tela final
    let thumb = image::imageops::resize(&preview, (preview.width() / 2).max(1), (preview.height() / 2).max(1), image::imageops::FilterType::Triangle);
    let mut thumb = thumb;
    for p in &paths {
        draw_polyline(&mut thumb, p, 150.0 / 25.4 / 2.0, Rgba([230, 0, 126, 255]));
    }
    let preview_file = project_dir.join("ultima_previa.png");
    thumb.save(&preview_file).map_err(|e| e.to_string())?;

    // JSON com os dados editáveis e as linhas em mm
    let json = serde_json::json!({
        "app": "Silhouette Contour Studio",
        "formatVersion": 1,
        "exportedAt": chrono::Local::now().to_rfc3339(),
        "units": "mm",
        "material": opts.material_name,
        "project": project,
        "cutLinesMm": approved.iter().zip(paths.iter()).map(|(st, p)| serde_json::json!({"id": st.id, "name": st.name, "points": p})).collect::<Vec<_>>(),
    });
    let json_path = folder.join("projeto.json");
    std::fs::write(&json_path, serde_json::to_string_pretty(&json).unwrap()).map_err(|e| format!("Erro ao salvar JSON: {e}"))?;

    let txt_path = folder.join("COMO_CORTAR.txt");
    std::fs::write(&txt_path, instructions_text(project, cut_bounds, opts.material_name.as_deref(), opts.dxf_scale)).map_err(|e| e.to_string())?;

    let mut warnings = warnings;
    if written < approved.len() {
        warnings.push(format!("{} linha(s) duplicada(s) foram ignoradas no DXF.", approved.len() - written));
    }
    Ok(ExportResult {
        folder: folder.to_string_lossy().to_string(),
        files: [vec![png_path], print_paths, vec![dxf_path, pdf_path, json_path, txt_path]].concat().iter().map(|p| p.to_string_lossy().to_string()).collect(),
        sticker_count: approved.len(),
        sheet_width_mm: s.width_mm,
        sheet_height_mm: s.height_mm,
        cut_bounds,
        preview_file: preview_file.to_string_lossy().to_string(),
        print_file,
        material_name: opts.material_name.clone(),
        warnings,
    })
}

/// Desenha linha (para prévias) — px_per_mm converte mm em pixels.
fn draw_polyline(img: &mut RgbaImage, pts: &[Pt], px_per_mm: f64, color: Rgba<u8>) {
    let n = pts.len();
    for i in 0..n {
        let a = pts[i];
        let b = pts[(i + 1) % n];
        let (ax, ay, bx, by) = (a[0] * px_per_mm, a[1] * px_per_mm, b[0] * px_per_mm, b[1] * px_per_mm);
        let steps = ((bx - ax).abs().max((by - ay).abs()) * 2.0).ceil().max(1.0) as usize;
        for s in 0..=steps {
            let t = s as f64 / steps as f64;
            let x = (ax + (bx - ax) * t).round() as i64;
            let y = (ay + (by - ay) * t).round() as i64;
            if x >= 0 && y >= 0 && (x as u32) < img.width() && (y as u32) < img.height() {
                img.put_pixel(x as u32, y as u32, color);
            }
        }
    }
}

/// Teste de calibração: quadrado de 50 x 50 mm com triângulo de orientação.
pub fn export_calibration(out_root: &Path, dxf_scale: f64) -> Result<String, String> {
    std::fs::create_dir_all(out_root).map_err(|e| e.to_string())?;
    let folder = unique_folder(out_root, &format!("Teste_Calibracao_{}", chrono::Local::now().format("%Y-%m-%d_%Hh%M")));
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let (w, h) = (210.0, 297.0);
    // posição assimétrica para verificar também a posição (não só o tamanho)
    let (sx, sy, side) = (40.0, 60.0, 50.0);
    let square: Vec<Pt> = vec![[sx, sy], [sx + side, sy], [sx + side, sy + side], [sx, sy + side]];
    let tri: Vec<Pt> = vec![[sx + 5.0, sy + 5.0], [sx + 20.0, sy + 5.0], [sx + 5.0, sy + 20.0]];

    let dpi = png::PRINT_DPI;
    let k = dpi / 25.4;
    let mut img = RgbaImage::from_pixel(png::mm_to_px(w, dpi).round() as u32, png::mm_to_px(h, dpi).round() as u32, Rgba([255, 255, 255, 255]));
    // quadrado impresso cinza-claro com borda preta fina, triângulo preto
    png::fill_polygon(&mut img, &square.iter().map(|p| [p[0] * k, p[1] * k]).collect::<Vec<_>>(), [225, 240, 255]);
    png::fill_polygon(&mut img, &tri.iter().map(|p| [p[0] * k, p[1] * k]).collect::<Vec<_>>(), [30, 30, 30]);
    for off in -1..=1 {
        let o = off as f64 / k;
        let sq: Vec<Pt> = vec![[sx + o, sy + o], [sx + side - o, sy + o], [sx + side - o, sy + side - o], [sx + o, sy + side - o]];
        draw_polyline(&mut img, &sq, k, Rgba([0, 0, 0, 255]));
    }
    png::save_png_with_dpi(&img, &folder.join("calibracao.png"), dpi)?;
    let (dxf_text, _) = dxf::build_dxf(&[square, tri], w, h, dxf_scale);
    std::fs::write(folder.join("calibracao.dxf"), dxf_text).map_err(|e| e.to_string())?;
    let txt = format!(
        "TESTE DE CALIBRAÇÃO — quadrado de 50 x 50 mm\r\n\r\n\
        1. No Silhouette Studio, página A4 retrato. Arquivo > Mesclar > calibracao.dxf.\r\n\
        2. Selecione o quadrado e veja o tamanho: deve ser 50,0 x 50,0 mm.\r\n\
           - Se aparecer outro valor (por exemplo 1270 mm ou 1,97 mm), anote o valor medido.\r\n\
           - Em Configurações do Contour Studio, informe a medida: o programa calcula o fator de correção (50 ÷ medida).\r\n\
        3. Posição: o canto superior esquerdo do quadrado deve ficar em X = 40 mm, Y = 60 mm.\r\n\
           Se o DXF entrar em outro lugar, isso é normal no Silhouette Studio: basta posicionar pelos números do arquivo COMO_CORTAR.txt.\r\n\
        4. Orientação: o triângulo deve ficar no canto SUPERIOR ESQUERDO dentro do quadrado.\r\n\
           Se estiver embaixo ou à direita, o arquivo entrou espelhado — avise o suporte.\r\n\
        5. Arquivo > Mesclar > calibracao.png. Tamanho da imagem: 210 x 297 mm, posição X = 0, Y = 0.\r\n\
           As linhas do DXF devem cair exatamente sobre a borda preta do quadrado impresso.\r\n\
        6. Ative as marcas de registro, imprima em 100% e meça o quadrado impresso com uma régua: 50 mm.\r\n\
           Se não medir 50 mm, a impressora está reduzindo/ampliando: desative 'Ajustar à página'.\r\n\
        7. Corte. A diferença entre a linha cortada e a borda preta mostra a precisão do alinhamento\r\n\
           da sua impressora + Cameo 5. Anote o resultado em Meus materiais.\r\n\r\n\
        Fator de escala atual do DXF: {:.4}\r\n",
        dxf_scale
    );
    std::fs::write(folder.join("LEIA-ME.txt"), txt).map_err(|e| e.to_string())?;
    Ok(folder.to_string_lossy().to_string())
}
