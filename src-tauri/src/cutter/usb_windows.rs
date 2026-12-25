//! Comunicação USB com a Cameo no Windows, pelo driver de impressora USB do próprio
//! Windows (usbprint). Não troca driver nenhum: o Silhouette Studio continua funcionando
//! (só não dá para os dois usarem a máquina ao mesmo tempo).

use super::protocol::{find_model, DeviceModel, VENDOR_ALPHA, VENDOR_GRAPHTEC};
use super::session::Transport;
use std::ffi::c_void;
use std::ptr::{null, null_mut};
use windows_sys::core::GUID;
use windows_sys::Win32::Devices::DeviceAndDriverInstallation::*;
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Storage::FileSystem::*;
use windows_sys::Win32::System::Threading::*;
use windows_sys::Win32::System::IO::*;

/// Interface de dispositivo das impressoras USB (GUID_DEVINTERFACE_USBPRINT).
const GUID_USBPRINT: GUID = GUID { data1: 0x28d78fad, data2: 0x5a12, data3: 0x11d1, data4: [0xae, 0x5b, 0x00, 0x00, 0xf8, 0x03, 0xa8, 0xc2] };

/// Máquina encontrada no Windows.
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundDevice {
    pub name: String,
    pub vendor: u16,
    pub product: u16,
    /// modelo conhecido pelo programa
    pub supported: bool,
    /// caminho para abrir pelo driver de impressora USB (None = sem canal de comunicação)
    pub path: Option<String>,
    /// descrição e serviço do driver que o Windows usa (diagnóstico)
    pub driver: String,
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Extrai VID/PID de textos como "USB\VID_0B4D&PID_1140&..." ou "\\?\usb#vid_0b4d&pid_1140#...".
pub fn parse_vid_pid(s: &str) -> Option<(u16, u16)> {
    let u = s.to_ascii_uppercase();
    let v = u.find("VID_")?;
    let p = u.find("PID_")?;
    let vid = u16::from_str_radix(u.get(v + 4..v + 8)?, 16).ok()?;
    let pid = u16::from_str_radix(u.get(p + 4..p + 8)?, 16).ok()?;
    Some((vid, pid))
}

fn is_silhouette_vendor(v: u16) -> bool {
    v == VENDOR_GRAPHTEC || v == VENDOR_ALPHA
}

unsafe fn registry_string(set: HDEVINFO, info: &mut SP_DEVINFO_DATA, prop: u32) -> String {
    let mut buf = vec![0u16; 2048];
    let mut ty = 0u32;
    let ok = SetupDiGetDeviceRegistryPropertyW(set, info, prop, &mut ty, buf.as_mut_ptr() as *mut u8, (buf.len() * 2) as u32, null_mut());
    if ok == 0 {
        return String::new();
    }
    // REG_MULTI_SZ: troca os zeros intermediários por ';'
    let end = buf.windows(2).position(|w| w == [0, 0]).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..end]).replace('\0', ";")
}

/// Caminhos das interfaces de impressora USB de máquinas Silhouette.
unsafe fn usbprint_paths() -> Vec<(u16, u16, String)> {
    let mut out = Vec::new();
    let set = SetupDiGetClassDevsW(&GUID_USBPRINT, null(), null_mut(), DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
    if set as isize == INVALID_HANDLE_VALUE as isize {
        return out;
    }
    let mut i = 0u32;
    loop {
        let mut data: SP_DEVICE_INTERFACE_DATA = std::mem::zeroed();
        data.cbSize = std::mem::size_of::<SP_DEVICE_INTERFACE_DATA>() as u32;
        if SetupDiEnumDeviceInterfaces(set, null(), &GUID_USBPRINT, i, &mut data) == 0 {
            break;
        }
        i += 1;
        let mut needed = 0u32;
        SetupDiGetDeviceInterfaceDetailW(set, &data, null_mut(), 0, &mut needed, null_mut());
        if needed == 0 {
            continue;
        }
        let mut buf = vec![0u64; (needed as usize).div_ceil(8) + 1];
        let detail = buf.as_mut_ptr() as *mut SP_DEVICE_INTERFACE_DETAIL_DATA_W;
        (*detail).cbSize = std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>() as u32;
        if SetupDiGetDeviceInterfaceDetailW(set, &data, detail, needed, null_mut(), null_mut()) == 0 {
            continue;
        }
        let path_ptr = std::ptr::addr_of!((*detail).DevicePath) as *const u16;
        let len = (0..).take_while(|&k| *path_ptr.add(k) != 0).count();
        let path = String::from_utf16_lossy(std::slice::from_raw_parts(path_ptr, len));
        if let Some((v, p)) = parse_vid_pid(&path) {
            if is_silhouette_vendor(v) {
                out.push((v, p, path));
            }
        }
    }
    SetupDiDestroyDeviceInfoList(set);
    out
}

/// Todos os aparelhos Silhouette ligados, com o driver em uso (para diagnóstico).
unsafe fn all_silhouette_devices() -> Vec<(u16, u16, String, String)> {
    let mut out = Vec::new();
    let set = SetupDiGetClassDevsW(null(), null(), null_mut(), DIGCF_ALLCLASSES | DIGCF_PRESENT);
    if set as isize == INVALID_HANDLE_VALUE as isize {
        return out;
    }
    let mut i = 0u32;
    loop {
        let mut info: SP_DEVINFO_DATA = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SP_DEVINFO_DATA>() as u32;
        if SetupDiEnumDeviceInfo(set, i, &mut info) == 0 {
            break;
        }
        i += 1;
        let hw = registry_string(set, &mut info, SPDRP_HARDWAREID);
        let Some((v, p)) = parse_vid_pid(&hw) else { continue };
        if !is_silhouette_vendor(v) {
            continue;
        }
        let mut name = registry_string(set, &mut info, SPDRP_FRIENDLYNAME);
        if name.is_empty() {
            name = registry_string(set, &mut info, SPDRP_DEVICEDESC);
        }
        let service = registry_string(set, &mut info, SPDRP_SERVICE);
        out.push((v, p, name, service));
    }
    SetupDiDestroyDeviceInfoList(set);
    out
}

/// Procura máquinas Silhouette ligadas no USB.
pub fn list_devices() -> Vec<FoundDevice> {
    let (paths, all) = unsafe { (usbprint_paths(), all_silhouette_devices()) };
    let mut out: Vec<FoundDevice> = Vec::new();
    for (v, p, path) in &paths {
        let model = find_model(*v, *p);
        let drv = all.iter().filter(|d| d.0 == *v && d.1 == *p).map(|d| format!("{} [{}]", d.2, d.3)).collect::<Vec<_>>().join("; ");
        out.push(FoundDevice {
            name: model.map(|m| m.name.to_string()).unwrap_or_else(|| format!("Silhouette (modelo {:04X})", p)),
            vendor: *v,
            product: *p,
            supported: model.is_some(),
            path: Some(path.clone()),
            driver: drv,
        });
    }
    // aparelhos sem a interface de impressora (driver diferente): mostra para diagnóstico
    for (v, p, name, service) in &all {
        if out.iter().any(|d| d.vendor == *v && d.product == *p) {
            continue;
        }
        // um aparelho USB composto aparece várias vezes; mostra uma só
        if out.iter().any(|d| d.vendor == *v && d.product == *p && d.path.is_none()) {
            continue;
        }
        let model = find_model(*v, *p);
        out.push(FoundDevice {
            name: model.map(|m| m.name.to_string()).unwrap_or_else(|| if name.is_empty() { format!("Silhouette (modelo {:04X})", p) } else { name.clone() }),
            vendor: *v,
            product: *p,
            supported: model.is_some(),
            path: None,
            driver: format!("{name} [{service}]"),
        });
    }
    out
}

pub struct UsbPrinter {
    handle: HANDLE,
    event: HANDLE,
}

unsafe impl Send for UsbPrinter {}

impl UsbPrinter {
    pub fn open(path: &str) -> Result<Self, String> {
        let w = wide(path);
        unsafe {
            let handle = CreateFileW(
                w.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                null(),
                OPEN_EXISTING,
                FILE_FLAG_OVERLAPPED,
                null_mut(),
            );
            if handle == INVALID_HANDLE_VALUE {
                let e = GetLastError();
                return Err(match e {
                    ERROR_ACCESS_DENIED | ERROR_SHARING_VIOLATION => {
                        "A Cameo está sendo usada por outro programa. Feche o Silhouette Studio e tente de novo.".into()
                    }
                    _ => format!("Não consegui abrir a conexão com a Cameo (erro {e})."),
                });
            }
            let event = CreateEventW(null(), 1, 0, null());
            if event.is_null() {
                CloseHandle(handle);
                return Err("Falha interna ao preparar a conexão.".into());
            }
            Ok(UsbPrinter { handle, event })
        }
    }

    /// Executa uma operação assíncrona e espera até `timeout_ms`.
    unsafe fn overlapped_io(&mut self, write: bool, buf: *mut c_void, len: u32, timeout_ms: u32) -> Result<u32, String> {
        let mut ov: OVERLAPPED = std::mem::zeroed();
        ov.hEvent = self.event;
        ResetEvent(self.event);
        let mut done = 0u32;
        let ok = if write {
            WriteFile(self.handle, buf as *const u8, len, &mut done, &mut ov)
        } else {
            ReadFile(self.handle, buf as *mut u8, len, &mut done, &mut ov)
        };
        if ok != 0 {
            return Ok(done);
        }
        let e = GetLastError();
        if e != ERROR_IO_PENDING {
            return Err(format!("A conexão com a Cameo falhou (erro {e}). Confira o cabo USB."));
        }
        let w = WaitForSingleObject(self.event, timeout_ms);
        if w != WAIT_OBJECT_0 {
            CancelIoEx(self.handle, &ov);
        }
        let mut n = 0u32;
        if GetOverlappedResult(self.handle, &ov, &mut n, 1) == 0 {
            let e = GetLastError();
            if e == ERROR_OPERATION_ABORTED {
                return Ok(0); // tempo esgotado
            }
            return Err(format!("A conexão com a Cameo falhou (erro {e}). Confira o cabo USB."));
        }
        Ok(n)
    }
}

impl Transport for UsbPrinter {
    fn write(&mut self, data: &[u8], timeout_ms: u32) -> Result<(), String> {
        let mut sent = 0usize;
        let mut zero_tries = 0;
        while sent < data.len() {
            let part = &data[sent..(sent + 4096).min(data.len())];
            let mut tmp = part.to_vec();
            let n = unsafe { self.overlapped_io(true, tmp.as_mut_ptr() as *mut c_void, tmp.len() as u32, timeout_ms)? };
            if n == 0 {
                zero_tries += 1;
                if zero_tries > 5 {
                    return Err("A Cameo não está recebendo os dados. Ela está ligada?".into());
                }
                std::thread::sleep(std::time::Duration::from_secs(1));
                continue;
            }
            sent += n as usize;
        }
        Ok(())
    }

    fn read(&mut self, timeout_ms: u32) -> Result<Vec<u8>, String> {
        let mut buf = vec![0u8; 512];
        let n = unsafe { self.overlapped_io(false, buf.as_mut_ptr() as *mut c_void, buf.len() as u32, timeout_ms)? };
        buf.truncate(n as usize);
        Ok(buf)
    }
}

impl Drop for UsbPrinter {
    fn drop(&mut self) {
        unsafe {
            CancelIoEx(self.handle, null());
            CloseHandle(self.handle);
            CloseHandle(self.event);
        }
    }
}

pub fn model_for(d: &FoundDevice) -> Option<&'static DeviceModel> {
    find_model(d.vendor, d.product)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vid_pid_from_paths() {
        assert_eq!(parse_vid_pid(r"\\?\usb#vid_0b4d&pid_1140#123#{28d78fad-5a12-11d1-ae5b-0000f803a8c2}"), Some((0x0b4d, 0x1140)));
        assert_eq!(parse_vid_pid("USB\\VID_3844&PID_0001&REV_0100"), Some((0x3844, 0x0001)));
        assert_eq!(parse_vid_pid("PCI\\VEN_8086"), None);
    }

    #[test]
    fn listing_does_not_crash_without_machine() {
        // sem Cameo ligada deve só devolver lista (provavelmente vazia)
        let _ = list_devices();
    }
}
