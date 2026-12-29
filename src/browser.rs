//! El programa del navegador: cuál se usó por última vez, para abrirlo si está cerrado.

use std::path::{Path, PathBuf};
use std::process::Command;

const LAST: &str = "last";

/// Anota qué navegador arrancó a este programa.
pub fn remember() {
    let parent = std::os::unix::process::parent_id().to_string();
    let Ok(out) = Command::new("/bin/ps").args(["-o", "comm=", "-p", &parent]).output() else { return };
    if let (Some(app), Ok(dir)) = (app(String::from_utf8_lossy(&out.stdout).trim()), crate::dir()) {
        let _ = std::fs::write(dir.join(LAST), app.to_string_lossy().as_bytes());
    }
}

/// Abre el último que se usó. `false` si no se sabe cuál es o ya no está.
pub fn open(dir: &Path) -> bool {
    let last = std::fs::read_to_string(dir.join(LAST)).ok().and_then(|l| app(&l));
    last.filter(|a| a.is_dir()).is_some_and(|a| Command::new("/usr/bin/open").arg("-a").arg(a).status().is_ok_and(|s| s.success()))
}

/// La aplicación de un ejecutable. Solo las instaladas: un navegador de pruebas se abriría con el perfil equivocado.
fn app(program: &str) -> Option<PathBuf> {
    let app = PathBuf::from(&program[..program.find(".app").filter(|i| matches!(program.as_bytes().get(i + 4), None | Some(b'/')))? + 4]);
    let own = crate::home().map(|h| h.join("Applications")).ok();
    (app.starts_with("/Applications") || own.is_some_and(|o| app.starts_with(o))).then_some(app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_an_installed_browser_is_opened() {
        assert_eq!(app("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"), Some("/Applications/Brave Browser.app".into()));
        assert_eq!(app("/Applications/Google Chrome.app"), Some("/Applications/Google Chrome.app".into()));
        for other in ["", "/bin/zsh", "/tmp/Chromium.app/Contents/MacOS/Chromium", "/Applications/x.apple/y"] {
            assert_eq!(app(other), None, "{other}");
        }
        assert!(!open(Path::new("/no/existe")));
    }
}
