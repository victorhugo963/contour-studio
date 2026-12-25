//! Impressão pela janela de impressão do Windows (com "Preferências" da impressora:
//! qualidade, tipo de papel...) e a folha em tamanho real exato: a imagem é desenhada
//! em milímetros na resolução da impressora, a partir do canto físico do papel.

#![cfg(windows)]

use image::RgbImage;
use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::Storage::Xps::*;
use windows_sys::Win32::System::Memory::*;
use windows_sys::Win32::UI::Controls::Dialogs::*;

/// Impressora e ajustes escolhidos na janela de impressão.
pub struct PrinterChoice {
    driver: Vec<u16>,
    device: Vec<u16>,
    devmode: Vec<u8>,
}

unsafe fn wide_at(base: *const u16, offset: u16) -> Vec<u16> {
    let p = base.add(offset as usize);
    let len = (0..).take_while(|&k| *p.add(k) != 0).count();
    let mut v = std::slice::from_raw_parts(p, len).to_vec();
    v.push(0);
    v
}

/// Mostra a janela de impressão do Windows. `Ok(None)` = o usuário cancelou.
pub fn choose_printer(owner: isize) -> Result<Option<PrinterChoice>, String> {
    unsafe {
        let mut pd: PRINTDLGEXW = std::mem::zeroed();
        pd.lStructSize = std::mem::size_of::<PRINTDLGEXW>() as u32;
        pd.hwndOwner = owner as HWND;
        pd.Flags = PD_NOPAGENUMS | PD_NOSELECTION | PD_NOCURRENTPAGE | PD_USEDEVMODECOPIESANDCOLLATE;
        pd.nCopies = 1;
        pd.nStartPage = START_PAGE_GENERAL;
        let hr = PrintDlgExW(&mut pd);
        let free = |pd: &PRINTDLGEXW| {
            if !pd.hDevMode.is_null() {
                GlobalFree(pd.hDevMode);
            }
            if !pd.hDevNames.is_null() {
                GlobalFree(pd.hDevNames);
            }
        };
        if hr != 0 {
            free(&pd);
            return Err(format!("Não consegui abrir a janela de impressão (código {hr:#x})."));
        }
        if pd.dwResultAction != PD_RESULT_PRINT || pd.hDevNames.is_null() || pd.hDevMode.is_null() {
            free(&pd);
            return Ok(None);
        }
        let names = GlobalLock(pd.hDevNames) as *const DEVNAMES;
        let base = names as *const u16;
        let driver = wide_at(base, (*names).wDriverOffset);
        let device = wide_at(base, (*names).wDeviceOffset);
        GlobalUnlock(pd.hDevNames);
        let dm = GlobalLock(pd.hDevMode) as *const DEVMODEW;
        let size = (*dm).dmSize as usize + (*dm).dmDriverExtra as usize;
        let devmode = std::slice::from_raw_parts(dm as *const u8, size).to_vec();
        GlobalUnlock(pd.hDevMode);
        free(&pd);
        Ok(Some(PrinterChoice { driver, device, devmode }))
    }
}

fn paper_code(w: f64, h: f64) -> Option<i16> {
    let (a, b) = if w < h { (w, h) } else { (h, w) };
    let near = |x: f64, y: f64| (a - x).abs() < 1.5 && (b - y).abs() < 1.5;
    if near(210.0, 297.0) {
        Some(DMPAPER_A4 as i16)
    } else if near(297.0, 420.0) {
        Some(DMPAPER_A3 as i16)
    } else if near(215.9, 279.4) {
        Some(DMPAPER_LETTER as i16)
    } else {
        None
    }
}

/// Resultado da impressão: avisos para mostrar ao usuário.
pub struct PrintReport {
    pub warnings: Vec<String>,
}

/// Imprime `img` (folha inteira) com `w_mm` × `h_mm` exatos.
/// `inset_mm` = distância das marcas de registro até a borda (para avisar se a impressora cortar as marcas).
pub fn print_image(choice: &PrinterChoice, img: &RgbImage, w_mm: f64, h_mm: f64, inset_mm: f64) -> Result<PrintReport, String> {
    print_image_to(choice, img, w_mm, h_mm, inset_mm, None)
}

fn print_image_to(choice: &PrinterChoice, img: &RgbImage, w_mm: f64, h_mm: f64, inset_mm: f64, output: Option<&str>) -> Result<PrintReport, String> {
    let mut warnings = Vec::new();
    unsafe {
        let mut dm = choice.devmode.clone();
        let p = dm.as_mut_ptr() as *mut DEVMODEW;
        (*p).Anonymous1.Anonymous1.dmOrientation = if w_mm > h_mm { DMORIENT_LANDSCAPE as i16 } else { 1 };
        (*p).dmFields |= DM_ORIENTATION;
        if let Some(code) = paper_code(w_mm, h_mm) {
            (*p).Anonymous1.Anonymous1.dmPaperSize = code;
            (*p).dmFields |= DM_PAPERSIZE;
        }
        // 100% sempre: o tamanho é controlado aqui
        (*p).Anonymous1.Anonymous1.dmScale = 100;
        (*p).dmFields |= DM_SCALE;
        (*p).Anonymous1.Anonymous1.dmCopies = 1;

        let hdc = CreateDCW(choice.driver.as_ptr(), choice.device.as_ptr(), null(), p);
        if hdc.is_null() {
            return Err("Não consegui falar com a impressora escolhida.".into());
        }
        let cap = |i: u32| GetDeviceCaps(hdc, i as i32) as f64;
        let (dpix, dpiy) = (cap(LOGPIXELSX), cap(LOGPIXELSY));
        let (offx, offy) = (cap(PHYSICALOFFSETX), cap(PHYSICALOFFSETY));
        let (physw, physh) = (cap(PHYSICALWIDTH), cap(PHYSICALHEIGHT));
        if dpix <= 0.0 || dpiy <= 0.0 {
            DeleteDC(hdc);
            return Err("A impressora não informou a resolução.".into());
        }
        let paper_w = physw / dpix * 25.4;
        let paper_h = physh / dpiy * 25.4;
        if (paper_w - w_mm).abs() > 3.0 || (paper_h - h_mm).abs() > 3.0 {
            warnings.push(format!(
                "O papel da impressora está como {:.0} × {:.0} mm, mas a folha é {:.0} × {:.0} mm. Confira o tamanho do papel nas Preferências da impressora.",
                paper_w, paper_h, w_mm, h_mm
            ));
        }
        let margin_x = offx / dpix * 25.4;
        let margin_y = offy / dpiy * 25.4;
        if margin_x > inset_mm - 0.5 || margin_y > inset_mm - 0.5 {
            warnings.push(format!(
                "Esta impressora não imprime a menos de {:.1} mm da borda, e as marcas de registro estão a {:.1} mm. Elas podem sair cortadas: aumente a “distância da borda” das marcas em Mais opções da folha.",
                margin_x.max(margin_y),
                inset_mm
            ));
        }

        let name: Vec<u16> = "Contour Studio - folha de adesivos".encode_utf16().chain(std::iter::once(0)).collect();
        let out: Option<Vec<u16>> = output.map(|o| o.encode_utf16().chain(std::iter::once(0)).collect());
        let di = DOCINFOW {
            cbSize: std::mem::size_of::<DOCINFOW>() as i32,
            lpszDocName: name.as_ptr(),
            lpszOutput: out.as_ref().map_or(null(), |o| o.as_ptr()),
            lpszDatatype: null(),
            fwType: 0,
        };
        if StartDocW(hdc, &di) <= 0 {
            DeleteDC(hdc);
            return Err("A impressora recusou o trabalho. Ela está ligada e com papel?".into());
        }
        if StartPage(hdc) <= 0 {
            AbortDoc(hdc);
            DeleteDC(hdc);
            return Err("A impressora recusou a página.".into());
        }
        SetStretchBltMode(hdc, HALFTONE);
        SetBrushOrgEx(hdc, 0, 0, null_mut());

        // destino em pixels da impressora: canto do papel = (-offx, -offy)
        let dest_w = (w_mm / 25.4 * dpix).round() as i32;
        let dest_h = (h_mm / 25.4 * dpiy).round() as i32;
        let x0 = -(offx as i32);
        let y0 = -(offy as i32);
        let (iw, ih) = (img.width() as usize, img.height() as usize);
        let stride = (iw * 3 + 3) & !3;
        let strip = 256usize;
        let mut ok = true;
        let mut row = 0usize;
        while row < ih {
            let rows = strip.min(ih - row);
            let mut buf = vec![0u8; stride * rows];
            for r in 0..rows {
                let src = &img.as_raw()[(row + r) * iw * 3..(row + r + 1) * iw * 3];
                let dst = &mut buf[r * stride..r * stride + iw * 3];
                for (d, s) in dst.chunks_exact_mut(3).zip(src.chunks_exact(3)) {
                    d[0] = s[2];
                    d[1] = s[1];
                    d[2] = s[0];
                }
            }
            let mut bmi: BITMAPINFO = std::mem::zeroed();
            bmi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            bmi.bmiHeader.biWidth = iw as i32;
            bmi.bmiHeader.biHeight = -(rows as i32); // de cima para baixo
            bmi.bmiHeader.biPlanes = 1;
            bmi.bmiHeader.biBitCount = 24;
            bmi.bmiHeader.biCompression = BI_RGB;
            let ya = y0 + ((row as f64) * dest_h as f64 / ih as f64).round() as i32;
            let yb = y0 + (((row + rows) as f64) * dest_h as f64 / ih as f64).round() as i32;
            let r = StretchDIBits(hdc, x0, ya, dest_w, yb - ya, 0, 0, iw as i32, rows as i32, buf.as_ptr() as *const _, &bmi, DIB_RGB_COLORS, SRCCOPY);
            if r == 0 {
                ok = false;
                break;
            }
            row += rows;
        }
        if !ok {
            AbortDoc(hdc);
            DeleteDC(hdc);
            return Err("A impressora não aceitou a imagem. Tente de novo ou escolha outra impressora.".into());
        }
        EndPage(hdc);
        EndDoc(hdc);
        DeleteDC(hdc);
    }
    Ok(PrintReport { warnings })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paper_codes() {
        assert_eq!(paper_code(210.0, 297.0), Some(DMPAPER_A4 as i16));
        assert_eq!(paper_code(297.0, 210.0), Some(DMPAPER_A4 as i16));
        assert_eq!(paper_code(297.0, 420.0), Some(DMPAPER_A3 as i16));
        assert_eq!(paper_code(215.9, 279.4), Some(DMPAPER_LETTER as i16));
        assert_eq!(paper_code(150.0, 150.0), None);
    }

    /// Imprime uma folha A4 de verdade no "Microsoft Print to PDF" (sem janela) e confere o PDF.
    #[test]
    #[ignore]
    fn prints_to_pdf() {
        let w = |t: &str| t.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
        let mut dm: DEVMODEW = unsafe { std::mem::zeroed() };
        dm.dmSize = std::mem::size_of::<DEVMODEW>() as u16;
        dm.dmSpecVersion = 0x0401;
        let choice = PrinterChoice {
            driver: w("winspool"),
            device: w("Microsoft Print to PDF"),
            devmode: unsafe { std::slice::from_raw_parts(&dm as *const _ as *const u8, dm.dmSize as usize).to_vec() },
        };
        // 2480x3508 (A4 a 300 dpi): fundo branco com quadrado preto de 5 mm no canto (10,10) mm
        let mut img = RgbImage::from_pixel(2480, 3508, image::Rgb([255, 255, 255]));
        for y in 118..177 {
            for x in 118..177 {
                img.put_pixel(x, y, image::Rgb([0, 0, 0]));
            }
        }
        let out = std::env::temp_dir().join("contour_print_test.pdf");
        let _ = std::fs::remove_file(&out);
        let rep = print_image_to(&choice, &img, 210.0, 297.0, 10.0, Some(out.to_str().unwrap())).unwrap();
        println!("avisos: {:?}", rep.warnings);
        std::thread::sleep(std::time::Duration::from_secs(3));
        let pdf = std::fs::read(&out).expect("PDF não foi gerado");
        let txt = String::from_utf8_lossy(&pdf);
        println!("pdf {} bytes; {}", pdf.len(), out.display());
        assert!(txt.contains("MediaBox [ 0.0 0.0 595.") && txt.contains(" 841.9"), "MediaBox não é A4");
    }
}
