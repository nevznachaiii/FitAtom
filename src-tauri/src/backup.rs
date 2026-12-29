use crate::db::{self, Result};
use chrono::{DateTime, Local};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct BackupItem {
    pub name: String,
    pub path: String,
    pub created: String,
    pub size: u64,
    pub safety: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct BackupState {
    pub folder: String,
    pub demo: bool,
    pub items: Vec<BackupItem>,
}

pub fn prefix_for(demo: bool) -> &'static str {
    if demo {
        "demo"
    } else {
        "center"
    }
}

pub fn db_filename(demo: bool) -> &'static str {
    if demo {
        "demo.sqlite3"
    } else {
        "center.sqlite3"
    }
}

fn validate_backup_name(name: &str, prefix: &str) -> Result<()> {
    let mut parts = Path::new(name).components();
    let single = matches!(parts.next(), Some(Component::Normal(_))) && parts.next().is_none();
    let expected_prefix = format!("{prefix}-");
    if !single
        || name.contains('/')
        || name.contains('\\')
        || !name.starts_with(&expected_prefix)
        || !name.ends_with(".sqlite3")
    {
        return Err("Недопустимое имя файла резервной копии".into());
    }
    Ok(())
}

fn unique_backup_path(dir: &Path, prefix: &str, safety: bool) -> PathBuf {
    let stamp = Local::now().format("%Y%m%d-%H%M%S-%3f");
    let stem = if safety {
        format!("{prefix}-before-restore-{stamp}")
    } else {
        format!("{prefix}-{stamp}")
    };
    let mut candidate = dir.join(format!("{stem}.sqlite3"));
    let mut n = 1u32;
    while candidate.exists() {
        candidate = dir.join(format!("{stem}-{n}.sqlite3"));
        n += 1;
    }
    candidate
}

pub fn verify_backup(path: &Path) -> Result<()> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let mut stmt = conn.prepare("PRAGMA integrity_check")?;
    let mut rows = stmt.query([])?;
    let first: String = rows
        .next()?
        .ok_or("Не удалось проверить целостность копии")?
        .get(0)?;
    if first != "ok" || rows.next()?.is_some() {
        return Err(format!("Файл копии повреждён: {first}").into());
    }
    let has_meta: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='meta')",
        [],
        |r| r.get(0),
    )?;
    if !has_meta {
        return Err("Файл не является резервной копией FitAtom".into());
    }
    let _rev: i64 = conn
        .query_row("SELECT revision FROM meta WHERE id=1", [], |r| r.get(0))
        .map_err(|_| "В копии отсутствует служебная запись базы")?;
    Ok(())
}

fn vacuum_into(src: &Path, dest: &Path) -> Result<()> {
    let conn = Connection::open(src)?;
    let dest_str = dest
        .to_str()
        .ok_or("Не удалось сформировать путь для копии")?;
    conn.execute("VACUUM INTO ?1", [dest_str])?;
    Ok(())
}

fn format_modified(path: &Path) -> (u128, String) {
    let modified = fs::metadata(path)
        .and_then(|m| m.modified())
        .ok();
    let sort_key = modified
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let formatted = modified
        .map(|t| {
            let dt: DateTime<Local> = t.into();
            dt.format("%Y-%m-%dT%H:%M:%S").to_string()
        })
        .unwrap_or_default();
    (sort_key, formatted)
}

pub fn list(backup_dir: &Path, demo: bool) -> Result<BackupState> {
    fs::create_dir_all(backup_dir)?;
    let prefix = format!("{}-", prefix_for(demo));
    let mut rows: Vec<(u128, BackupItem)> = Vec::new();
    for entry in fs::read_dir(backup_dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if !name.starts_with(&prefix) || !name.ends_with(".sqlite3") {
            continue;
        }
        let size = entry.metadata()?.len();
        let (sort_key, created) = format_modified(&path);
        let safety = name.contains("-before-restore-");
        rows.push((
            sort_key,
            BackupItem {
                name: name.to_owned(),
                path: path.display().to_string(),
                created,
                size,
                safety,
            },
        ));
    }
    rows.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.name.cmp(&a.1.name)));
    Ok(BackupState {
        folder: backup_dir.display().to_string(),
        demo,
        items: rows.into_iter().map(|(_, item)| item).collect(),
    })
}

pub fn create(db_dir: &Path, backup_dir: &Path, demo: bool, safety: bool) -> Result<(BackupItem, BackupState)> {
    fs::create_dir_all(db_dir)?;
    fs::create_dir_all(backup_dir)?;
    let db_path = db_dir.join(db_filename(demo));
    // Ensure the database file is initialized before creating a snapshot.
    {
        let mut conn = Connection::open(&db_path)?;
        db::run(&mut conn, demo, None, None)?;
    }
    let dest = unique_backup_path(backup_dir, prefix_for(demo), safety);
    if let Err(e) = vacuum_into(&db_path, &dest).and_then(|()| verify_backup(&dest)) {
        let _ = fs::remove_file(&dest);
        return Err(e);
    }
    let size = fs::metadata(&dest)?.len();
    let (_, created) = format_modified(&dest);
    let name = dest
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or("Некорректное имя файла копии")?
        .to_owned();
    let item = BackupItem {
        name,
        path: dest.display().to_string(),
        created,
        size,
        safety,
    };
    let state = list(backup_dir, demo)?;
    Ok((item, state))
}

pub fn restore(db_dir: &Path, backup_dir: &Path, demo: bool, name: &str) -> Result<(Value, BackupState)> {
    let prefix = prefix_for(demo);
    validate_backup_name(name, prefix)?;
    fs::create_dir_all(db_dir)?;
    fs::create_dir_all(backup_dir)?;
    let src = backup_dir.join(name);
    if !src.is_file() {
        return Err("Выбранная копия не найдена".into());
    }
    verify_backup(&src)?;

    let db_path = db_dir.join(db_filename(demo));
    if db_path.is_file() {
        // Save a safety copy of the current state before replacing it.
        create(db_dir, backup_dir, demo, true)?;
    }

    let temp_name = format!(
        ".restore-{}-{}.sqlite3",
        std::process::id(),
        Local::now().format("%Y%m%d%H%M%S%3f")
    );
    let temp_path = db_dir.join(temp_name);
    if let Err(e) = vacuum_into(&src, &temp_path).and_then(|()| verify_backup(&temp_path)) {
        let _ = fs::remove_file(&temp_path);
        return Err(e);
    }

    for suffix in ["-wal", "-shm", "-journal"] {
        let sidecar = db_dir.join(format!("{}{}", db_filename(demo), suffix));
        if sidecar.exists() {
            let _ = fs::remove_file(sidecar);
        }
    }
    if let Err(e) = fs::rename(&temp_path, &db_path) {
        let _ = fs::remove_file(&temp_path);
        return Err(e.into());
    }

    let data = {
        let mut conn = Connection::open(&db_path)?;
        db::run(&mut conn, demo, None, None)?
    };
    let state = list(backup_dir, demo)?;
    Ok((data, state))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dirs(tag: &str) -> (PathBuf, PathBuf) {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("fitatom-backup-test-{tag}-{stamp}"));
        let db_dir = root.join("data");
        let backup_dir = root.join("backups");
        fs::create_dir_all(&db_dir).unwrap();
        fs::create_dir_all(&backup_dir).unwrap();
        (db_dir, backup_dir)
    }

    fn apply(db_dir: &Path, demo: bool, action: Value) -> Result<Value> {
        let mut c = Connection::open(db_dir.join(db_filename(demo)))?;
        let s = db::run(&mut c, demo, None, None)?;
        db::run(
            &mut c,
            demo,
            s["revision"].as_i64(),
            Some(serde_json::from_value(action)?),
        )
    }

    #[test]
    fn create_list_and_restore_with_safety_backup() -> Result<()> {
        let (db_dir, backup_dir) = temp_dirs("roundtrip");
        let root = db_dir.parent().unwrap().to_path_buf();
        let res = (|| -> Result<()> {
            apply(
                &db_dir,
                false,
                json!({
                    "type": "client",
                    "id": null,
                    "person": {"name": "Анна Тест", "phone": "+79991112233", "guardian": ""}
                }),
            )?;
            let (first, state) = create(&db_dir, &backup_dir, false, false)?;
            assert!(Path::new(&first.path).is_file());
            assert_eq!(state.items.len(), 1);
            assert!(!first.safety);

            // Change the live database after backup.
            apply(
                &db_dir,
                false,
                json!({
                    "type": "client",
                    "id": null,
                    "person": {"name": "Второй Клиент", "phone": "+79994445566", "guardian": ""}
                }),
            )?;
            let after_change = {
                let mut c = Connection::open(db_dir.join(db_filename(false)))?;
                db::run(&mut c, false, None, None)?
            };
            assert_eq!(after_change["clients"].as_array().unwrap().len(), 2);

            // Restore first backup -> live DB returns to 1 client, safety copy keeps 2.
            let (restored, state2) = restore(&db_dir, &backup_dir, false, &first.name)?;
            assert_eq!(restored["clients"].as_array().unwrap().len(), 1);
            assert_eq!(restored["clients"][0]["name"], "Анна Тест");
            assert_eq!(state2.items.len(), 2);
            let safety_item = state2.items.iter().find(|i| i.safety).unwrap();
            let (rolled_back, _) = restore(&db_dir, &backup_dir, false, &safety_item.name)?;
            assert_eq!(rolled_back["clients"].as_array().unwrap().len(), 2);
            Ok(())
        })();
        let _ = fs::remove_dir_all(root);
        res
    }

    #[test]
    fn rejects_traversal_cross_mode_and_corrupted_files() -> Result<()> {
        let (db_dir, backup_dir) = temp_dirs("security");
        let root = db_dir.parent().unwrap().to_path_buf();
        let res = (|| -> Result<()> {
            let (demo_item, _) = create(&db_dir, &backup_dir, true, false)?;
            assert!(restore(&db_dir, &backup_dir, false, &demo_item.name).is_err());
            assert!(restore(&db_dir, &backup_dir, false, "../center-1.sqlite3").is_err());
            assert!(restore(&db_dir, &backup_dir, false, "center-1/../../x.sqlite3").is_err());
            assert!(restore(&db_dir, &backup_dir, false, "center-not-a-db.txt").is_err());

            let bad_name = "center-corrupt.sqlite3";
            fs::write(backup_dir.join(bad_name), b"not a sqlite database")?;
            assert!(restore(&db_dir, &backup_dir, false, bad_name).is_err());

            // Demo backup must not show up in work database listing.
            let work_list = list(&backup_dir, false)?;
            assert!(work_list.items.iter().all(|i| i.name.starts_with("center-")));
            Ok(())
        })();
        let _ = fs::remove_dir_all(root);
        res
    }
}
