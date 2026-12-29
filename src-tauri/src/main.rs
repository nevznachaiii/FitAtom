#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod db;
mod demo;
#[cfg(test)]
mod tests;
use std::fs;
use tauri::Manager;

#[tauri::command]
fn center(
    app: tauri::AppHandle,
    demo: bool,
    revision: Option<i64>,
    action: Option<db::Action>,
) -> Result<serde_json::Value, String> {
    let task = || -> db::Result<_> {
        let dir = app.path().app_local_data_dir()?;
        fs::create_dir_all(&dir)?;
        let file = if demo {
            "demo.sqlite3"
        } else {
            "center.sqlite3"
        };
        let mut c = rusqlite::Connection::open(dir.join(file))?;
        db::run(&mut c, demo, revision, action)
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
        .invoke_handler(tauri::generate_handler![center, save_report])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска FitAtom");
}
