#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

fn safe_id(id: &str) -> Result<(), String> {
    if (8..=80).contains(&id.len()) && id.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-') {
        Ok(())
    } else {
        Err("筆記識別碼不正確".into())
    }
}

#[tauri::command]
fn open_sticky(app: AppHandle, id: String, title: String) -> Result<(), String> {
    safe_id(&id)?;
    let label = format!("sticky-{id}");
    if let Some(window) = app.get_webview_window(&label) {
        window.set_focus().map_err(|error| error.to_string())?;
        return Ok(());
    }
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title(title)
        .inner_size(390.0, 540.0)
        .min_inner_size(280.0, 360.0)
        .decorations(false)
        .always_on_top(true)
        .transparent(true)
        .resizable(true)
        .shadow(true)
        .initialization_script(&format!("window.location.hash = '#/sticky/{id}';"))
        .build()
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![open_sticky])
        .run(tauri::generate_context!())
        .expect("MyNote 視窗啟動失敗");
}
