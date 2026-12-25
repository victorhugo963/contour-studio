//! Estruturas de dados compartilhadas com o frontend (JSON em camelCase).

use serde::{Deserialize, Serialize};

pub type Pt = [f64; 2];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum BackgroundMode {
    Transparent,
    Solid,
    Complex,
}

impl Default for BackgroundMode {
    fn default() -> Self {
        BackgroundMode::Solid
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SourceImage {
    /// Arquivo da imagem original copiada para o projeto (nunca é alterada).
    pub file: String,
    pub original_name: String,
    pub width: u32,
    pub height: u32,
    /// Resolução de trabalho usada na detecção (máx. 3000 px no maior lado).
    pub work_width: u32,
    pub work_height: u32,
    /// pixels originais por pixel de trabalho
    pub work_scale: f64,
    pub mode: BackgroundMode,
    pub bg_color: [u8; 3],
    pub thumbnail: String,
    pub analyzed: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum CutShape {
    Contour,
    Rect,
    Rounded,
    Circle,
}

impl Default for CutShape {
    fn default() -> Self {
        CutShape::Contour
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Sticker {
    pub id: String,
    pub name: String,
    /// incrementa a cada mudança de máscara (evita cache de imagem antiga)
    pub rev: u32,
    /// origem e tamanho da máscara (pixels de trabalho)
    pub mask_origin: [i64; 2],
    pub mask_size: [u32; 2],
    pub mask_file: String,
    /// recorte da arte em resolução original; posicionado em pixels de trabalho
    pub cutout_file: String,
    pub cutout_origin: [f64; 2],
    pub cutout_size: [f64; 2],
    /// linha de corte em pixels de trabalho (coordenadas absolutas da imagem)
    pub contour: Vec<Pt>,
    /// centro de referência (centro da caixa da máscara) em pixels de trabalho
    pub center: Pt,
    pub has_white_border: bool,
    pub use_existing_border: bool,
    pub offset_mm: f64,
    /// 0 = nenhuma, 1 = leve, 2 = média, 3 = forte
    pub smoothing: u8,
    pub shape: CutShape,
    /// multiplicador do tamanho base do projeto
    pub scale: f64,
    pub rotation: f64,
    /// centro na folha (mm)
    pub x: f64,
    pub y: f64,
    pub approved: bool,
    pub warning: Option<String>,
}

impl Default for Sticker {
    fn default() -> Self {
        Sticker {
            id: String::new(),
            name: String::new(),
            rev: 0,
            mask_origin: [0, 0],
            mask_size: [0, 0],
            mask_file: String::new(),
            cutout_file: String::new(),
            cutout_origin: [0.0, 0.0],
            cutout_size: [0.0, 0.0],
            contour: Vec::new(),
            center: [0.0, 0.0],
            has_white_border: false,
            use_existing_border: false,
            offset_mm: 3.0,
            smoothing: 2,
            shape: CutShape::Contour,
            scale: 1.0,
            rotation: 0.0,
            x: 0.0,
            y: 0.0,
            approved: true,
            warning: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Sheet {
    /// "A4" | "A3" | "Carta" | "Personalizado"
    pub format: String,
    pub width_mm: f64,
    pub height_mm: f64,
    /// "retrato" | "paisagem"
    pub orientation: String,
    pub margin_mm: f64,
    pub spacing_mm: f64,
    pub allow_rotation: bool,
    /// imprimir as marcas de registro pelo Contour Studio (impressão direta)
    pub reg_marks: bool,
    /// comprimento das linhas em L (mm) — deve ser igual ao do Silhouette Studio
    pub reg_length_mm: f64,
    /// distância da borda do papel até as marcas (mm)
    pub reg_inset_mm: f64,
    /// espessura das linhas (mm)
    pub reg_thickness_mm: f64,
    /// "quad" = 4 cantos em L (Cameo 5); "type1" = quadrado + 2 L (modelo antigo)
    pub reg_style: String,
}

impl Default for Sheet {
    fn default() -> Self {
        Sheet {
            format: "A4".into(),
            width_mm: 210.0,
            height_mm: 297.0,
            orientation: "retrato".into(),
            margin_mm: 20.0,
            spacing_mm: 4.0,
            allow_rotation: true,
            reg_marks: true,
            reg_length_mm: 20.0,
            reg_inset_mm: 10.0,
            reg_thickness_mm: 0.5,
            reg_style: "quad".into(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub version: u32,
    pub created_at: String,
    pub updated_at: String,
    pub source: SourceImage,
    /// milímetros por pixel de trabalho (tamanho base dos adesivos)
    pub base_mm_per_px: f64,
    pub stickers: Vec<Sticker>,
    pub sheet: Sheet,
    pub material_id: Option<i64>,
    /// "kiss" (meio-corte) | "die" (corte completo)
    pub cut_type: String,
    /// "fina" | "media" | "grossa" | "personalizada"
    pub border_preset: String,
    pub border_color: String,
    pub step: u8,
    pub last_export: Option<String>,
}

impl Default for Project {
    fn default() -> Self {
        Project {
            id: String::new(),
            name: "Meu projeto".into(),
            version: 1,
            created_at: String::new(),
            updated_at: String::new(),
            source: SourceImage::default(),
            base_mm_per_px: 0.1,
            stickers: Vec::new(),
            sheet: Sheet::default(),
            material_id: None,
            cut_type: "kiss".into(),
            border_preset: "media".into(),
            border_color: "#ffffff".into(),
            step: 1,
            last_export: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    pub thumbnail: Option<String>,
    pub sticker_count: i64,
    pub step: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Material {
    pub id: Option<i64>,
    pub name: String,
    pub category: String,
    pub grammage: Option<f64>,
    pub thickness_mm: Option<f64>,
    pub finish: String,
    pub notes: String,
    pub cut_profile: String,
    pub warnings: String,
    pub builtin: bool,
    pub favorite: bool,
    pub last_used: Option<String>,
    pub test_count: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct MaterialTest {
    pub id: Option<i64>,
    pub material_id: i64,
    pub date: String,
    /// "bom" | "ajustar" | "ruim"
    pub result: String,
    pub blade: String,
    pub force: Option<f64>,
    pub speed: Option<f64>,
    pub passes: Option<i64>,
    pub notes: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub folder: String,
    pub files: Vec<String>,
    pub sticker_count: usize,
    pub sheet_width_mm: f64,
    pub sheet_height_mm: f64,
    /// caixa das linhas de corte na folha: x, y, largura, altura (mm, origem no canto superior esquerdo)
    pub cut_bounds: [f64; 4],
    pub preview_file: String,
    /// folha com marcas de registro para imprimir pelo Contour Studio (na pasta do projeto)
    pub print_file: Option<String>,
    pub material_name: Option<String>,
    pub warnings: Vec<String>,
}
