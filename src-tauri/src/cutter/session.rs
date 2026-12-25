//! Conversa com a máquina: status, versão, ferramentas e execução de um trabalho de corte.

use super::protocol::*;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

/// Canal de bytes com a máquina (USB no Windows; simulado nos testes).
pub trait Transport: Send {
    fn write(&mut self, data: &[u8], timeout_ms: u32) -> Result<(), String>;
    /// Lê o que chegar até `timeout_ms`. Vazio = nada chegou.
    fn read(&mut self, timeout_ms: u32) -> Result<Vec<u8>, String>;
}

pub struct Session<T: Transport> {
    pub t: T,
    pub dev: &'static DeviceModel,
}

/// Etapas mostradas na tela durante o corte.
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub stage: String,
    pub message: String,
    /// 0..1 ou -1 quando indeterminado
    pub fraction: f64,
}

pub struct Job {
    /// linhas em mm, coordenadas da folha (origem no canto superior esquerdo do papel)
    pub paths: Vec<Vec<[f64; 2]>>,
    pub settings: CutSettings,
    /// Some = procurar marcas de registro antes de cortar
    pub regmarks: Option<RegMarkSearch>,
    /// correção fina de alinhamento (mm), somada a todas as coordenadas
    pub correction: [f64; 2],
    pub sheet_w: f64,
    pub sheet_h: f64,
}

impl<T: Transport> Session<T> {
    pub fn new(t: T, dev: &'static DeviceModel) -> Self {
        Session { t, dev }
    }

    fn flush(&mut self) {
        for _ in 0..4 {
            match self.t.read(20) {
                Ok(v) if !v.is_empty() => continue,
                _ => break,
            }
        }
    }

    fn query(&mut self, data: &[u8], timeout_ms: u32) -> Result<Vec<u8>, String> {
        self.flush();
        self.t.write(data, 5000)?;
        // junta pedaços até chegar o ETX
        let start = Instant::now();
        let mut out = Vec::new();
        while start.elapsed() < Duration::from_millis(timeout_ms as u64) {
            let left = timeout_ms.saturating_sub(start.elapsed().as_millis() as u32).max(10);
            let chunk = self.t.read(left)?;
            out.extend_from_slice(&chunk);
            if out.last() == Some(&ETX) {
                break;
            }
        }
        Ok(out)
    }

    pub fn initialize(&mut self) -> Result<(), String> {
        self.t.write(&[ESC, EOT], 5000)
    }

    pub fn status(&mut self) -> Result<Status, String> {
        let r = self.query(&[ESC, ENQ], 5000)?;
        if r.is_empty() {
            return Err("A máquina não respondeu.".into());
        }
        Ok(parse_status(&r))
    }

    pub fn version(&mut self) -> Result<String, String> {
        let r = self.query(b"FG\x03", 10000)?;
        Ok(String::from_utf8_lossy(&r).trim_end_matches('\u{3}').trim().to_string())
    }

    pub fn tools(&mut self) -> Option<Vec<i32>> {
        if !self.dev.cameo4_line {
            return None;
        }
        self.query(&[ESC, NAK], 1500).ok().and_then(|r| parse_tools(&r))
    }

    fn send(&mut self, cmds: &[String]) -> Result<(), String> {
        for c in chunk(cmds, 4096) {
            self.t.write(&c, 10000)?;
        }
        Ok(())
    }

    pub fn wait_ready(&mut self, timeout: Duration, poll: Duration, cancel: &AtomicBool) -> Result<Status, String> {
        let start = Instant::now();
        loop {
            if cancel.load(Ordering::SeqCst) {
                return Err(CANCELED.into());
            }
            let st = self.status()?;
            if st == Status::Ready || st == Status::Unloaded || start.elapsed() >= timeout {
                return Ok(st);
            }
            std::thread::sleep(poll);
        }
    }

    /// Executa o corte. `progress` é chamado a cada etapa; `cancel` interrompe entre blocos.
    pub fn run(&mut self, job: &Job, progress: &mut dyn FnMut(Progress), cancel: &AtomicBool) -> Result<(), String> {
        let p = |stage: &str, message: &str, fraction: f64| Progress { stage: stage.into(), message: message.into(), fraction };

        progress(p("conectando", "Conectando à máquina…", -1.0));
        self.initialize()?;
        std::thread::sleep(Duration::from_millis(200));
        match self.wait_ready(Duration::from_secs(10), Duration::from_millis(300), cancel)? {
            Status::Ready => {}
            Status::Unloaded => return Err("A base de corte não está carregada. Coloque a folha na base e aperte o botão de carregar da Cameo.".into()),
            Status::Moving => return Err("A máquina está ocupada. Espere ela parar e tente de novo.".into()),
            Status::Other(s) => return Err(format!("A máquina respondeu de um jeito inesperado ({s}).")),
        }
        let tools = self.tools();

        let mut cmds = mat_cmds();
        cmds.extend(setup_cmds(self.dev, &job.settings, tools.as_deref()));
        self.send(&cmds)?;

        let mut offset = job.correction;
        if let Some(r) = &job.regmarks {
            let modes = regmark_modes(self.dev, r);
            let mut resp = Vec::new();
            for (k, quad) in modes.iter().enumerate() {
                let msg = if k == 0 {
                    "Procurando as marcas de registro… (pode levar até 40 segundos)"
                } else {
                    "Não achou do primeiro jeito. Procurando as 4 marcas de novo…"
                };
                progress(p("marcas", msg, -1.0));
                self.flush();
                self.send(&regmark_cmds_mode(r, *quad))?;
                resp = self.read_until_etx(40000, cancel)?;
                if resp == REGMARK_OK || cancel.load(Ordering::SeqCst) {
                    break;
                }
            }
            if resp != REGMARK_OK {
                // devolve a cabeça para o início antes de avisar
                let _ = self.send(&trailer_cmds(self.dev));
                return Err(format!(
                    "A Cameo não encontrou as marcas de registro{}. Confira se a folha está reta na base, na posição certa (não de ponta-cabeça), se as marcas dos cantos saíram inteiras e bem pretas na impressão e se não há luz forte sobre a máquina.",
                    if resp.is_empty() { "".to_string() } else { format!(" (resposta: {:?})", String::from_utf8_lossy(&resp).trim()) }
                ));
            }
            offset = [offset[0] - r.origin_x, offset[1] - r.origin_y];
        }

        let ordered = order_paths(&job.paths);
        let plot = plot_cmds(&ordered, offset, job.settings.passes, self.dev.width_mm, 3000.0);
        let chunks = chunk(&plot, 1024);
        let n = chunks.len().max(1);
        for (i, c) in chunks.iter().enumerate() {
            if cancel.load(Ordering::SeqCst) {
                let _ = self.t.write(&[ESC, EOT], 2000);
                let _ = self.send(&trailer_cmds(self.dev));
                return Err(CANCELED.into());
            }
            progress(p("cortando", "Cortando…", i as f64 / n as f64));
            self.t.write(c, 10000)?;
            // espera a máquina digerir o bloco antes do próximo
            self.wait_ready(Duration::from_secs(180), Duration::from_millis(100), cancel)?;
        }
        self.send(&trailer_cmds(self.dev))?;
        let _ = self.wait_ready(Duration::from_secs(30), Duration::from_millis(300), cancel);
        progress(p("pronto", "Corte concluído! Aperte o botão de descarregar da Cameo.", 1.0));
        Ok(())
    }

    fn read_until_etx(&mut self, timeout_ms: u32, cancel: &AtomicBool) -> Result<Vec<u8>, String> {
        let start = Instant::now();
        let mut out = Vec::new();
        while start.elapsed() < Duration::from_millis(timeout_ms as u64) {
            if cancel.load(Ordering::SeqCst) {
                return Err(CANCELED.into());
            }
            out.extend_from_slice(&self.t.read(500)?);
            if out.last() == Some(&ETX) {
                break;
            }
        }
        Ok(out)
    }
}

pub const CANCELED: &str = "Corte cancelado.";

/// Trabalho de teste: quadrado de 15 mm com um triângulo dentro, perto do canto da base.
/// Colunas de testes por linha (20 mm cada): cabe num pedaço A4.
pub const TEST_COLS: u32 = 8;

/// Posição (mm, canto superior esquerdo) do teste número `slot`: um ao lado do outro,
/// linha por linha, para não cortar em cima do teste anterior.
pub fn test_slot_origin(slot: u32) -> (f64, f64) {
    let slot = slot % (TEST_COLS * 13);
    (10.0 + (slot % TEST_COLS) as f64 * 20.0, 10.0 + (slot / TEST_COLS) as f64 * 20.0)
}

pub fn test_job(settings: CutSettings) -> Job {
    test_job_at(settings, 0)
}

pub fn test_job_at(settings: CutSettings, slot: u32) -> Job {
    let (x, y) = test_slot_origin(slot);
    let s = 15.0;
    let square = vec![[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
    let tri = vec![[x + 3.0, y + 3.0], [x + 9.0, y + 3.0], [x + 3.0, y + 9.0]];
    Job { paths: vec![square, tri], settings, regmarks: None, correction: [0.0, 0.0], sheet_w: x + s + 10.0, sheet_h: y + s + 10.0 }
}

#[cfg(test)]
pub mod mock {
    use super::*;
    use std::collections::VecDeque;

    /// Máquina simulada: responde status/versão/ferramentas/marcas e registra tudo que recebeu.
    pub struct MockCutter {
        pub written: Vec<u8>,
        pending: VecDeque<u8>,
        pub status: &'static [u8],
        pub regmark_reply: &'static [u8],
        /// só responde OK à busca de 4 marcas (TB124)
        pub quad_only: bool,
    }

    impl MockCutter {
        pub fn new() -> Self {
            MockCutter { written: Vec::new(), pending: VecDeque::new(), status: b"0\x03", regmark_reply: REGMARK_OK, quad_only: false }
        }
        pub fn commands(&self) -> Vec<String> {
            self.written
                .split(|b| *b == ETX)
                .map(|c| String::from_utf8_lossy(c).to_string())
                .filter(|c| !c.is_empty())
                .collect()
        }
    }

    impl Transport for MockCutter {
        fn write(&mut self, data: &[u8], _t: u32) -> Result<(), String> {
            match data {
                [ESC, ENQ] => self.pending.extend(self.status.iter()),
                [ESC, NAK] => self.pending.extend(b"2,0\x03".iter()),
                [ESC, EOT] => {}
                b"FG\x03" => self.pending.extend(b"CAMEO 5 V1.00\x03".iter()),
                _ => {
                    self.written.extend_from_slice(data);
                    if data.windows(5).any(|w| w == b"TB123") {
                        let r: &[u8] = if self.quad_only { b"    1\x03" } else { self.regmark_reply };
                        self.pending.extend(r.iter());
                    }
                    if data.windows(5).any(|w| w == b"TB124") {
                        self.pending.extend(self.regmark_reply.iter());
                    }
                }
            }
            Ok(())
        }
        fn read(&mut self, _t: u32) -> Result<Vec<u8>, String> {
            // devolve uma resposta por vez (até o ETX)
            let mut out = Vec::new();
            while let Some(b) = self.pending.pop_front() {
                out.push(b);
                if b == ETX {
                    break;
                }
            }
            Ok(out)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::mock::MockCutter;
    use super::*;

    fn cameo5() -> &'static DeviceModel {
        find_model(0x0b4d, 0x1140).unwrap()
    }

    #[test]
    fn version_and_status() {
        let mut s = Session::new(MockCutter::new(), cameo5());
        assert_eq!(s.version().unwrap(), "CAMEO 5 V1.00");
        assert_eq!(s.status().unwrap(), Status::Ready);
        assert_eq!(s.tools(), Some(vec![2, 0]));
    }

    #[test]
    fn full_job_with_regmarks() {
        let mut s = Session::new(MockCutter::new(), cameo5());
        let job = Job {
            paths: vec![vec![[20.0, 30.0], [40.0, 30.0], [40.0, 50.0], [20.0, 50.0]]],
            settings: CutSettings::default(),
            regmarks: Some(RegMarkSearch { origin_x: 10.0, origin_y: 10.0, width: 190.0, length: 277.0, quad: false }),
            correction: [0.0, 0.0],
            sheet_w: 210.0,
            sheet_h: 297.0,
        };
        let mut stages = Vec::new();
        s.run(&job, &mut |p| stages.push(p.stage), &AtomicBool::new(false)).unwrap();
        let c = s.t.commands();
        let idx = |name: &str| c.iter().position(|x| x == name || x.starts_with(name)).unwrap_or_else(|| panic!("{name} ausente: {c:?}"));
        // ordem: base -> ferramenta -> marcas -> corte -> fim
        assert!(idx("TG1") < idx("FX") && idx("FX") < idx("TB123") && idx("TB123") < idx("M") && idx("M") < idx("L0"));
        // coordenadas relativas às marcas: (20-10, 30-10) mm => y=400, x=200
        assert!(c.contains(&"M400,200".to_string()), "{c:?}");
        assert_eq!(stages.first().unwrap(), "conectando");
        assert_eq!(stages.last().unwrap(), "pronto");
    }

    #[test]
    fn regmarks_not_found_is_reported() {
        let mut m = MockCutter::new();
        m.regmark_reply = b"    1\x03";
        let mut s = Session::new(m, cameo5());
        let mut job = test_job(CutSettings::default());
        job.regmarks = Some(RegMarkSearch { origin_x: 10.0, origin_y: 10.0, width: 190.0, length: 277.0, quad: false });
        let err = s.run(&job, &mut |_| {}, &AtomicBool::new(false)).unwrap_err();
        assert!(err.contains("não encontrou as marcas"));
        // não cortou nada
        assert!(!s.t.commands().iter().any(|c| c.starts_with('D')));
    }

    #[test]
    fn falls_back_to_four_mark_search() {
        let mut m = MockCutter::new();
        m.regmark_reply = b"    1\x03";
        m.quad_only = false;
        let mut s = Session::new(m, cameo5());
        let mut job = test_job(CutSettings::default());
        // 4 cantos em L: tenta TB124 e, se falhar, TB123
        job.regmarks = Some(RegMarkSearch { origin_x: 10.0, origin_y: 10.0, width: 190.0, length: 277.0, quad: true });
        let _ = s.run(&job, &mut |_| {}, &AtomicBool::new(false));
        let c = s.t.commands();
        let i4 = c.iter().position(|x| x.starts_with("TB124,")).unwrap();
        let i3 = c.iter().position(|x| x.starts_with("TB123,")).unwrap();
        assert!(i4 < i3);
        // e corta quando a busca de 4 marcas acha
        let mut m = MockCutter::new();
        m.quad_only = true;
        let mut s = Session::new(m, cameo5());
        s.run(&job, &mut |_| {}, &AtomicBool::new(false)).unwrap();
        let c = s.t.commands();
        assert!(!c.iter().any(|x| x.starts_with("TB123,")));
        assert!(c.iter().any(|x| x.starts_with('D')), "cortou depois de achar as 4 marcas");
    }

    #[test]
    fn test_cuts_go_side_by_side() {
        assert_eq!(test_slot_origin(0), (10.0, 10.0));
        assert_eq!(test_slot_origin(1), (30.0, 10.0));
        assert_eq!(test_slot_origin(TEST_COLS), (10.0, 30.0));
        // nunca se sobrepõem
        for a in 0..30 {
            for b in (a + 1)..30 {
                let (pa, pb) = (test_slot_origin(a), test_slot_origin(b));
                assert!((pa.0 - pb.0).abs() >= 20.0 || (pa.1 - pb.1).abs() >= 20.0);
            }
        }
        let j = test_job_at(CutSettings::default(), 3);
        assert_eq!(j.paths[0][0], [70.0, 10.0]);
    }

    #[test]
    fn unloaded_mat_stops_before_cutting() {
        let mut m = MockCutter::new();
        m.status = b"2\x03";
        let mut s = Session::new(m, cameo5());
        let err = s.run(&test_job(CutSettings::default()), &mut |_| {}, &AtomicBool::new(false)).unwrap_err();
        assert!(err.contains("não está carregada"));
        assert!(s.t.commands().is_empty());
    }

    #[test]
    fn cancel_stops_cutting() {
        let mut s = Session::new(MockCutter::new(), cameo5());
        let err = s.run(&test_job(CutSettings::default()), &mut |_| {}, &AtomicBool::new(true)).unwrap_err();
        assert_eq!(err, CANCELED);
        assert!(!s.t.commands().iter().any(|c| c.starts_with('D')));
    }

    #[test]
    fn test_job_cuts_square_and_triangle() {
        let mut s = Session::new(MockCutter::new(), cameo5());
        s.run(&test_job(CutSettings::default()), &mut |_| {}, &AtomicBool::new(false)).unwrap();
        let c = s.t.commands();
        assert_eq!(c.iter().filter(|x| x.starts_with('M') && *x != "M0,0").count(), 2);
        assert!(!c.iter().any(|x| x.starts_with("TB123")));
    }
}
