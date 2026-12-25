//! DXF ASCII (formato R12/AC1009, o mais compatível) com as linhas de corte.
//!
//! - Unidades em milímetros, escala 1:1 (opcionalmente multiplicada por um fator
//!   de correção obtido no teste de calibração).
//! - Cada adesivo é uma POLYLINE fechada (flag 70 = 1) na camada CUT.
//! - O eixo Y do DXF aponta para cima; convertemos a partir do topo da folha para
//!   que a posição corresponda à arte impressa.
//! - Sem imagens, sem textos, sem linhas duplicadas.

use crate::geometry::{clean, Pt};
use std::collections::HashSet;
use std::fmt::Write;

fn fmt(v: f64) -> String {
    let s = format!("{:.4}", v);
    let s = s.trim_end_matches('0').trim_end_matches('.').to_string();
    if s == "-0" || s.is_empty() {
        "0".into()
    } else {
        s
    }
}

/// `paths`: polígonos em mm com origem no canto superior esquerdo da folha.
pub fn build_dxf(paths: &[Vec<Pt>], sheet_w: f64, sheet_h: f64, scale: f64) -> (String, usize) {
    let mut out = String::new();
    let mut pair = |code: &str, val: &str| {
        let _ = write!(out, "{}\r\n{}\r\n", code, val);
    };
    pair("0", "SECTION");
    pair("2", "HEADER");
    pair("9", "$ACADVER");
    pair("1", "AC1009");
    pair("9", "$INSUNITS");
    pair("70", "4");
    pair("9", "$MEASUREMENT");
    pair("70", "1");
    pair("9", "$EXTMIN");
    pair("10", "0");
    pair("20", "0");
    pair("9", "$EXTMAX");
    pair("10", &fmt(sheet_w * scale));
    pair("20", &fmt(sheet_h * scale));
    pair("9", "$LIMMIN");
    pair("10", "0");
    pair("20", "0");
    pair("9", "$LIMMAX");
    pair("10", &fmt(sheet_w * scale));
    pair("20", &fmt(sheet_h * scale));
    pair("0", "ENDSEC");

    pair("0", "SECTION");
    pair("2", "TABLES");
    pair("0", "TABLE");
    pair("2", "LTYPE");
    pair("70", "1");
    pair("0", "LTYPE");
    pair("2", "CONTINUOUS");
    pair("70", "0");
    pair("3", "Solid line");
    pair("72", "65");
    pair("73", "0");
    pair("40", "0");
    pair("0", "ENDTAB");
    pair("0", "TABLE");
    pair("2", "LAYER");
    pair("70", "1");
    pair("0", "LAYER");
    pair("2", "CUT");
    pair("70", "0");
    pair("62", "6");
    pair("6", "CONTINUOUS");
    pair("0", "ENDTAB");
    pair("0", "ENDSEC");

    pair("0", "SECTION");
    pair("2", "ENTITIES");
    let mut seen: HashSet<String> = HashSet::new();
    let mut written = 0usize;
    for path in paths {
        // arredonda a 0,001 mm, limpa repetidos e descarta polígonos duplicados
        let pts: Vec<Pt> = path
            .iter()
            .map(|p| [(p[0] * scale * 1000.0).round() / 1000.0, ((sheet_h - p[1]) * scale * 1000.0).round() / 1000.0])
            .collect();
        let pts = clean(&pts, 0.0005);
        if pts.len() < 3 {
            continue;
        }
        let key: String = {
            let mut sorted: Vec<String> = pts.iter().map(|p| format!("{},{}", fmt(p[0]), fmt(p[1]))).collect();
            sorted.sort();
            sorted.join(";")
        };
        if !seen.insert(key) {
            continue;
        }
        pair("0", "POLYLINE");
        pair("8", "CUT");
        pair("66", "1");
        pair("70", "1");
        pair("10", "0");
        pair("20", "0");
        pair("30", "0");
        for p in &pts {
            pair("0", "VERTEX");
            pair("8", "CUT");
            pair("10", &fmt(p[0]));
            pair("20", &fmt(p[1]));
            pair("30", "0");
        }
        pair("0", "SEQEND");
        pair("8", "CUT");
        written += 1;
    }
    pair("0", "ENDSEC");
    pair("0", "EOF");
    (out, written)
}

/// Leitor mínimo usado nos testes e na verificação pós-exportação:
/// retorna as polylines (mm, eixo Y do DXF) e as camadas.
pub fn parse_polylines(dxf: &str) -> Vec<(String, bool, Vec<Pt>)> {
    let lines: Vec<&str> = dxf.lines().map(|l| l.trim()).collect();
    let mut i = 0;
    let mut out = Vec::new();
    let mut cur: Option<(String, bool, Vec<Pt>)> = None;
    let mut in_vertex = false;
    let mut vx = 0.0;
    while i + 1 < lines.len() {
        let code = lines[i];
        let val = lines[i + 1];
        match (code, val) {
            ("0", "POLYLINE") => {
                cur = Some((String::new(), false, Vec::new()));
                in_vertex = false;
            }
            ("0", "VERTEX") => in_vertex = true,
            ("0", "SEQEND") => {
                if let Some(c) = cur.take() {
                    out.push(c);
                }
                in_vertex = false;
            }
            ("8", layer) => {
                if let Some(c) = cur.as_mut() {
                    if !in_vertex {
                        c.0 = layer.to_string();
                    }
                }
            }
            ("70", flag) => {
                if let Some(c) = cur.as_mut() {
                    if !in_vertex {
                        c.1 = flag.parse::<i32>().unwrap_or(0) & 1 == 1;
                    }
                }
            }
            ("10", v) if in_vertex => vx = v.parse().unwrap_or(0.0),
            ("20", v) if in_vertex => {
                if let Some(c) = cur.as_mut() {
                    c.2.push([vx, v.parse().unwrap_or(0.0)]);
                }
            }
            _ => {}
        }
        i += 2;
    }
    out
}
