//! Une la extensión del navegador con Kravn Code y con los modelos. Es un solo programa con tres usos:
//! - `kravn-browser mcp`: el servidor MCP de una conversación.
//! - `kravn-browser chrome-extension://…`: lo arranca el navegador y habla con la extensión.
//! - `kravn-browser install` y `uninstall`: preparan la conexión.

mod browser;
mod chat;
mod host;
mod install;
mod mcp;

use std::path::PathBuf;

use anyhow::{Context, Result};

fn main() -> Result<()> {
    match std::env::args().nth(1).as_deref() {
        Some("mcp") => mcp::run(),
        Some("install") => install::install(),
        Some("uninstall") => install::uninstall(),
        Some(origin) if origin.starts_with("chrome-extension://") => host::run(),
        _ => {
            eprintln!("Uso: kravn-browser install | uninstall | mcp");
            std::process::exit(2)
        }
    }
}

fn home() -> Result<PathBuf> {
    Ok(std::env::var_os("HOME").context("Falta HOME")?.into())
}

/// Donde se encuentran los navegadores abiertos y las conversaciones. Solo la puede abrir el usuario.
fn dir() -> Result<PathBuf> {
    use std::os::unix::fs::PermissionsExt;
    let dir = match std::env::var_os("KRAVN_BROWSER_DIR") {
        Some(d) => d.into(),
        None => home()?.join("Library/Application Support/Kravn Code/browser"),
    };
    std::fs::create_dir_all(&dir)?;
    std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))?;
    Ok(dir)
}
