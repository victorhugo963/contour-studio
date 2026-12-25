//! Biblioteca inicial de materiais. As informações são descritivas: não são
//! recomendações de corte. Cada usuário registra os próprios testes.

use super::Db;
use crate::models::Material;

const AVISO_TESTE: &str = "Faça um teste de corte antes da produção.";

pub fn seed_materials(db: &Db) -> Result<(), String> {
    #[rustfmt::skip]
    let items: Vec<(&str, &str, Option<f64>, &str, &str)> = vec![
        // (categoria, nome, gramatura, acabamento, avisos)
        ("Papéis adesivos", "Adesivo fotográfico brilhante", Some(135.0), "Brilhante",
         "Confira se o papel é para jato de tinta ou laser, conforme a sua impressora."),
        ("Papéis adesivos", "Adesivo fotográfico fosco", Some(135.0), "Fosco",
         "Confira se o papel é para jato de tinta ou laser, conforme a sua impressora."),
        ("Papéis adesivos", "Adesivo vinil imprimível", None, "Brilhante",
         "Use vinil próprio para o tipo da sua impressora. A tinta pode precisar de tempo para secar antes do corte."),
        ("Papéis adesivos", "Adesivo transparente", None, "Transparente",
         "Impressoras comuns não imprimem branco: as partes brancas da arte ficarão transparentes."),
        ("Papéis adesivos", "Adesivo holográfico", None, "Holográfico",
         "O efeito aparece através da tinta; cores claras ficam mais translúcidas. A leitura das marcas de registro pode falhar em superfícies muito reflexivas — teste antes."),
        ("Papéis adesivos", "Adesivo comum (papel)", Some(90.0), "Fosco", ""),
        ("Papéis adesivos", "Etiquetas adesivas", None, "Fosco",
         "Folhas com etiquetas pré-cortadas: confira se os adesivos não ficam em cima dos cortes de fábrica."),
        ("Papéis fotográficos", "Fotográfico brilhante 180 g", Some(180.0), "Brilhante",
         "Papel fotográfico não é adesivo: indicado para tags, cartões e topos de bolo."),
        ("Papéis fotográficos", "Fotográfico brilhante 230 g", Some(230.0), "Brilhante",
         "Papel fotográfico não é adesivo. Gramaturas maiores costumam exigir mais força ou mais passadas."),
        ("Papéis fotográficos", "Fotográfico fosco 180 g", Some(180.0), "Fosco",
         "Papel fotográfico não é adesivo."),
        ("Papéis fotográficos", "Fotográfico semibrilho 260 g", Some(260.0), "Semibrilho",
         "Papel fotográfico não é adesivo. Gramaturas maiores costumam exigir mais força ou mais passadas."),
        ("Papéis comuns", "Sulfite 75 g", Some(75.0), "Fosco", "Papel fino: pode rasgar com força alta."),
        ("Papéis comuns", "Offset 120 g", Some(120.0), "Fosco", ""),
        ("Papéis comuns", "Couchê brilho 170 g", Some(170.0), "Brilhante", ""),
        ("Papéis comuns", "Papel cartão 240 g", Some(240.0), "Fosco",
         "Material mais grosso: pode precisar de mais passadas. Confirme se a sua lâmina e a máquina suportam a espessura real."),
        ("Papéis comuns", "Cartolina 180 g", Some(180.0), "Fosco", ""),
        ("Papéis comuns", "Color Plus 180 g", Some(180.0), "Fosco", "Papel colorido: a cor do papel aparece nas áreas brancas da arte."),
        ("Papéis comuns", "Papel para scrapbook 180 g", Some(180.0), "Estampado",
         "Papéis estampados não são indicados para impressão e corte com marcas de registro."),
        ("Papéis comuns", "Papel vegetal 90 g", Some(90.0), "Translúcido",
         "Tinta de jato pode demorar a secar no vegetal; espere secar antes de cortar."),
        ("Papéis comuns", "Papéis especiais (perolado, metalizado, texturizado)", None, "Especial",
         "Superfícies brilhantes ou texturizadas podem atrapalhar a leitura das marcas de registro."),
    ];
    for (cat, name, g, finish, warn) in items {
        let warnings = if warn.is_empty() { AVISO_TESTE.to_string() } else { format!("{warn} {AVISO_TESTE}") };
        db.save_material(&Material {
            id: None,
            name: name.into(),
            category: cat.into(),
            grammage: g,
            thickness_mm: None,
            finish: finish.into(),
            notes: String::new(),
            cut_profile: String::new(),
            warnings,
            builtin: true,
            favorite: false,
            last_used: None,
            test_count: 0,
        })?;
    }
    Ok(())
}
