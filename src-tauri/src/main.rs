#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backup;
mod db;
mod demo;
#[cfg(test)]
mod tests;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

fn data_dir(app: &tauri::AppHandle) -> db::Result<PathBuf> {
    let dir = app.path().app_local_data_dir()?;
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn backups_dir(app: &tauri::AppHandle) -> db::Result<PathBuf> {
    let dir = match app.path().document_dir() {
        Ok(docs) => docs.join("FitAtom").join("Backups"),
        Err(_) => app.path().app_local_data_dir()?.join("backups"),
    };
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command]
fn center(
    app: tauri::AppHandle,
    demo: bool,
    revision: Option<i64>,
    action: Option<db::Action>,
) -> Result<serde_json::Value, String> {
    let task = || -> db::Result<_> {
        let dir = data_dir(&app)?;
        let mut c = rusqlite::Connection::open(dir.join(backup::db_filename(demo)))?;
        db::run(&mut c, demo, revision, action)
    };
    task().map_err(|e| e.to_string())
}

#[tauri::command]
fn list_backups(app: tauri::AppHandle, demo: bool) -> Result<backup::BackupState, String> {
    let task = || -> db::Result<_> {
        let bdir = backups_dir(&app)?;
        backup::list(&bdir, demo)
    };
    task().map_err(|e| e.to_string())
}

#[tauri::command]
fn create_backup(app: tauri::AppHandle, demo: bool) -> Result<serde_json::Value, String> {
    let task = || -> db::Result<_> {
        let ddir = data_dir(&app)?;
        let bdir = backups_dir(&app)?;
        let (item, state) = backup::create(&ddir, &bdir, demo, false)?;
        Ok(serde_json::json!({ "item": item, "state": state }))
    };
    task().map_err(|e| e.to_string())
}

#[tauri::command]
fn restore_backup(
    app: tauri::AppHandle,
    demo: bool,
    name: String,
) -> Result<serde_json::Value, String> {
    let task = || -> db::Result<_> {
        let ddir = data_dir(&app)?;
        let bdir = backups_dir(&app)?;
        let (db, state) = backup::restore(&ddir, &bdir, demo, &name)?;
        Ok(serde_json::json!({ "db": db, "state": state }))
    };
    task().map_err(|e| e.to_string())
}

#[tauri::command]
fn open_backup_folder(app: tauri::AppHandle) -> Result<String, String> {
    let task = || -> db::Result<_> {
        let bdir = backups_dir(&app)?;
        #[cfg(target_os = "macos")]
        std::process::Command::new("open").arg(&bdir).spawn()?;
        #[cfg(target_os = "windows")]
        std::process::Command::new("explorer").arg(&bdir).spawn()?;
        #[cfg(all(unix, not(target_os = "macos")))]
        std::process::Command::new("xdg-open").arg(&bdir).spawn()?;
        Ok(bdir.display().to_string())
    };
    task().map_err(|e| e.to_string())
}

#[tauri::command]
fn save_report(app: tauri::AppHandle, csv: String, demo: bool) -> Result<String, String> {
    use std::io::Write;
    let task = || -> db::Result<_> {
        let prefix = if demo { "FitAtom-demo" } else { "FitAtom" };
        let name = format!(
            "{}-{}.csv",
            prefix,
            chrono::Local::now().format("%Y%m%d-%H%M%S-%3f")
        );
        let path = app.path().download_dir()?.join(name);
        let mut file = fs::File::create_new(&path)?;
        file.write_all("\u{feff}".as_bytes())?;
        file.write_all(csv.as_bytes())?;
        Ok(path.display().to_string())
    };
    task().map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            center,
            save_report,
            list_backups,
            create_backup,
            restore_backup,
            open_backup_folder
        ])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска FitAtom");
}
