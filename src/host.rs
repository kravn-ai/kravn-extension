//! El lado del navegador: habla con la extensión por stdin y stdout. El primer mensaje dice para qué se conectó:
//! con `browser`, pasa los pedidos de las conversaciones, que llegan por un socket; lo demás está en `chat.rs`.
//!
//! Con el navegador, cada mensaje lleva adelante su largo en 4 bytes. Con las conversaciones, es un JSON por línea.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::sync::{Arc, Mutex};

use anyhow::Result;
use serde_json::{json, Value};

/// El navegador corta la conexión si recibe más de 1 MB.
const TO_BROWSER: usize = 1_000_000;
const FROM_BROWSER: usize = 64 << 20;

type Clients = Arc<Mutex<HashMap<u64, UnixStream>>>;

pub fn run() -> Result<()> {
    let mut stdin = std::io::stdin().lock();
    let Some(first) = receive(&mut stdin) else { return Ok(()) };
    match first["hello"].as_str() {
        Some("browser") => browser(&mut stdin),
        Some("chat") => crate::chat::run(&mut stdin),
        Some("pick") => Ok(send(&crate::chat::pick())?),
        _ => Ok(()),
    }
}

fn browser(stdin: &mut impl Read) -> Result<()> {
    let path = crate::dir()?.join(format!("{}.sock", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let listener = UnixListener::bind(&path)?;
    crate::browser::remember();
    let clients = Clients::default();
    let all = clients.clone();
    std::thread::spawn(move || {
        for (n, stream) in (1..).zip(listener.incoming().map_while(Result::ok)) {
            let Ok(write) = stream.try_clone() else { continue };
            all.lock().unwrap().insert(n, write);
            let all = all.clone();
            std::thread::spawn(move || {
                client(n, &stream, &all);
                all.lock().unwrap().remove(&n);
                let _ = send(&json!({"client": n, "closed": true}));
            });
        }
    });
    while let Some(v) = receive(stdin) {
        reply(&clients, v);
    }
    // El navegador se cerró o se quitó la extensión.
    let _ = std::fs::remove_file(&path);
    Ok(())
}

fn client(n: u64, stream: &UnixStream, all: &Clients) {
    for line in BufReader::new(stream).lines().map_while(Result::ok) {
        let Ok(mut v) = serde_json::from_str::<Value>(&line) else { continue };
        v["client"] = json!(n);
        if line.len() > TO_BROWSER - 100 {
            v = json!({"client": n, "id": v["id"], "error": "El texto es demasiado largo para mandarlo al navegador"});
            reply(all, v);
        } else if send(&v).is_err() {
            break;
        }
    }
}

fn reply(all: &Clients, v: Value) {
    let Some(n) = v["client"].as_u64() else { return };
    let stream = all.lock().unwrap().get(&n).and_then(|s| s.try_clone().ok());
    if let Some(mut s) = stream {
        let _ = s.write_all(format!("{v}\n").as_bytes());
    }
}

pub fn send(v: &Value) -> std::io::Result<()> {
    let text = v.to_string();
    let mut out = std::io::stdout().lock();
    out.write_all(&(text.len() as u32).to_ne_bytes())?;
    out.write_all(text.as_bytes())?;
    out.flush()
}

pub fn receive(from: &mut impl Read) -> Option<Value> {
    let mut size = [0; 4];
    from.read_exact(&mut size).ok()?;
    let size = u32::from_ne_bytes(size) as usize;
    if size > FROM_BROWSER {
        return None;
    }
    let mut text = vec![0; size];
    from.read_exact(&mut text).ok()?;
    serde_json::from_slice(&text).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_messages_with_their_length() {
        let mut bytes = vec![];
        for text in [r#"{"a":1}"#, r#"{"b":"ñ"}"#] {
            bytes.extend((text.len() as u32).to_ne_bytes());
            bytes.extend(text.as_bytes());
        }
        let mut from = &bytes[..];
        assert_eq!(receive(&mut from).unwrap()["a"], 1);
        assert_eq!(receive(&mut from).unwrap()["b"], "ñ");
        assert!(receive(&mut from).is_none());
        assert!(receive(&mut &u32::MAX.to_ne_bytes()[..]).is_none());
    }
}
