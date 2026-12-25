//! Protocolo das plotters de corte Silhouette (linguagem estilo GPGL da Graphtec).
//!
//! Implementação própria, escrita a partir da descrição pública do protocolo
//! (comandos de texto terminados em ETX, coordenadas em unidades de 0,05 mm,
//! eixo Y primeiro). Referência de comportamento: projeto livre
//! inkscape-silhouette (fablabnbg). Este módulo só gera comandos: não fala com a
//! máquina, por isso é todo testável sem hardware.

pub const ETX: u8 = 0x03;
pub const ESC: u8 = 0x1b;
pub const EOT: u8 = 0x04;
pub const ENQ: u8 = 0x05;
pub const NAK: u8 = 0x15;

/// Unidades da máquina por milímetro (resolução de 0,05 mm).
pub const SU_PER_MM: f64 = 20.0;

pub fn su(mm: f64) -> i64 {
    (mm * SU_PER_MM).round() as i64
}

#[derive(Clone, Debug, PartialEq)]
pub struct DeviceModel {
    pub name: &'static str,
    pub vendor: u16,
    pub product: u16,
    pub width_mm: f64,
    /// linha Cameo 4 em diante (Cameo 4/5, Portrait 3/4): velocidade 1..30, comandos por ferramenta
    pub cameo4_line: bool,
    /// tem dois porta-ferramentas (comando J)
    pub two_tools: bool,
    /// usa 4 marcas de registro (Cameo 5 Alpha)
    pub quad_regmarks: bool,
    pub max_force: u32,
}

const fn m(name: &'static str, vendor: u16, product: u16, width_mm: f64, cameo4_line: bool, two_tools: bool, quad: bool, max_force: u32) -> DeviceModel {
    DeviceModel { name, vendor, product, width_mm, cameo4_line, two_tools, quad_regmarks: quad, max_force }
}

pub const VENDOR_GRAPHTEC: u16 = 0x0b4d;
pub const VENDOR_ALPHA: u16 = 0x3844;

pub const MODELS: &[DeviceModel] = &[
    m("Silhouette Cameo 5", VENDOR_GRAPHTEC, 0x1140, 330.2, true, true, false, 33),
    m("Silhouette Cameo 5 Plus", VENDOR_GRAPHTEC, 0x1141, 372.0, true, true, false, 33),
    m("Silhouette Cameo 5 Alpha", VENDOR_ALPHA, 0x0001, 330.2, true, true, true, 40),
    m("Silhouette Cameo 5 Alpha Plus", VENDOR_ALPHA, 0x0002, 372.0, true, true, true, 40),
    m("Silhouette Cameo 4", VENDOR_GRAPHTEC, 0x1137, 304.8, true, true, false, 33),
    m("Silhouette Cameo 4 Plus", VENDOR_GRAPHTEC, 0x1138, 372.0, true, true, false, 33),
    m("Silhouette Cameo 4 Pro", VENDOR_GRAPHTEC, 0x1139, 600.0, true, true, false, 33),
    m("Silhouette Cameo 3", VENDOR_GRAPHTEC, 0x112f, 304.8, false, true, false, 33),
    m("Silhouette Portrait 3", VENDOR_GRAPHTEC, 0x113a, 203.0, true, false, false, 33),
    m("Silhouette Portrait 4", VENDOR_GRAPHTEC, 0x113f, 216.0, true, false, false, 33),
];

pub fn find_model(vendor: u16, product: u16) -> Option<&'static DeviceModel> {
    MODELS.iter().find(|d| d.vendor == vendor && d.product == product)
}

/// Ajustes de corte (os mesmos que o Silhouette Studio mostra no painel Enviar).
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CutSettings {
    /// velocidade 1..30 (Cameo 4/5) ou 1..10 (modelos antigos)
    pub speed: u32,
    /// força 1..33
    pub force: u32,
    /// profundidade da AutoBlade 1..10; 0 = não mudar
    pub depth: u32,
    /// passadas 1..5
    pub passes: u32,
    /// porta-ferramenta 1 (esquerdo) ou 2
    pub toolholder: u32,
}

impl Default for CutSettings {
    fn default() -> Self {
        // valores prudentes para papel adesivo (meio-corte); ajuste com o teste de corte
        CutSettings { speed: 5, force: 10, depth: 2, passes: 1, toolholder: 1 }
    }
}

impl CutSettings {
    pub fn clamped(&self, dev: &DeviceModel) -> CutSettings {
        let max_speed = if dev.cameo4_line { 30 } else { 10 };
        CutSettings {
            speed: self.speed.clamp(1, max_speed),
            force: self.force.clamp(1, dev.max_force.min(33)),
            depth: self.depth.min(10),
            passes: self.passes.clamp(1, 5),
            toolholder: if dev.two_tools { self.toolholder.clamp(1, 2) } else { 1 },
        }
    }
}

/// Base de corte 12 x 12 pol e limites da área de corte.
pub fn mat_cmds() -> Vec<String> {
    let side = (12.0f64 * 508.0).round() as i64; // 12 pol em unidades
    vec!["TG1".into(), "FN0".into(), "TB50,0".into(), format!("\\{},{}", 0, 0), format!("Z{},{}", side, side)]
}

/// Comandos de configuração da ferramenta (força, velocidade, compensação da lâmina...).
/// `tools` é a resposta da consulta de ferramentas (ESC NAK), se houver.
pub fn setup_cmds(dev: &DeviceModel, s: &CutSettings, tools: Option<&[i32]>) -> Vec<String> {
    let s = s.clamped(dev);
    let th = s.toolholder;
    let blade_su = su(0.9); // diâmetro padrão da ponta da lâmina: 0,9 mm -> 18
    let mut c: Vec<String> = Vec::new();
    if dev.two_tools {
        c.push(format!("J{th}"));
    }
    if dev.cameo4_line {
        c.push(format!("FX{},{th}", s.force));
        c.push("TJ0".into());
        c.push(format!("!{},{th}", s.speed));
        c.push(format!("FC0,1,{th}"));
        c.push(format!("FE0,{th}"));
        c.push(format!("FF1,0,{th}"));
        c.push(format!("FF1,1,{th}"));
        c.push(format!("FX{},{th}", s.force));
        c.push("TJ3".into());
        c.push(format!("FC{blade_su},1,{th}"));
    } else {
        // Cameo 3
        c.push(format!("!{},{th}", s.speed));
        c.push(format!("FX{},{th}", s.force));
        c.push(format!("FE0,{th}"));
        c.push(format!("FF1,0,{th}"));
        c.push(format!("FF1,1,{th}"));
        c.push(format!("FC0,1,{th}"));
        c.push(format!("FC{blade_su},1,{th}"));
    }
    // profundidade só na AutoBlade (ferramenta 2) ou porta vazio/desconhecido, no porta 1
    let tool_ok = match tools.and_then(|t| t.get(th as usize - 1)) {
        None => true,
        Some(&t) => t == 2 || t == 0,
    };
    if s.depth > 0 && th == 1 && tool_ok {
        c.push(format!("TF{},{th}", s.depth));
    }
    c
}

/// Parâmetros da busca das marcas de registro (em mm, na folha).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RegMarkSearch {
    /// canto das marcas (quadrado superior esquerdo), em mm a partir do canto do papel
    pub origin_x: f64,
    pub origin_y: f64,
    /// distância horizontal entre as marcas
    pub width: f64,
    /// distância vertical entre as marcas
    pub length: f64,
    /// true = folha com 4 cantos em L
    pub quad: bool,
}

pub fn regmark_cmds(dev: &DeviceModel, r: &RegMarkSearch) -> Vec<String> {
    regmark_cmds_mode(r, dev.quad_regmarks)
}

/// Modos de busca a tentar, em ordem. A folha tem marcas nos 4 cantos, então dá para tentar
/// a busca de 3 marcas (TB123) e, se falhar, a de 4 marcas (TB124) nos modelos novos.
pub fn regmark_modes(dev: &DeviceModel, r: &RegMarkSearch) -> Vec<bool> {
    if r.quad && (dev.quad_regmarks || dev.cameo4_line) {
        vec![true, false]
    } else {
        vec![dev.quad_regmarks && r.quad]
    }
}

/// `quad` = busca de 4 marcas (TB124) em vez de 3 (TB123).
pub fn regmark_cmds_mode(r: &RegMarkSearch, quad: bool) -> Vec<String> {
    let top = su((r.origin_y - 10.0).max(0.0));
    let left = su((r.origin_x - 10.0).max(0.0));
    let search = if quad { "TB124" } else { "TB123" };
    vec![
        "TB50,0".into(),
        "TB99".into(),
        "TB52,2".into(),
        "TB51,400".into(),
        "TB53,10".into(),
        "TB55,1".into(),
        format!("{search},{},{},{top},{left}", su(r.length), su(r.width)),
    ]
}

/// Resposta da máquina quando achou as marcas.
pub const REGMARK_OK: &[u8] = b"    0\x03";

/// Ordena os caminhos para a lâmina andar pouco no ar: vizinho mais próximo, e cada
/// linha fechada começa no ponto mais perto de onde a anterior terminou.
pub fn order_paths(paths: &[Vec<[f64; 2]>]) -> Vec<Vec<[f64; 2]>> {
    let mut left: Vec<Vec<[f64; 2]>> = paths.iter().filter(|p| p.len() >= 2).cloned().collect();
    let mut out = Vec::with_capacity(left.len());
    let mut pos = [0.0, 0.0];
    let d2 = |a: [f64; 2], b: [f64; 2]| (a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2);
    while !left.is_empty() {
        let mut best = (0usize, 0usize, f64::INFINITY);
        for (i, p) in left.iter().enumerate() {
            for (j, q) in p.iter().enumerate() {
                let d = d2(*q, pos);
                if d < best.2 {
                    best = (i, j, d);
                }
            }
        }
        let p = left.swap_remove(best.0);
        let closed = p.len() > 2 && d2(p[0], p[p.len() - 1]) < 1e-12;
        let mut ring: Vec<[f64; 2]> = if closed { p[..p.len() - 1].to_vec() } else { p.clone() };
        if closed || ring.len() > 2 {
            ring.rotate_left(best.1);
        }
        // fecha a linha voltando ao primeiro ponto
        ring.push(ring[0]);
        pos = ring[ring.len() - 1];
        out.push(ring);
    }
    out
}

/// Comandos de movimento/corte. `offset` é somado às coordenadas (mm); a máquina recebe Y primeiro.
/// Pontos fora de [0, max] são presos à borda para nunca mandar coordenada negativa.
pub fn plot_cmds(paths: &[Vec<[f64; 2]>], offset: [f64; 2], passes: u32, max_x_mm: f64, max_y_mm: f64) -> Vec<String> {
    let mut c = Vec::new();
    let clamp = |p: [f64; 2]| -> (i64, i64) {
        let x = (p[0] + offset[0]).clamp(0.0, max_x_mm);
        let y = (p[1] + offset[1]).clamp(0.0, max_y_mm);
        (su(y), su(x))
    };
    for path in paths {
        if path.len() < 2 {
            continue;
        }
        for pass in 0..passes.max(1) {
            let (y, x) = clamp(path[0]);
            if pass == 0 {
                c.push(format!("M{y},{x}"));
            }
            for p in &path[1..] {
                let (y, x) = clamp(*p);
                c.push(format!("D{y},{x}"));
            }
        }
    }
    c
}

/// Volta a cabeça para o início ao terminar (a base fica carregada; o usuário descarrega pelo botão).
pub fn trailer_cmds(dev: &DeviceModel) -> Vec<String> {
    if dev.cameo4_line || dev.product == 0x112f {
        vec!["L0".into(), "\\0,0".into(), "M0,0".into(), "J0".into(), "FN0".into(), "TB50,0".into()]
    } else {
        vec!["H".into()]
    }
}

/// Junta comandos com ETX em blocos de até `max` bytes, sem quebrar comandos.
pub fn chunk(cmds: &[String], max: usize) -> Vec<Vec<u8>> {
    let mut out = Vec::new();
    let mut cur: Vec<u8> = Vec::new();
    for cmd in cmds {
        let mut b = cmd.as_bytes().to_vec();
        b.push(ETX);
        if !cur.is_empty() && cur.len() + b.len() > max {
            out.push(std::mem::take(&mut cur));
        }
        cur.extend_from_slice(&b);
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Status {
    Ready,
    Moving,
    Unloaded,
    Other(String),
}

pub fn parse_status(resp: &[u8]) -> Status {
    let body: &[u8] = match resp.last() {
        Some(&ETX) => &resp[..resp.len() - 1],
        _ => resp,
    };
    match body {
        b"0" => Status::Ready,
        b"1" => Status::Moving,
        b"2" => Status::Unloaded,
        _ => Status::Other(String::from_utf8_lossy(body).trim().to_string()),
    }
}

pub fn parse_tools(resp: &[u8]) -> Option<Vec<i32>> {
    let s = String::from_utf8_lossy(resp);
    let s = s.trim_end_matches('\u{3}').trim();
    if s.is_empty() {
        return None;
    }
    let v: Vec<i32> = s.split(',').filter_map(|x| x.trim().parse().ok()).collect();
    if v.is_empty() { None } else { Some(v) }
}

pub fn tool_name(code: i32) -> &'static str {
    match code {
        0 => "vazio",
        1 => "lâmina com catraca",
        2 => "AutoBlade",
        3 => "lâmina de corte profundo",
        4 => "Kraft Blade",
        5 => "lâmina rotativa",
        7 => "caneta",
        _ => "desconhecida",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cameo5() -> &'static DeviceModel {
        find_model(0x0b4d, 0x1140).unwrap()
    }

    #[test]
    fn units_are_twentieth_mm() {
        assert_eq!(su(1.0), 20);
        assert_eq!(su(0.9), 18);
        assert_eq!(su(277.0), 5540);
    }

    #[test]
    fn cameo5_setup_sequence() {
        let s = CutSettings { speed: 8, force: 12, depth: 3, passes: 1, toolholder: 1 };
        let c = setup_cmds(cameo5(), &s, Some(&[2, 0]));
        assert_eq!(
            c,
            vec!["J1", "FX12,1", "TJ0", "!8,1", "FC0,1,1", "FE0,1", "FF1,0,1", "FF1,1,1", "FX12,1", "TJ3", "FC18,1,1", "TF3,1"]
        );
        // lâmina comum (1) no porta 1: não manda profundidade
        let c = setup_cmds(cameo5(), &s, Some(&[1, 0]));
        assert!(!c.iter().any(|x| x.starts_with("TF")));
    }

    #[test]
    fn settings_are_clamped() {
        let s = CutSettings { speed: 99, force: 99, depth: 99, passes: 0, toolholder: 7 }.clamped(cameo5());
        assert_eq!(s, CutSettings { speed: 30, force: 33, depth: 10, passes: 1, toolholder: 2 });
    }

    #[test]
    fn regmark_search_for_a4() {
        let r = RegMarkSearch { origin_x: 10.0, origin_y: 10.0, width: 190.0, length: 277.0, quad: false };
        let c = regmark_cmds(cameo5(), &r);
        assert_eq!(c.last().unwrap(), "TB123,5540,3800,0,0");
        assert_eq!(&c[..6], &["TB50,0", "TB99", "TB52,2", "TB51,400", "TB53,10", "TB55,1"]);
        let alpha = find_model(0x3844, 1).unwrap();
        assert!(regmark_cmds(alpha, &r).last().unwrap().starts_with("TB124,"));
    }

    #[test]
    fn plot_is_y_first_closed_and_offset() {
        let sq = vec![vec![[10.0, 20.0], [30.0, 20.0], [30.0, 40.0], [10.0, 40.0]]];
        let ordered = order_paths(&sq);
        let c = plot_cmds(&ordered, [-10.0, -10.0], 1, 300.0, 300.0);
        assert_eq!(c, vec!["M200,0", "D200,400", "D600,400", "D600,0", "D200,0"]);
        // 2 passadas: um só M
        let c2 = plot_cmds(&ordered, [0.0, 0.0], 2, 300.0, 300.0);
        assert_eq!(c2.iter().filter(|x| x.starts_with('M')).count(), 1);
        assert_eq!(c2.len(), 1 + 4 * 2);
    }

    #[test]
    fn never_sends_negative_coordinates() {
        let p = vec![vec![[-5.0, -5.0], [5.0, -5.0], [5.0, 5.0]]];
        let c = plot_cmds(&p, [0.0, 0.0], 1, 300.0, 300.0);
        assert!(c.iter().all(|x| !x.contains('-')));
    }

    #[test]
    fn ordering_visits_nearest_first() {
        let far = vec![[200.0, 200.0], [210.0, 200.0], [210.0, 210.0]];
        let near = vec![[5.0, 5.0], [15.0, 5.0], [15.0, 15.0]];
        let o = order_paths(&[far.clone(), near.clone()]);
        assert_eq!(o[0][0], [5.0, 5.0]);
        assert_eq!(o[0].first(), o[0].last());
    }

    #[test]
    fn chunks_never_split_commands() {
        let cmds: Vec<String> = (0..500).map(|i| format!("D{i},{i}")).collect();
        let ch = chunk(&cmds, 1024);
        assert!(ch.len() > 1);
        for c in &ch {
            assert!(c.len() <= 1024);
            assert_eq!(*c.last().unwrap(), ETX);
        }
        let total: usize = ch.iter().map(|c| c.len()).sum();
        assert_eq!(total, cmds.iter().map(|c| c.len() + 1).sum::<usize>());
    }

    #[test]
    fn status_parsing() {
        assert_eq!(parse_status(b"0\x03"), Status::Ready);
        assert_eq!(parse_status(b"1\x03"), Status::Moving);
        assert_eq!(parse_status(b"2\x03"), Status::Unloaded);
        assert_eq!(parse_tools(b"2,0\x03"), Some(vec![2, 0]));
    }
}
