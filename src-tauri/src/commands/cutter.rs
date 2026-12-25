//! Comandos do corte direto na Cameo.

use super::{blocking, db_lock, AppState, R};
use crate::cutter::protocol::{tool_name, CutSettings, RegMarkSearch, Status};
use crate::cutter::session::{test_job_at, Job, Progress, Session};
use crate::layout::sticker_contour_mm;
use crate::models::Project;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
pub struct CutterState {
    pub cancel: Arc<AtomicBool>,
    pub busy: Arc<AtomicBool>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CutterDevice {
    pub name: String,
    pub path: Option<String>,
    pub supported: bool,
    pub driver: String,
    pub vid_pid: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CutterInfo {
    pub version: String,
    /// "pronta" | "ocupada" | "sem_base" | texto da máquina
    pub status: String,
    pub tools: Vec<String>,
}

#[tauri::command]
pub async fn cutter_list() -> R<Vec<CutterDevice>> {
    blocking(|| {
        #[cfg(windows)]
        {
            Ok(crate::cutter::usb_windows::list_devices()
                .into_iter()
                .map(|d| CutterDevice { name: d.name, path: d.path, supported: d.supported, driver: d.driver, vid_pid: format!("{:04X}:{:04X}", d.vendor, d.product) })
                .collect())
        }
        #[cfg(not(windows))]
        {
            Ok(Vec::new())
        }
    })
    .await
}

#[cfg(windows)]
fn open(path: &str) -> R<Session<crate::cutter::usb_windows::UsbPrinter>> {
    use crate::cutter::usb_windows::{list_devices, model_for, UsbPrinter};
    let dev = list_devices().into_iter().find(|d| d.path.as_deref() == Some(path)).ok_or("A Cameo foi desconectada. Ligue o cabo e procure de novo.")?;
    let model = model_for(&dev).ok_or("Este modelo de máquina ainda não é suportado pelo corte direto.")?;
    Ok(Session::new(UsbPrinter::open(path)?, model))
}

struct BusyGuard(Arc<AtomicBool>);
impl Drop for BusyGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}
fn take_busy(st: &CutterState) -> R<BusyGuard> {
    if st.busy.swap(true, Ordering::SeqCst) {
        return Err("A máquina já está trabalhando. Espere terminar.".into());
    }
    st.cancel.store(false, Ordering::SeqCst);
    Ok(BusyGuard(st.busy.clone()))
}

#[tauri::command]
pub async fn cutter_info(st: State<'_, CutterState>, path: String) -> R<CutterInfo> {
    let guard = take_busy(&st)?;
    blocking(move || {
        let _g = guard;
        #[cfg(windows)]
        {
            let mut s = open(&path)?;
            s.initialize()?;
            std::thread::sleep(std::time::Duration::from_millis(200));
            let status = match s.status()? {
                Status::Ready => "pronta".to_string(),
                Status::Moving => "ocupada".to_string(),
                Status::Unloaded => "sem_base".to_string(),
                Status::Other(x) => x,
            };
            let version = s.version().unwrap_or_default();
            let tools = s.tools().unwrap_or_default().into_iter().map(|t| tool_name(t).to_string()).collect();
            Ok(CutterInfo { version, status, tools })
        }
        #[cfg(not(windows))]
        {
            let _ = path;
            Err("O corte direto funciona só no Windows.".into())
        }
    })
    .await
}

fn correction(state: &AppState) -> [f64; 2] {
    let db = match db_lock(&state.db) {
        Ok(d) => d,
        Err(_) => return [0.0, 0.0],
    };
    let get = |k: &str| db.get_setting(k).ok().flatten().and_then(|v| v.parse::<f64>().ok()).filter(|v| v.abs() <= 10.0).unwrap_or(0.0);
    [get("cutterOffsetX"), get("cutterOffsetY")]
}

/// Linhas e marcas do projeto, prontas para a máquina.
pub fn job_from_project(project: &Project, settings: CutSettings, use_regmarks: bool, correction: [f64; 2]) -> R<Job> {
    let paths: Vec<Vec<[f64; 2]>> = project.stickers.iter().filter(|s| s.approved && s.contour.len() >= 3).map(|s| sticker_contour_mm(project, s)).collect();
    if paths.is_empty() {
        return Err("Não há adesivos para cortar.".into());
    }
    let sh = &project.sheet;
    let regmarks = if use_regmarks {
        if !sh.reg_marks {
            return Err("Esta folha está sem marcas de registro. Ative “Imprimir pelo Contour Studio” em Mais opções da folha, imprima de novo e corte.".into());
        }
        Some(RegMarkSearch { origin_x: sh.reg_inset_mm, origin_y: sh.reg_inset_mm, width: sh.width_mm - 2.0 * sh.reg_inset_mm, length: sh.height_mm - 2.0 * sh.reg_inset_mm, quad: sh.reg_style != "type1" })
    } else {
        None
    };
    Ok(Job { paths, settings, regmarks, correction, sheet_w: sh.width_mm, sheet_h: sh.height_mm })
}

fn run_job(app: AppHandle, path: String, job: Job, cancel: Arc<AtomicBool>) -> R<()> {
    #[cfg(windows)]
    {
        let mut s = open(&path)?;
        let mut emit = |p: Progress| {
            let _ = app.emit("cutter-progress", p);
        };
        s.run(&job, &mut emit, &cancel)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, path, job, cancel);
        Err("O corte direto funciona só no Windows.".into())
    }
}

#[tauri::command]
pub async fn cutter_cut(app: AppHandle, st: State<'_, CutterState>, state: State<'_, AppState>, path: String, project: Project, settings: CutSettings, use_regmarks: bool) -> R<()> {
    let job = job_from_project(&project, settings, use_regmarks, if use_regmarks { correction(&state) } else { [0.0, 0.0] })?;
    let guard = take_busy(&st)?;
    let cancel = st.cancel.clone();
    blocking(move || {
        let _g = guard;
        run_job(app, path, job, cancel)
    })
    .await
}

#[tauri::command]
pub async fn cutter_test_cut(app: AppHandle, st: State<'_, CutterState>, path: String, settings: CutSettings, slot: Option<u32>) -> R<()> {
    let guard = take_busy(&st)?;
    let cancel = st.cancel.clone();
    blocking(move || {
        let _g = guard;
        run_job(app, path, test_job_at(settings, slot.unwrap_or(0)), cancel)
    })
    .await
}

#[tauri::command]
pub fn cutter_cancel(st: State<'_, CutterState>) -> R<()> {
    st.cancel.store(true, Ordering::SeqCst);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::Sticker;

    #[test]
    fn job_uses_sheet_marks() {
        let mut p = Project::default();
        p.base_mm_per_px = 0.1;
        p.stickers.push(Sticker {
            contour: vec![[0.0, 0.0], [100.0, 0.0], [100.0, 100.0], [0.0, 100.0]],
            center: [50.0, 50.0],
            x: 100.0,
            y: 100.0,
            ..Default::default()
        });
        let j = job_from_project(&p, CutSettings::default(), true, [0.0, 0.0]).unwrap();
        let r = j.regmarks.unwrap();
        assert_eq!((r.origin_x, r.width, r.length), (10.0, 190.0, 277.0));
        // adesivo 10x10 mm centrado em (100,100)
        assert!((j.paths[0][0][0] - 95.0).abs() < 1e-9);
        p.sheet.reg_marks = false;
        assert!(job_from_project(&p, CutSettings::default(), true, [0.0, 0.0]).is_err());
        assert!(job_from_project(&p, CutSettings::default(), false, [0.0, 0.0]).unwrap().regmarks.is_none());
    }
}
