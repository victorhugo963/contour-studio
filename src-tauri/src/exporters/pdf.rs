//! Gerador de PDF mínimo (sem dependências): prévia da cartela com linhas de corte
//! em magenta e uma página de informações.

use crate::geometry::Pt;
use std::fmt::Write;

fn pdf_text(s: &str) -> String {
    let mut out = String::from("(");
    for ch in s.chars() {
        let c = ch as u32;
        match ch {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(ch);
            }
            _ if (32..127).contains(&c) => out.push(ch),
            _ if (160..=255).contains(&c) => {
                let _ = write!(out, "\\{:03o}", c);
            }
            '–' | '—' => out.push('-'),
            '•' => out.push_str("\\225"),
            _ => out.push('?'),
        }
    }
    out.push(')');
    out
}

pub struct PdfInput<'a> {
    pub sheet_w_mm: f64,
    pub sheet_h_mm: f64,
    /// JPEG da folha (qualquer resolução; é esticado para a página)
    pub jpeg: &'a [u8],
    pub jpeg_w: u32,
    pub jpeg_h: u32,
    pub cut_paths_mm: &'a [Vec<Pt>],
    pub title: &'a str,
    pub info_lines: &'a [String],
}

pub fn build_pdf(inp: &PdfInput) -> Vec<u8> {
    let k = 72.0 / 25.4;
    let pw = inp.sheet_w_mm * k;
    let ph = inp.sheet_h_mm * k;

    // Página 1: arte + linhas de corte
    let mut c1 = String::new();
    let _ = write!(c1, "q {:.3} 0 0 {:.3} 0 0 cm /Im1 Do Q\n", pw, ph);
    let _ = write!(c1, "1 0 1 RG 0.6 w 1 j\n");
    for path in inp.cut_paths_mm {
        for (i, p) in path.iter().enumerate() {
            let x = p[0] * k;
            let y = (inp.sheet_h_mm - p[1]) * k;
            let _ = write!(c1, "{:.3} {:.3} {}\n", x, y, if i == 0 { "m" } else { "l" });
        }
        c1.push_str("h S\n");
    }

    // Página 2: informações (A4 retrato)
    let (iw, ih) = (595.276, 841.89);
    let mut c2 = String::new();
    let _ = write!(c2, "BT /F2 20 Tf 56 {:.1} Td {} Tj ET\n", ih - 72.0, pdf_text(inp.title));
    let mut y = ih - 110.0;
    for line in inp.info_lines {
        if y < 50.0 {
            break;
        }
        let (font, size) = if line.starts_with('#') { ("F2", 13.0) } else { ("F1", 11.0) };
        let text = line.trim_start_matches('#').trim();
        let _ = write!(c2, "BT /{} {} Tf 56 {:.1} Td {} Tj ET\n", font, size, y, pdf_text(text));
        y -= if line.is_empty() { 8.0 } else { size + 6.0 };
    }

    let mut objs: Vec<Vec<u8>> = Vec::new();
    objs.push(b"<< /Type /Catalog /Pages 2 0 R >>".to_vec()); // 1
    objs.push(b"<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>".to_vec()); // 2
    objs.push(
        format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {:.3} {:.3}] /Resources << /XObject << /Im1 7 0 R >> >> /Contents 5 0 R >>",
            pw, ph
        )
        .into_bytes(),
    ); // 3
    objs.push(
        format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {:.3} {:.3}] /Resources << /Font << /F1 8 0 R /F2 9 0 R >> >> /Contents 6 0 R >>",
            iw, ih
        )
        .into_bytes(),
    ); // 4
    let stream = |s: &[u8], extra: &str| -> Vec<u8> {
        let mut v = format!("<< /Length {}{} >>\nstream\n", s.len(), extra).into_bytes();
        v.extend_from_slice(s);
        v.extend_from_slice(b"\nendstream");
        v
    };
    objs.push(stream(c1.as_bytes(), "")); // 5
    objs.push(stream(c2.as_bytes(), "")); // 6
    objs.push(stream(
        inp.jpeg,
        &format!(" /Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", inp.jpeg_w, inp.jpeg_h),
    )); // 7
    objs.push(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>".to_vec()); // 8
    objs.push(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>".to_vec()); // 9

    let mut out: Vec<u8> = b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n".to_vec();
    let mut offsets = Vec::new();
    for (i, o) in objs.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n", i + 1).as_bytes());
        out.extend_from_slice(o);
        out.extend_from_slice(b"\nendobj\n");
    }
    let xref = out.len();
    out.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", objs.len() + 1).as_bytes());
    for off in offsets {
        out.extend_from_slice(format!("{:010} 00000 n \n", off).as_bytes());
    }
    out.extend_from_slice(format!("trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n", objs.len() + 1, xref).as_bytes());
    out
}
