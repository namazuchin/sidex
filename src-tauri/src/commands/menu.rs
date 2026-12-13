use std::collections::HashMap;

#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub fn update_menu_labels(
    app: tauri::AppHandle,
    labels: HashMap<String, String>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        // Rebuild from the original labels each time so an English workbench
        // reload restores every item and all native roles and accelerators.
        let menu = crate::build_menu(&app, &labels).map_err(|error| error.to_string())?;
        app.set_menu(menu).map_err(|error| error.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, labels);
    Ok(())
}
