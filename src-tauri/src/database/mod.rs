//! Banco de dados local (SQLite): materiais, testes de corte, índice de projetos e configurações.

mod seed;

use crate::models::{Material, MaterialTest, ProjectSummary};
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

pub struct Db {
    pub conn: Connection,
}

fn err(e: rusqlite::Error) -> String {
    format!("Erro no banco de dados local: {e}")
}

fn now() -> String {
    chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

impl Db {
    pub fn open(path: &Path) -> Result<Db, String> {
        let conn = Connection::open(path).map_err(err)?;
        Self::init(conn)
    }

    pub fn open_in_memory() -> Result<Db, String> {
        Self::init(Connection::open_in_memory().map_err(err)?)
    }

    fn init(conn: Connection) -> Result<Db, String> {
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS materials (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                grammage REAL,
                thickness_mm REAL,
                finish TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                cut_profile TEXT NOT NULL DEFAULT '',
                warnings TEXT NOT NULL DEFAULT '',
                builtin INTEGER NOT NULL DEFAULT 0,
                favorite INTEGER NOT NULL DEFAULT 0,
                last_used TEXT,
                created_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS material_tests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
                date TEXT NOT NULL,
                result TEXT NOT NULL,
                blade TEXT NOT NULL DEFAULT '',
                force REAL,
                speed REAL,
                passes INTEGER,
                notes TEXT NOT NULL DEFAULT ''
             );
             CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                thumbnail TEXT,
                sticker_count INTEGER NOT NULL DEFAULT 0,
                step INTEGER NOT NULL DEFAULT 1
             );
             CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
             );",
        )
        .map_err(err)?;
        let db = Db { conn };
        if db.get_setting("seeded_v1")?.is_none() {
            seed::seed_materials(&db)?;
            db.set_setting("seeded_v1", "1")?;
        }
        Ok(db)
    }

    // ---------- configurações ----------
    pub fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        self.conn
            .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0))
            .optional()
            .map_err(err)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        self.conn
            .execute("INSERT INTO settings(key, value) VALUES(?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value", params![key, value])
            .map_err(err)?;
        Ok(())
    }

    pub fn all_settings(&self) -> Result<Vec<(String, String)>, String> {
        let mut st = self.conn.prepare("SELECT key, value FROM settings").map_err(err)?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(err)
    }

    // ---------- materiais ----------
    fn row_to_material(r: &rusqlite::Row) -> rusqlite::Result<Material> {
        Ok(Material {
            id: r.get(0)?,
            name: r.get(1)?,
            category: r.get(2)?,
            grammage: r.get(3)?,
            thickness_mm: r.get(4)?,
            finish: r.get(5)?,
            notes: r.get(6)?,
            cut_profile: r.get(7)?,
            warnings: r.get(8)?,
            builtin: r.get::<_, i64>(9)? != 0,
            favorite: r.get::<_, i64>(10)? != 0,
            last_used: r.get(11)?,
            test_count: r.get(12)?,
        })
    }

    const MATERIAL_COLS: &'static str = "m.id, m.name, m.category, m.grammage, m.thickness_mm, m.finish, m.notes, m.cut_profile, m.warnings, m.builtin, m.favorite, m.last_used, (SELECT COUNT(*) FROM material_tests t WHERE t.material_id = m.id)";

    pub fn list_materials(&self) -> Result<Vec<Material>, String> {
        let sql = format!("SELECT {} FROM materials m ORDER BY m.category, m.name", Self::MATERIAL_COLS);
        let mut st = self.conn.prepare(&sql).map_err(err)?;
        let rows = st.query_map([], Self::row_to_material).map_err(err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(err)
    }

    pub fn get_material(&self, id: i64) -> Result<Option<Material>, String> {
        let sql = format!("SELECT {} FROM materials m WHERE m.id = ?1", Self::MATERIAL_COLS);
        self.conn.query_row(&sql, [id], Self::row_to_material).optional().map_err(err)
    }

    pub fn save_material(&self, m: &Material) -> Result<Material, String> {
        if m.name.trim().is_empty() {
            return Err("Dê um nome para o material.".into());
        }
        let id = match m.id {
            Some(id) => {
                self.conn
                    .execute(
                        "UPDATE materials SET name=?1, category=?2, grammage=?3, thickness_mm=?4, finish=?5, notes=?6, cut_profile=?7, warnings=?8, favorite=?9 WHERE id=?10",
                        params![m.name.trim(), m.category, m.grammage, m.thickness_mm, m.finish, m.notes, m.cut_profile, m.warnings, m.favorite as i64, id],
                    )
                    .map_err(err)?;
                id
            }
            None => {
                self.conn
                    .execute(
                        "INSERT INTO materials(name, category, grammage, thickness_mm, finish, notes, cut_profile, warnings, builtin, favorite, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                        params![m.name.trim(), m.category, m.grammage, m.thickness_mm, m.finish, m.notes, m.cut_profile, m.warnings, m.builtin as i64, m.favorite as i64, now()],
                    )
                    .map_err(err)?;
                self.conn.last_insert_rowid()
            }
        };
        self.get_material(id)?.ok_or_else(|| "Material não encontrado.".into())
    }

    pub fn delete_material(&self, id: i64) -> Result<(), String> {
        self.conn.execute("DELETE FROM materials WHERE id = ?1", [id]).map_err(err)?;
        Ok(())
    }

    pub fn duplicate_material(&self, id: i64) -> Result<Material, String> {
        let mut m = self.get_material(id)?.ok_or("Material não encontrado.")?;
        m.id = None;
        m.builtin = false;
        m.name = format!("{} (cópia)", m.name);
        let new = self.save_material(&m)?;
        // copia também os registros de teste
        self.conn
            .execute(
                "INSERT INTO material_tests(material_id, date, result, blade, force, speed, passes, notes) SELECT ?1, date, result, blade, force, speed, passes, notes FROM material_tests WHERE material_id = ?2",
                params![new.id, id],
            )
            .map_err(err)?;
        self.get_material(new.id.unwrap())?.ok_or_else(|| "Material não encontrado.".into())
    }

    pub fn set_favorite(&self, id: i64, fav: bool) -> Result<(), String> {
        self.conn.execute("UPDATE materials SET favorite = ?1 WHERE id = ?2", params![fav as i64, id]).map_err(err)?;
        Ok(())
    }

    pub fn mark_used(&self, id: i64) -> Result<(), String> {
        self.conn.execute("UPDATE materials SET last_used = ?1 WHERE id = ?2", params![now(), id]).map_err(err)?;
        Ok(())
    }

    // ---------- testes de corte ----------
    pub fn list_tests(&self, material_id: i64) -> Result<Vec<MaterialTest>, String> {
        let mut st = self
            .conn
            .prepare("SELECT id, material_id, date, result, blade, force, speed, passes, notes FROM material_tests WHERE material_id = ?1 ORDER BY date DESC, id DESC")
            .map_err(err)?;
        let rows = st
            .query_map([material_id], |r| {
                Ok(MaterialTest {
                    id: r.get(0)?,
                    material_id: r.get(1)?,
                    date: r.get(2)?,
                    result: r.get(3)?,
                    blade: r.get(4)?,
                    force: r.get(5)?,
                    speed: r.get(6)?,
                    passes: r.get(7)?,
                    notes: r.get(8)?,
                })
            })
            .map_err(err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(err)
    }

    pub fn save_test(&self, t: &MaterialTest) -> Result<(), String> {
        let date = if t.date.is_empty() { now() } else { t.date.clone() };
        match t.id {
            Some(id) => self
                .conn
                .execute(
                    "UPDATE material_tests SET date=?1, result=?2, blade=?3, force=?4, speed=?5, passes=?6, notes=?7 WHERE id=?8",
                    params![date, t.result, t.blade, t.force, t.speed, t.passes, t.notes, id],
                )
                .map_err(err)?,
            None => self
                .conn
                .execute(
                    "INSERT INTO material_tests(material_id, date, result, blade, force, speed, passes, notes) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                    params![t.material_id, date, t.result, t.blade, t.force, t.speed, t.passes, t.notes],
                )
                .map_err(err)?,
        };
        Ok(())
    }

    pub fn delete_test(&self, id: i64) -> Result<(), String> {
        self.conn.execute("DELETE FROM material_tests WHERE id = ?1", [id]).map_err(err)?;
        Ok(())
    }

    // ---------- índice de projetos ----------
    pub fn upsert_project(&self, p: &ProjectSummary) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO projects(id, name, created_at, updated_at, thumbnail, sticker_count, step) VALUES(?1,?2,?3,?4,?5,?6,?7)
                 ON CONFLICT(id) DO UPDATE SET name=excluded.name, updated_at=excluded.updated_at, thumbnail=excluded.thumbnail, sticker_count=excluded.sticker_count, step=excluded.step",
                params![p.id, p.name, p.created_at, p.updated_at, p.thumbnail, p.sticker_count, p.step],
            )
            .map_err(err)?;
        Ok(())
    }

    pub fn list_projects(&self) -> Result<Vec<ProjectSummary>, String> {
        let mut st = self
            .conn
            .prepare("SELECT id, name, created_at, updated_at, thumbnail, sticker_count, step FROM projects ORDER BY updated_at DESC")
            .map_err(err)?;
        let rows = st
            .query_map([], |r| {
                Ok(ProjectSummary {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    created_at: r.get(2)?,
                    updated_at: r.get(3)?,
                    thumbnail: r.get(4)?,
                    sticker_count: r.get(5)?,
                    step: r.get(6)?,
                })
            })
            .map_err(err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(err)
    }

    pub fn delete_project(&self, id: &str) -> Result<(), String> {
        self.conn.execute("DELETE FROM projects WHERE id = ?1", [id]).map_err(err)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seeds_builtin_library() {
        let db = Db::open_in_memory().unwrap();
        let list = db.list_materials().unwrap();
        assert!(list.len() >= 20);
        let cats: std::collections::HashSet<_> = list.iter().map(|m| m.category.clone()).collect();
        assert!(cats.contains("Papéis adesivos"));
        assert!(cats.contains("Papéis fotográficos"));
        assert!(cats.contains("Papéis comuns"));
    }

    #[test]
    fn custom_material_crud_and_tests() {
        let db = Db::open_in_memory().unwrap();
        let m = db
            .save_material(&Material {
                name: "Kraft adesivo da loja X".into(),
                category: "Materiais personalizados".into(),
                grammage: Some(120.0),
                thickness_mm: None,
                finish: "Fosco".into(),
                cut_profile: "Papel adesivo".into(),
                ..Default::default()
            })
            .unwrap();
        let id = m.id.unwrap();
        db.save_test(&MaterialTest { material_id: id, result: "bom".into(), blade: "AutoBlade 3".into(), force: Some(14.0), speed: Some(5.0), passes: Some(1), ..Default::default() }).unwrap();
        assert_eq!(db.get_material(id).unwrap().unwrap().test_count, 1);
        db.set_favorite(id, true).unwrap();
        db.mark_used(id).unwrap();
        let dup = db.duplicate_material(id).unwrap();
        assert_eq!(dup.test_count, 1);
        assert!(dup.name.contains("cópia"));
        let mut edited = db.get_material(id).unwrap().unwrap();
        assert!(edited.favorite && edited.last_used.is_some());
        edited.name = "Kraft editado".into();
        db.save_material(&edited).unwrap();
        assert_eq!(db.get_material(id).unwrap().unwrap().name, "Kraft editado");
        db.delete_material(id).unwrap();
        assert!(db.get_material(id).unwrap().is_none());
        assert!(db.list_tests(id).unwrap().is_empty());
    }

    #[test]
    fn data_persists_on_disk() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("dados.db");
        {
            let db = Db::open(&path).unwrap();
            db.set_setting("defaultBorder", "grossa").unwrap();
            db.save_material(&Material { name: "Meu papel".into(), category: "Materiais personalizados".into(), ..Default::default() }).unwrap();
        }
        let db = Db::open(&path).unwrap();
        assert_eq!(db.get_setting("defaultBorder").unwrap().as_deref(), Some("grossa"));
        assert!(db.list_materials().unwrap().iter().any(|m| m.name == "Meu papel"));
        // reabrir não duplica a biblioteca padrão
        let n = db.list_materials().unwrap().iter().filter(|m| m.builtin).count();
        let db2 = Db::open(&path).unwrap();
        assert_eq!(db2.list_materials().unwrap().iter().filter(|m| m.builtin).count(), n);
    }
}
