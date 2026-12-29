//! Prepara la conexión: copia este programa a un lugar fijo, le avisa a cada navegador y lo suma a los servidores MCP de Kravn.

/// La que se carga desde una carpeta: sale de `key` en `extension/manifest.json`.
const EXTENSION: &str = "kkinacjkdbecabjpkncdjbhfdlikklol";
/// La misma, instalada desde la tienda de Chrome, que le da otro identificador. El navegador no deja conectar ninguna más.
const STORE: &str = "hpnannlggdeehgpfhckgfgjfdpijjabl";
const HOST: &str = "com.addlayer.kravn_browser";
const SERVER: &str = "kravn_browser";
/// Dentro de `~/Library/Application Support`.
const BROWSERS: &[(&str, &str)] = &[
    ("Chrome", "Google/Chrome"),
    ("Brave", "BraveSoftware/Brave-Browser"),
    ("Edge", "Microsoft Edge"),
    ("Vivaldi", "Vivaldi"),
    ("Chromium", "Chromium"),
];

use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::io::Write;

use anyhow::{bail, Context, Result};
use serde_json::{json, Value};

pub fn install() -> Result<()> {
    let home = crate::home()?;
    let program = crate::dir()?.join("kravn-browser");
    let me = std::env::current_exe()?;
    if me != program {
        save(&program, &std::fs::read(me)?, 0o755)?;
    }
    let manifest = manifest(&program);
    let found = browsers(&home);
    if found.is_empty() {
        bail!("No encontré Chrome, Brave, Edge, Vivaldi ni Chromium. Abrí el navegador una vez y repetí este paso");
    }
    for (name, dir) in &found {
        std::fs::create_dir_all(dir)?;
        save(&dir.join(format!("{HOST}.json")), format!("{manifest:#}\n").as_bytes(), 0o644)?;
        println!("Listo: {name}");
    }
    let config = home.join(".kravn/mcp.json");
    servers(&config, Some(json!({"command": program, "args": ["mcp"]})))?;
    println!("Listo: servidor `{SERVER}` en {}", config.display());
    Ok(())
}

/// Lo que lee el navegador para saber qué programa abrir y a qué extensiones dejar.
fn manifest(program: &Path) -> Value {
    json!({
        "name": HOST, "description": "Kravn", "path": program, "type": "stdio",
        "allowed_origins": ([EXTENSION, STORE].map(|id| format!("chrome-extension://{id}/"))),
    })
}

pub fn uninstall() -> Result<()> {
    let home = crate::home()?;
    for (name, dir) in browsers(&home) {
        if std::fs::remove_file(dir.join(format!("{HOST}.json"))).is_ok() {
            println!("Quitado: {name}");
        }
    }
    servers(&home.join(".kravn/mcp.json"), None)?;
    let _ = std::fs::remove_file(crate::dir()?.join("kravn-browser"));
    println!("Quitado: servidor `{SERVER}`. La extensión se quita desde el navegador");
    Ok(())
}

fn browsers(home: &Path) -> Vec<(&'static str, PathBuf)> {
    let base = home.join("Library/Application Support");
    BROWSERS.iter().map(|(name, dir)| (*name, base.join(dir))).filter(|(_, d)| d.is_dir()).map(|(n, d)| (n, d.join("NativeMessagingHosts"))).collect()
}

/// Cambia solo la entrada propia. Si el archivo no se entiende, no lo toca: puede tener otros servidores y claves.
fn servers(path: &Path, entry: Option<Value>) -> Result<()> {
    let mut all: Value = match std::fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).ok().filter(Value::is_object).with_context(|| format!("{} no es un JSON válido. No lo cambié", path.display()))?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => json!({}),
        Err(e) => return Err(e).with_context(|| format!("No pude leer {}", path.display())),
    };
    let list = all.as_object_mut().unwrap().entry("mcpServers").or_insert_with(|| json!({}));
    let list = list.as_object_mut().with_context(|| format!("`mcpServers` no es válido en {}. No lo cambié", path.display()))?;
    match entry {
        Some(e) => drop(list.insert(SERVER.into(), e)),
        None if list.shift_remove(SERVER).is_none() => return Ok(()),
        None => {}
    }
    std::fs::create_dir_all(path.parent().unwrap())?;
    let mode = path.metadata().map_or(0o600, |m| m.permissions().mode() & 0o777);
    // Si es un enlace, se cambia el archivo al que apunta.
    let path = std::fs::canonicalize(path).unwrap_or(path.into());
    save(&path, format!("{all:#}\n").as_bytes(), mode)
}

/// Lo escribe aparte y lo pone en su lugar de una vez: nunca queda por la mitad.
fn save(path: &Path, data: &[u8], mode: u32) -> Result<()> {
    let temp = path.with_extension(format!("tmp{}", std::process::id()));
    let mut file = std::fs::OpenOptions::new().write(true).create_new(true).mode(mode).open(&temp)?;
    let done = file.write_all(data).and_then(|_| std::fs::rename(&temp, path));
    if done.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    done.with_context(|| format!("No pude guardar {}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lets_in_the_loaded_one_and_the_one_from_the_store() {
        assert_eq!(manifest(Path::new("/k"))["allowed_origins"], json!(["chrome-extension://kkinacjkdbecabjpkncdjbhfdlikklol/", "chrome-extension://hpnannlggdeehgpfhckgfgjfdpijjabl/"]));
    }

    #[test]
    fn keeps_the_other_servers() {
        let dir = std::env::temp_dir().join(format!("kravn-i-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("mcp.json");
        std::fs::write(&path, r#"{"otro":1,"mcpServers":{"a":{"command":"x"}}}"#).unwrap();
        servers(&path, Some(json!({"command": "k"}))).unwrap();
        let read = || serde_json::from_str::<Value>(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(read(), json!({"otro": 1, "mcpServers": {"a": {"command": "x"}, SERVER: {"command": "k"}}}));
        servers(&path, None).unwrap();
        assert_eq!(read(), json!({"otro": 1, "mcpServers": {"a": {"command": "x"}}}));
        std::fs::write(&path, "{ roto").unwrap();
        assert!(servers(&path, None).is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "{ roto");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
