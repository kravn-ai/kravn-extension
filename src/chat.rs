//! El chat del panel lateral: arranca el mismo núcleo que usa Kravn Code en el editor y pasa sus mensajes.
//!
//! Es un chat sobre la página, sin proyecto. Como el núcleo siempre trabaja en una carpeta, recibe una propia y
//! vacía, donde están prohibidas la terminal y la edición.

use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use anyhow::{Context, Result};
use serde_json::{json, Value};

use crate::host::{receive, send};

/// El navegador no acepta más de 1 MB por mensaje, y las comillas ocupan el doble al mandarlas.
const PIECE: usize = 400_000;
/// Dónde instala sus extensiones cada editor.
const EDITORS: &[&str] = &[".rscode", ".vscode", ".vscode-insiders"];

const RULES: &str = "# Chat del navegador

El usuario te escribe desde un panel al costado de una página web. Lo que te pide es sobre ese sitio, o sobre las páginas que te pida abrir.

- «Esta página», «acá» o un pedido sin aclarar dónde se refieren a la que tiene adelante: leela con `browser_read` del servidor `kravn_browser`, sin pedirle la dirección.
- «Este proyecto», «el repo» o «el código» también son lo que se ve en el sitio. En GitHub, por ejemplo, leé la descripción y abrí las carpetas, los archivos y los issues que hagan falta, siempre en el navegador.
- Una página sola puede no alcanzar: recorré las del sitio que hagan falta antes de contestar.
- Si te pide abrir o buscar algo, abrilo con `browser_open` y seguí trabajando ahí.
- Acá no hay carpetas ni archivos de la computadora, y no podés usar la terminal ni editar. Solo si te pide algo sobre una carpeta o un archivo de su computadora, decile que lo haga desde Kravn Code en el editor, que también puede usar este navegador.
";

pub fn run(from: &mut impl Read) -> Result<()> {
    let core = std::env::var_os("KRAVN_CORE").map(PathBuf::from).or_else(installed);
    let Some(core) = core else { return Ok(send(&json!({"missing": true}))?) };
    let place = place()?;
    let mut cmd = Command::new(core);
    // Los mismos valores que trae Kravn Code en sus ajustes.
    cmd.env("KRAVN_ARCHIVE_DAYS", "14").env("KRAVN_SUGGESTIONS", "1");
    // En su propio grupo: que un cierre brusco del navegador no lo corte antes de despedirse del agente.
    let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).process_group(0).spawn().context("No pude iniciar el núcleo de Kravn")?;
    send(&json!({"core": child.id(), "cwd": place}))?;
    let out = child.stdout.take().unwrap();
    let at = place.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            // Quién hace el trabajo: con eso se sabe de qué panel viene cada pedido al navegador.
            if line.starts_with(r#"{"type":"connected""#) {
                let worker = serde_json::from_str::<Value>(&line).map(|v| v["worker"].clone()).unwrap_or_default();
                let _ = send(&json!({"core": worker, "cwd": at}));
                continue;
            }
            if pieces(&line).iter().any(|p| send(p).is_err()) {
                return;
            }
        }
        std::process::exit(0);
    });
    let mut to = child.stdin.take().unwrap();
    while let Some(v) = receive(from) {
        if let Some(line) = v["line"].as_str() {
            if to.write_all(format!("{line}\n").as_bytes()).is_err() {
                break;
            }
        }
    }
    Ok(())
}

/// La carpeta del chat, con sus reglas y permisos siempre al día.
fn place() -> Result<PathBuf> {
    let base = crate::dir()?;
    let dir = base.join("chat");
    let mut server = json!({"command": std::env::current_exe()?, "args": ["mcp", "panel"]});
    if std::env::var_os("KRAVN_BROWSER_DIR").is_some() {
        server["env"] = json!({"KRAVN_BROWSER_DIR": base});
    }
    // La extensión ya pide permiso por cada sitio: preguntar otra vez acá sería repetirlo.
    let permissions = json!({"allow": ["mcp__kravn_browser"], "deny": ["Bash", "Edit", "Write", "NotebookEdit", "Glob", "Grep"]});
    for (file, text) in [
        (".kravn/rules/browser.md", RULES.to_string()),
        (".kravn/mcp.json", format!("{:#}\n", json!({"mcpServers": {"kravn_browser": server}}))),
        (".claude/settings.json", format!("{:#}\n", json!({"permissions": permissions}))),
    ] {
        let file = dir.join(file);
        std::fs::create_dir_all(file.parent().unwrap())?;
        std::fs::write(file, text)?;
    }
    Ok(dir)
}

fn pieces(line: &str) -> Vec<Value> {
    let mut all = vec![];
    let mut rest = line;
    while rest.len() > PIECE {
        let (a, b) = rest.split_at((0..=PIECE).rev().find(|i| rest.is_char_boundary(*i)).unwrap());
        all.push(json!({"more": a}));
        rest = b;
    }
    all.push(json!({"line": rest}));
    all
}

/// El núcleo más nuevo entre los que trae la app y los de Kravn Code en cada editor.
fn installed() -> Option<PathBuf> {
    let home = crate::home().ok()?;
    let folders = EDITORS.iter().filter_map(|e| std::fs::read_dir(home.join(e).join("extensions")).ok()).flatten().flatten();
    let cores = folders.filter(|f| ["kravn.kravn-code-", "addlayer.kravn-code-"].iter().any(|p| f.file_name().to_string_lossy().starts_with(p))).map(|f| f.path().join("bin/kravn-core"));
    let apps = [PathBuf::from("/Applications"), home.join("Applications")].map(|a| a.join("Kravn.app/Contents/Resources/bin/kravn-core"));
    cores.chain(apps).filter(|c| c.is_file()).max_by_key(|c| c.metadata().and_then(|m| m.modified()).ok())
}

/// El diálogo del sistema para adjuntar archivos. Devuelve una lista vacía si el usuario cancela.
pub fn pick() -> Value {
    const FILES: &str = "activate\nset out to \"\"\nrepeat with f in (choose file with prompt \"Kravn\" with multiple selections allowed)\nset out to out & POSIX path of f & linefeed\nend repeat\nreturn out";
    let out = Command::new("/usr/bin/osascript").args(["-e", FILES]).output();
    let text = out.map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
    json!({"paths": text.lines().filter(|l| !l.is_empty()).collect::<Vec<_>>()})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_messages_travel_in_pieces() {
        let line = "\"ñ🐦".repeat(200_000);
        let all = pieces(&line);
        assert!(all.len() > 2 && all.iter().all(|p| p.to_string().len() < 1_000_000));
        let joined: String = all.iter().map(|p| p["more"].as_str().or(p["line"].as_str()).unwrap()).collect();
        assert_eq!(joined, line);
        assert_eq!(pieces("{}"), [json!({"line": "{}"})]);
    }
}
