use mdns_sd::{ServiceDaemon, ServiceEvent};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::net::{IpAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

const MDNS_SERVICE: &str = "_umni_api._tcp.local.";
const SNAPSHOT_INTERVAL: Duration = Duration::from_secs(60);

/// Syslog UDP-листенер: один сокет на все устройства.
/// Остановка по флагу — поток сам выйдёт на следующем таймауте recv().
struct SyslogRunner {
    stop: Arc<AtomicBool>,
    handle: std::thread::JoinHandle<()>,
}

struct SyslogState(Mutex<Option<SyslogRunner>>);

/// Устройство, видимое по mDNS. Присутствие в кэше = онлайн:
/// mDNS-демон сам убирает истёкшие записи и присылает ServiceRemoved.
#[derive(Clone)]
struct DiscoveredDevice {
    hostname: String,
    ips: Vec<String>,
    txt: HashMap<String, String>,
}

/// Демон mDNS и кэш устройств. Browse запускается один раз за время жизни приложения.
struct MdnsState {
    daemon: Mutex<Option<ServiceDaemon>>,
    devices: Arc<Mutex<HashMap<String, DiscoveredDevice>>>,
    started: AtomicBool,
    generation: Arc<AtomicU64>,
}

impl MdnsState {
    fn new() -> Self {
        Self {
            daemon: Mutex::new(None),
            devices: Arc::new(Mutex::new(HashMap::new())),
            started: AtomicBool::new(false),
            generation: Arc::new(AtomicU64::new(0)),
        }
    }
}

/// Возвращает (hostname, tag, JSON) из строки `<PRI>host tag: {...}`.
fn parse_syslog_packet(packet: &str) -> Option<(String, String, Value)> {
    let text = packet.trim();

    let text = match text.strip_prefix('<') {
        Some(rest) => {
            let end = rest.find('>')?;
            &rest[end + 1..]
        }
        None => text,
    };

    // Первый ": " отделяет tag от JSON; внутри JSON разделитель тоже есть,
    // но до него тег уже закончен.
    let (head, json_part) = text.split_once(": ")?;
    let mut words = head.split_whitespace();
    let hostname = words.next()?.to_string();
    let tag = words.collect::<Vec<_>>().join(" ");

    let data: Value = serde_json::from_str(json_part.trim()).ok()?;
    if !data.is_object() {
        return None;
    }

    Some((hostname, tag, data))
}

fn canonical_json(value: &Value) -> String {
    match value {
        Value::Null => "null".to_string(),
        Value::Bool(b) => if *b { "true".to_string() } else { "false".to_string() },
        Value::Number(n) => n.to_string(),
        Value::String(s) => serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string()),
        Value::Array(arr) => {
            let mut out = String::from("[");
            for (i, v) in arr.iter().enumerate() {
                if i > 0 { out.push(','); }
                out.push_str(&canonical_json(v));
            }
            out.push(']');
            out
        }
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            let mut out = String::from("{");
            for (i, k) in keys.iter().enumerate() {
                if i > 0 { out.push(','); }
                out.push_str(&serde_json::to_string(k).unwrap_or_else(|_| "\"\"".to_string()));
                out.push(':');
                if let Some(v) = map.get(*k) {
                    out.push_str(&canonical_json(v));
                } else {
                    out.push_str("null");
                }
            }
            out.push('}');
            out
        }
    }
}

fn verify_syslog_hmac(data: &Value, token: &str, replay_cache: &mut HashMap<String, u64>) -> Result<(), String> {
    use hmac::{Hmac, Mac};
    use sha2::Sha256;
    type HmacSha256 = Hmac<Sha256>;

    let obj = data.as_object().ok_or("signed syslog payload must be an object")?;
    let v = obj.get("v").and_then(|v| v.as_i64()).ok_or("missing v")?;
    let alg = obj.get("alg").and_then(|v| v.as_str()).ok_or("missing alg")?;
    let ctx = obj.get("ctx").and_then(|v| v.as_str()).ok_or("missing ctx")?;
    let device = obj.get("device").and_then(|v| v.as_str()).ok_or("missing device")?;
    let ts = obj
        .get("ts")
        .and_then(|v| v.as_u64().or_else(|| v.as_str().and_then(|s| s.parse::<u64>().ok())))
        .ok_or("missing ts")?;
    let nonce = obj.get("nonce").and_then(|v| v.as_str()).ok_or("missing nonce")?;
    let event = obj.get("event").and_then(|v| v.as_str()).ok_or("missing event")?;
    let sig = obj.get("sig").and_then(|v| v.as_str()).ok_or("missing sig")?;
    if v != 1 || alg != "HS256" || ctx != "umni.syslog.v1" {
        return Err("unsupported signed syslog envelope".into());
    }
    if event.is_empty() || nonce.is_empty() || device.is_empty() {
        return Err("invalid signed syslog envelope fields".into());
    }

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis() as u64;
    const MAX_SKEW_MS: u64 = 120_000;
    if ts + MAX_SKEW_MS < now_ms || ts > now_ms + MAX_SKEW_MS {
        return Err("signed syslog timestamp outside allowed window".into());
    }

    replay_cache.retain(|_, seen_ts| now_ms.saturating_sub(*seen_ts) <= MAX_SKEW_MS * 2);
    let replay_key = format!("{}:{}", device, nonce);
    if replay_cache.contains_key(&replay_key) {
        return Err("replayed syslog nonce".into());
    }

    let mut unsigned = obj.clone();
    unsigned.remove("sig");
    let canonical = canonical_json(&Value::Object(unsigned));

    let sig_bytes = hex::decode(sig).map_err(|_| "invalid sig hex".to_string())?;
    let mut mac = HmacSha256::new_from_slice(token.as_bytes()).map_err(|_| "invalid hmac key".to_string())?;
    mac.update(canonical.as_bytes());
    mac.verify_slice(&sig_bytes).map_err(|_| "invalid syslog signature".to_string())?;

    replay_cache.insert(replay_key, ts);
    Ok(())
}

fn is_signed_syslog_envelope(data: &Value) -> bool {
    data.get("sig").is_some() && data.get("alg").is_some() && data.get("v").is_some()
}

// Middleware: проверяет, является ли хост локальным IP (192.168.x.x, 10.x.x.x и т.д.)
fn is_private_ip(host: &str) -> bool {
    if let Ok(ip) = host.parse::<IpAddr>() {
        match ip {
            IpAddr::V4(v4) => {
                let o = v4.octets();
                // RFC1918 + loopback + link-local (169.254/16) + CGNAT (100.64/10, Tailscale)
                v4.is_private()
                    || v4.is_loopback()
                    || v4.is_link_local()
                    || (o[0] == 100 && (64..=127).contains(&o[1]))
            }
            IpAddr::V6(v6) => {
                let s = v6.segments()[0];
                // ULA fc00::/7 + link-local fe80::/10 + loopback
                (s & 0xfe00) == 0xfc00 || (s & 0xffc0) == 0xfe80 || v6.is_loopback()
            }
        }
    } else {
        // Если это не IP (например, .local имя), разрешаем,
        // так как mDNS имена резолвятся только внутри сети
        host.ends_with(".local") || host == "localhost"
    }
}

// Хост Умного Сервера, сохранённый в настройках tool. Считается доверенным:
// его вводит администратор вручную, поэтому он может быть вне приватных диапазонов.
fn trusted_server_host(app: &AppHandle) -> Option<String> {
    // tauri-plugin-store кладёт файл в AppData; читаем его напрямую, без кэша стора
    let path = app
        .path()
        .resolve("smart-server.json", tauri::path::BaseDirectory::AppData)
        .ok()?;
    let raw = std::fs::read_to_string(path).ok()?;
    let json: Value = serde_json::from_str(&raw).ok()?;
    let url = json.get("last")?.get("url")?.as_str()?;
    url::Url::parse(url).ok()?.host_str().map(|h| h.to_string())
}

fn is_allowed_host(host: &str, trusted: Option<&str>) -> bool {
    if is_private_ip(host) {
        return true;
    }
    match trusted {
        Some(t) => host.eq_ignore_ascii_case(t),
        None => false,
    }
}

// Общая проверка адреса для raw-запросов к устройству (файлы, формат).
fn ensure_allowed_host(app: &AppHandle, parsed_url: &url::Url) -> Result<(), String> {
    let host = parsed_url.host_str().ok_or("No host in URL")?;
    let trusted = trusted_server_host(app);
    if !is_allowed_host(host, trusted.as_deref()) {
        return Err(format!("Access Denied: {} is not a local address", host));
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RequestPayload {
    url: String,
    method: String,
    body: Option<Value>,
    headers: Option<HashMap<String, String>>,
    hmac_key: Option<String>,
    hmac_id: Option<String>,
}

// Проброс произвольных заголовков в исходящий запрос.
// Невалидные имена/значения молча пропускаются.
fn apply_headers(
    mut rb: reqwest::RequestBuilder,
    headers: &HashMap<String, String>,
) -> reqwest::RequestBuilder {
    for (k, v) in headers {
        if let (Ok(name), Ok(value)) = (
            reqwest::header::HeaderName::from_bytes(k.as_bytes()),
            reqwest::header::HeaderValue::from_str(v),
        ) {
            rb = rb.header(name, value);
        }
    }
    rb
}

// Строит заголовки admin-HMAC (X-UMNI-*) для прошивки.
// key — webserver-токен (PSK), id — идентификатор (обычно "admin").
// include_body_hash — для потоковых запросов (OTA): хэш тела в отдельном заголовке.
fn build_hmac_headers(
    method: &str,
    url: &url::Url,
    body: &[u8],
    key: &str,
    id: &str,
    include_body_hash: bool,
) -> Result<HashMap<String, String>, String> {
    use hmac::{Hmac, Mac};
    use sha2::{Digest, Sha256};
    type HmacSha256 = Hmac<Sha256>;

    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis()
        .to_string();

    let mut nonce_bytes = [0u8; 16];
    rand::RngCore::fill_bytes(&mut rand::thread_rng(), &mut nonce_bytes);
    let nonce = hex::encode(nonce_bytes);

    let body_hash = hex::encode(Sha256::digest(body));

    let uri = match url.query() {
        Some(q) => format!("{}?{}", url.path(), q),
        None => url.path().to_string(),
    };

    let canonical = format!("UMNI1\n{}\n{}\n{}\n{}\n{}", method, uri, ts, nonce, body_hash);

    let mut mac = HmacSha256::new_from_slice(key.as_bytes()).map_err(|e| e.to_string())?;
    mac.update(canonical.as_bytes());
    let sig = hex::encode(mac.finalize().into_bytes());

    let mut h = HashMap::new();
    h.insert("X-UMNI-Device".to_string(), id.to_string());
    h.insert("X-UMNI-Timestamp".to_string(), ts);
    h.insert("X-UMNI-Nonce".to_string(), nonce);
    h.insert("X-UMNI-Signature".to_string(), sig);
    if include_body_hash {
        h.insert("X-UMNI-Body-SHA256".to_string(), body_hash);
    }
    Ok(h)
}

#[tauri::command]
async fn secure_request(app: AppHandle, payload: RequestPayload) -> Result<Value, String> {
    let parsed_url = url::Url::parse(&payload.url).map_err(|_| "Invalid URL")?;
    let host = parsed_url.host_str().ok_or("No host in URL")?;

    let trusted = trusted_server_host(&app);
    if !is_allowed_host(host, trusted.as_deref()) {
        return Err(format!("Access Denied: {} is not a local address", host));
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|e| e.to_string())?;

    let mut headers = payload.headers.unwrap_or_default();
    let method = payload.method.to_uppercase();

    // URL для GET/DELETE (query из body) и точные байты тела для POST/PUT.
    let (final_url, body_bytes) = match method.as_str() {
        "GET" | "DELETE" => {
            let mut url = parsed_url;
            if let Some(params) = &payload.body {
                let query_string = serde_qs::to_string(&params).map_err(|e| e.to_string())?;
                url.set_query(Some(&query_string));
            }
            (url, None)
        }
        "POST" | "PUT" => {
            let bytes = match &payload.body {
                Some(body) => Some(serde_json::to_vec(body).map_err(|e| e.to_string())?),
                None => None,
            };
            (parsed_url, bytes)
        }
        _ => return Err("Method not supported".into()),
    };

    // Admin-HMAC вместо/вместе с Bearer
    if let Some(key) = payload.hmac_key.as_deref() {
        let id = payload.hmac_id.as_deref().unwrap_or("admin");
        let sig = build_hmac_headers(
            &method,
            &final_url,
            body_bytes.as_deref().unwrap_or(b""),
            key,
            id,
            false,
        )?;
        headers.extend(sig);
    }

    let request_builder = match method.as_str() {
        "GET" => client.get(final_url.to_string()),
        "DELETE" => client.delete(final_url.to_string()),
        "POST" => {
            let mut builder = client.post(final_url.to_string());
            if let Some(bytes) = &body_bytes {
                builder = builder
                    .header(reqwest::header::CONTENT_TYPE, "application/json")
                    .body(bytes.clone());
            }
            builder
        }
        "PUT" => {
            let mut builder = client.put(final_url.to_string());
            if let Some(bytes) = &body_bytes {
                builder = builder
                    .header(reqwest::header::CONTENT_TYPE, "application/json")
                    .body(bytes.clone());
            }
            builder
        }
        _ => return Err("Method not supported".into()),
    };

    let request_builder = apply_headers(request_builder, &headers);

    let response = request_builder.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    // Прошивка может вернуть невалидный UTF-8 (например, обрезанную кириллицу
    // в label). Мягкое декодирование не даёт одному битому символу сломать
    // разбор всего JSON-ответа.
    let text = String::from_utf8_lossy(&bytes);
    match serde_json::from_str(&text) {
        Ok(json_res) => Ok(json_res),
        Err(e) => {
            let snippet: String = text.chars().take(300).collect();
            let body = snippet.trim();
            if body.is_empty() {
                Err(format!("HTTP {}: invalid JSON response ({e})", status.as_u16()))
            } else {
                Err(format!(
                    "HTTP {}: invalid JSON response ({e}): {body}",
                    status.as_u16()
                ))
            }
        }
    }
}

fn json_or_text(text: &str) -> Value {
    serde_json::from_str(text).unwrap_or_else(|_| Value::String(text.to_string()))
}

#[derive(Deserialize)]
struct SmartServerSecretPayload {
    url: String,
    login: String,
    password: String,
}

const SMART_SERVER_SECRET_SERVICE: &str = "su.umni.uni.tool";
const SMART_SERVER_SECRET_USER: &str = "smart-server";

/// Сохранить пароль привязки Умного Сервера в системное хранилище учётных данных.
/// В smart-server.json пароль не попадает.
#[tauri::command]
fn save_smart_server_secret(payload: SmartServerSecretPayload) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = payload;
        return Err("Secure credential storage is not supported on Android".into());
    }
    #[cfg(not(target_os = "android"))]
    {
        let entry = keyring::Entry::new(SMART_SERVER_SECRET_SERVICE, SMART_SERVER_SECRET_USER)
            .map_err(|e| e.to_string())?;
        let value = json!({
            "url": payload.url,
            "login": payload.login,
            "password": payload.password
        })
        .to_string();
        entry.set_password(&value).map_err(|e| e.to_string())
    }
}

/// Загрузить пароль привязки для текущих url/login. Чужой или старый секрет игнорируется.
#[tauri::command]
fn load_smart_server_secret(url: String, login: String) -> Result<Option<String>, String> {
    #[cfg(target_os = "android")]
    {
        let _ = (url, login);
        return Ok(None);
    }
    #[cfg(not(target_os = "android"))]
    {
        let entry = keyring::Entry::new(SMART_SERVER_SECRET_SERVICE, SMART_SERVER_SECRET_USER)
            .map_err(|e| e.to_string())?;
        let raw = match entry.get_password() {
            Ok(value) => value,
            Err(_) => return Ok(None),
        };
        let value: Value = match serde_json::from_str(&raw) {
            Ok(parsed) => parsed,
            Err(_) => return Ok(None),
        };
        if value.get("url").and_then(Value::as_str) != Some(url.as_str())
            || value.get("login").and_then(Value::as_str) != Some(login.as_str())
        {
            return Ok(None);
        }
        Ok(value
            .get("password")
            .and_then(Value::as_str)
            .map(|item| item.to_string()))
    }
}

/// Удалить сохранённый пароль привязки.
#[tauri::command]
fn clear_smart_server_secret() -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    {
        if let Ok(entry) =
            keyring::Entry::new(SMART_SERVER_SECRET_SERVICE, SMART_SERVER_SECRET_USER)
        {
            let _ = entry.delete_credential();
        }
        Ok(())
    }
}

/// JSON-запрос к Умному Серверу (экосистеме UMNI) с Bearer-токеном.
/// Возвращает HTTP-статус и разобранное тело, чтобы UI отличал 401 от 503.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SmartServerRequestPayload {
    url: String,
    method: String,
    body: Option<Value>,
    token: Option<String>,
}

#[tauri::command]
async fn smart_server_request(
    app: AppHandle,
    payload: SmartServerRequestPayload,
) -> Result<Value, String> {
    let parsed_url = url::Url::parse(&payload.url).map_err(|_| "Invalid URL")?;
    ensure_allowed_host(&app, &parsed_url)?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let method = payload.method.to_uppercase();
    let request = match method.as_str() {
        "GET" => client.get(parsed_url),
        "POST" => {
            let mut req = client.post(parsed_url);
            if let Some(body) = &payload.body {
                req = req.json(body);
            }
            req
        }
        "PUT" => {
            let mut req = client.put(parsed_url);
            if let Some(body) = &payload.body {
                req = req.json(body);
            }
            req
        }
        "DELETE" => client.delete(parsed_url),
        _ => return Err("Method not supported".into()),
    };
    let request = match payload.token.as_deref() {
        Some(token) if !token.is_empty() => {
            request.header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        }
        _ => request,
    };

    let response = request.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    let data = json_or_text(&text);
    Ok(json!({
        "status": status.as_u16(),
        "ok": status.is_success(),
        "data": data
    }))
}

/// Загрузка записанного аудио в /api/voice/transcribe (multipart/form-data).
#[tauri::command]
async fn voice_transcribe(
    app: AppHandle,
    url: String,
    token: String,
    audio_bytes: Vec<u8>,
    filename: Option<String>,
    content_type: Option<String>,
) -> Result<Value, String> {
    let parsed_url = url::Url::parse(&url).map_err(|_| "Invalid URL")?;
    ensure_allowed_host(&app, &parsed_url)?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;

    let part = reqwest::multipart::Part::bytes(audio_bytes)
        .file_name(filename.unwrap_or_else(|| "audio.webm".to_string()))
        .mime_str(content_type.as_deref().unwrap_or("audio/webm"))
        .map_err(|e| e.to_string())?;
    let form = reqwest::multipart::Form::new().part("audio", part);

    let response = client
        .post(parsed_url)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .multipart(form)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    let data = json_or_text(&text);
    Ok(json!({
        "status": status.as_u16(),
        "ok": status.is_success(),
        "data": data
    }))
}

/// Синтез речи через /api/voice/synthesize. Возвращает байты аудио.
#[tauri::command]
async fn voice_synthesize(
    app: AppHandle,
    url: String,
    token: String,
    body: Option<Value>,
) -> Result<Value, String> {
    let parsed_url = url::Url::parse(&url).map_err(|_| "Invalid URL")?;
    ensure_allowed_host(&app, &parsed_url)?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;

    let payload = body.unwrap_or_else(|| json!({}));
    let response = client
        .post(parsed_url)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {token}"))
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let status = response.status();
    if status.is_success() {
        let bytes = response.bytes().await.map_err(|e| e.to_string())?;
        Ok(json!({
            "status": status.as_u16(),
            "ok": true,
            "audio": bytes.to_vec()
        }))
    } else {
        let text = response.text().await.map_err(|e| e.to_string())?;
        Ok(json!({
            "status": status.as_u16(),
            "ok": false,
            "data": json_or_text(&text)
        }))
    }
}

#[tauri::command]
async fn upload_firmware(
    url: String,
    file_bytes: Vec<u8>,
    headers: Option<HashMap<String, String>>,
    hmac_key: Option<String>,
    hmac_id: Option<String>,
) -> Result<String, String> {
    // 1. Проверяем URL на валидность и локальный IP (как в вашем secure_request)
    let parsed_url = url::Url::parse(&url).map_err(|_| "Invalid URL")?;
    let host = parsed_url.host_str().ok_or("No host in URL")?;

    if !is_private_ip(host) {
        return Err(format!("Access Denied: {} is not a local address", host));
    }

    // 2. Создаем клиент (увеличим таймаут, так как прошивка может весить много и слаться дольше 5 секунд)
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    // 3. Заголовки: явные + admin-HMAC с привязкой хэша тела (OTA)
    let mut hdrs = headers.unwrap_or_default();
    if let Some(key) = hmac_key.as_deref() {
        let id = hmac_id.as_deref().unwrap_or("admin");
        let sig = build_hmac_headers("POST", &parsed_url, &file_bytes, key, id, true)?;
        hdrs.extend(sig);
    }

    // 4. Отправляем бинарные данные напрямую через .body() (аналог --data-binary)
    let request = client.post(&url)
        .header(reqwest::header::CONTENT_TYPE, "application/octet-stream")
        .body(file_bytes); // Передаем вектор байт напрямую

    let response = apply_headers(request, &hdrs)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    // 5. Получаем ответ как текст (устройства на прошивку часто отвечают "OK" или отправляют пустой ответ, а не JSON)
    let res_text = response.text().await.map_err(|e| e.to_string())?;

    Ok(res_text)
}

/// GET /api/storage/file?name=... — сырые байты файла.
/// Возвращает Vec<u8> (в JS приходит массивом чисел), чтобы не гонять файл через JSON.
#[tauri::command]
async fn fetch_storage_file(
    app: AppHandle,
    url: String,
    headers: Option<HashMap<String, String>>,
) -> Result<Vec<u8>, String> {
    let parsed_url = url::Url::parse(&url).map_err(|_| "Invalid URL")?;
    ensure_allowed_host(&app, &parsed_url)?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let mut request = client.get(parsed_url);
    if let Some(hdrs) = headers {
        request = apply_headers(request, &hdrs);
    }

    let response = request.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;

    if !status.is_success() {
        return Err(String::from_utf8_lossy(&bytes).to_string());
    }

    Ok(bytes.to_vec())
}

/// PUT /api/storage/file?name=... — загрузка/замена файла сырыми байтами.
#[tauri::command]
async fn upload_storage_file(
    app: AppHandle,
    url: String,
    bytes: Vec<u8>,
    headers: Option<HashMap<String, String>>,
) -> Result<Value, String> {
    let parsed_url = url::Url::parse(&url).map_err(|_| "Invalid URL")?;
    ensure_allowed_host(&app, &parsed_url)?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let mut request = client
        .put(parsed_url)
        .header(reqwest::header::CONTENT_TYPE, "application/octet-stream")
        .body(bytes);

    if let Some(hdrs) = headers {
        request = apply_headers(request, &hdrs);
    }

    let response = request.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;

    match serde_json::from_str::<Value>(&text) {
        Ok(value) => Ok(value),
        Err(_) => Err(format!("HTTP {}: {}", status.as_u16(), text)),
    }
}

/// POST /api/storage/format — форматирование раздела с подтверждением.
#[tauri::command]
async fn format_storage(
    app: AppHandle,
    url: String,
    headers: Option<HashMap<String, String>>,
) -> Result<Value, String> {
    let parsed_url = url::Url::parse(&url).map_err(|_| "Invalid URL")?;
    ensure_allowed_host(&app, &parsed_url)?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    let mut request = client
        .post(parsed_url)
        .header("X-UMNI-Confirm", "FORMAT");

    if let Some(hdrs) = headers {
        request = apply_headers(request, &hdrs);
    }

    let response = request.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;

    match serde_json::from_str::<Value>(&text) {
        Ok(value) => Ok(value),
        Err(_) => Err(format!("HTTP {}: {}", status.as_u16(), text)),
    }
}

/// Сохранение скачанных байтов на диск (путь выбирает пользователь в диалоге).
#[tauri::command]
async fn save_local_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
    let path = std::path::PathBuf::from(path);
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    std::fs::write(path, bytes).map_err(|e| e.to_string())
}

fn emit_devices_snapshot(app: &AppHandle, devices: &Mutex<HashMap<String, DiscoveredDevice>>) {
    let snapshot: Vec<Value> = match devices.lock() {
        Ok(map) => map
            .values()
            .map(|d| {
                json!({
                    "hostname": d.hostname,
                    "ips": d.ips,
                    "txt": d.txt,
                })
            })
            .collect(),
        Err(_) => return,
    };
    let _ = app.emit("devices-snapshot", snapshot);
}

/// Запускает фоновый browse и отправку снимка устройств (при изменениях и раз в минуту).
/// Повторные вызовы ничего не делают.
fn start_discovery(app: AppHandle, state: &MdnsState) -> Result<(), String> {
    if state.started.swap(true, Ordering::SeqCst) {
        return Ok(());
    }

    let fail = |e: String| {
        state.started.store(false, Ordering::SeqCst);
        e
    };

    let daemon = ServiceDaemon::new().map_err(|e| fail(e.to_string()))?;
    let receiver = daemon.browse(MDNS_SERVICE).map_err(|e| fail(e.to_string()))?;
    *state.daemon.lock().map_err(|_| fail("Failed to lock mDNS state".into()))? = Some(daemon);

    let devices = Arc::clone(&state.devices);
    let app_events = app.clone();
    std::thread::spawn(move || {
        while let Ok(event) = receiver.recv() {
            match event {
                ServiceEvent::ServiceResolved(info) => {
                    let fullname = info.get_fullname().to_string();
                    let hostname = info.get_hostname().replace(".local.", ".local");
                    let ips: Vec<String> = info
                        .get_addresses()
                        .iter()
                        .map(|ip| ip.to_string())
                        .collect();

                    let mut txt_data = HashMap::new();
                    for item in info.get_properties().iter() {
                        txt_data.insert(item.key().to_string(), item.val_str().to_string());
                    }

                    if let Ok(mut map) = devices.lock() {
                        map.insert(
                            fullname.clone(),
                            DiscoveredDevice {
                                hostname: hostname.clone(),
                                ips: ips.clone(),
                                txt: txt_data.clone(),
                            },
                        );
                    }

                    let _ = app_events.emit("device-found", (fullname, hostname, ips, txt_data));
                    emit_devices_snapshot(&app_events, &devices);
                }
                ServiceEvent::ServiceRemoved(_, fullname) => {
                    if let Ok(mut map) = devices.lock() {
                        map.remove(&fullname);
                    }
                    emit_devices_snapshot(&app_events, &devices);
                }
                _ => {}
            }
        }
    });

    let devices = Arc::clone(&state.devices);
    let generation_state = Arc::clone(&state.generation);
    let my_generation = generation_state.load(Ordering::SeqCst);
    std::thread::spawn(move || loop {
        std::thread::sleep(SNAPSHOT_INTERVAL);
        if generation_state.load(Ordering::SeqCst) != my_generation {
            break;
        }
        emit_devices_snapshot(&app, &devices);
    });

    Ok(())
}

/// Полный перезапуск mDNS: новый демон, пустой кэш, новый browse.
/// Нужен после сна/фона на Android: сокеты и кэш mDNS часто остаются протухшими.
fn restart_discovery(app: AppHandle, state: &MdnsState) -> Result<(), String> {
    let old = state.daemon.lock().map_err(|_| "Failed to lock mDNS state")?.take();
    if let Some(old) = old {
        let _ = old.shutdown();
    }
    state.devices.lock().map_err(|_| "Failed to lock mDNS cache")?.clear();
    state.generation.fetch_add(1, Ordering::SeqCst);
    state.started.store(false, Ordering::SeqCst);
    start_discovery(app, state)
}

#[tauri::command]
fn start_mdns_discovery(app: AppHandle, state: State<'_, MdnsState>) -> Result<(), String> {
    start_discovery(app, &state)
}

#[tauri::command]
fn restart_mdns_discovery(app: AppHandle, state: State<'_, MdnsState>) -> Result<(), String> {
    restart_discovery(app, &state)
}

/// Запускает syslog UDP-листенер на указанном порту.
/// Порт приходит из store фронтенда (там же хранится между перезапусками).
/// Если списки устройств пусты — пакеты принимаются от всех (для первого запуска).
/// device_tokens: map hostname/ip -> webserver token; если токен есть, событие должно быть подписано.
#[tauri::command]
fn start_syslog_listener(
    app: AppHandle,
    state: State<'_, SyslogState>,
    port: u16,
    allowed_hosts: Option<Vec<String>>,
    allowed_ips: Option<Vec<String>>,
    device_tokens: Option<HashMap<String, String>>,
) -> Result<(), String> {
    if port == 0 {
        return Err("Syslog port must be in 1..=65535".into());
    }
    // Остановим предыдущий листенер и дождёмся закрытия его сокета,
    // иначе повторный bind на Windows упадёт с "address already in use".
    let old = state.0.lock().map_err(|_| "Failed to lock syslog state")?.take();
    if let Some(old) = old {
        old.stop.store(true, Ordering::SeqCst);
        let _ = old.handle.join();
    }

    let socket = UdpSocket::bind(("0.0.0.0", port)).map_err(|e| {
        let err = format!("Failed to bind UDP port {}: {}", port, e);
        let _ = app.emit("syslog-status", format!("error: {}", err));
        err
    })?;
    socket
        .set_read_timeout(Some(Duration::from_millis(250)))
        .map_err(|e| e.to_string())?;

    let allowed_hosts: HashSet<String> = allowed_hosts
        .unwrap_or_default()
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect();
    let allowed_ips: HashSet<String> = allowed_ips
        .unwrap_or_default()
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect();
    let device_tokens: HashMap<String, String> = device_tokens
        .unwrap_or_default()
        .into_iter()
        .filter(|(k, v)| !k.is_empty() && !v.is_empty())
        .collect();
    let filter_enabled = !allowed_hosts.is_empty() || !allowed_ips.is_empty();

    let stop = Arc::new(AtomicBool::new(false));
    let stop_thread = Arc::clone(&stop);
    let app_thread = app.clone();

    let handle = std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        let mut replay_cache: HashMap<String, u64> = HashMap::new();
        let _ = app_thread.emit("syslog-status", "listening");

        while !stop_thread.load(Ordering::SeqCst) {
            let (len, from) = match socket.recv_from(&mut buf) {
                Ok(v) => v,
                Err(ref e)
                    if e.kind() == std::io::ErrorKind::WouldBlock
                        || e.kind() == std::io::ErrorKind::TimedOut =>
                {
                    continue;
                }
                Err(e) => {
                    let _ = app_thread.emit("syslog-status", format!("error: {}", e));
                    break;
                }
            };

            let packet = String::from_utf8_lossy(&buf[..len]);
            let Some((hostname, tag, data)) = parse_syslog_packet(&packet) else {
                continue;
            };

            let source_ip = from.ip().to_string();
            if filter_enabled
                && !allowed_hosts.contains(&hostname)
                && !allowed_ips.contains(&source_ip)
            {
                continue;
            }

            let token = device_tokens
                .get(&hostname)
                .or_else(|| device_tokens.get(&source_ip));

            let (event, payload_data, verified) = if is_signed_syslog_envelope(&data) {
                let Some(token) = token else {
                    continue;
                };
                if let Err(e) = verify_syslog_hmac(&data, token, &mut replay_cache) {
                    let _ = app_thread.emit("syslog-status", format!("auth_drop: {} {}", hostname, e));
                    continue;
                }
                let event = data
                    .get("event")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&tag)
                    .to_string();
                let payload_data = data.get("data").cloned().unwrap_or(Value::Null);
                (event, payload_data, true)
            } else {
                if token.is_some() {
                    let _ = app_thread.emit(
                        "syslog-status",
                        format!("auth_drop: {} unsigned while token configured", hostname),
                    );
                    continue;
                }
                (tag.clone(), data, false)
            };

            // TODO: место под уведомления здесь (tauri-plugin-notification уже подключён).
            // let _ = tauri_plugin_notification::NotificationExt::notification(...)
            //     .title(&format!("{}: {}", hostname, tag))
            //     .body(&data.to_string())
            //     .show();

            let payload = json!({
                "event": event,
                "transport": "syslog",
                "tag": tag,
                "hostname": hostname,
                "sourceIp": source_ip,
                "data": payload_data,
                "verified": verified
            });

            let _ = app_thread.emit("syslog-data", payload);
        }

        let _ = app_thread.emit("syslog-status", "stopped");
    });

    {
        let mut lock = state.0.lock().map_err(|_| "Failed to lock syslog state")?;
        *lock = Some(SyslogRunner { stop, handle });
    }

    Ok(())
}

#[tauri::command]
fn stop_syslog_listener(state: State<'_, SyslogState>) -> Result<(), String> {
    let old = state.0.lock().map_err(|_| "Failed to lock syslog state")?.take();
    if let Some(runner) = old {
        runner.stop.store(true, Ordering::SeqCst);
        let _ = runner.handle.join();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_onewire_syslog() {
        let line = r#"<14>umni-4803a0 onewire: {"timestamp":1795358803854,"capability":"onewire","serial":"6000000054760328","value":22.9375}"#;
        let (hostname, tag, data) = parse_syslog_packet(line).expect("packet must parse");
        assert_eq!(hostname, "umni-4803a0");
        assert_eq!(tag, "onewire");
        assert_eq!(data["capability"], "onewire");
        assert_eq!(data["value"], 22.9375);
    }

    #[test]
    fn ignores_non_json_payload() {
        assert!(parse_syslog_packet("<14>host tag: not a json").is_none());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(SyslogState(Mutex::new(None)))
        .manage(MdnsState::new())
        .plugin(tauri_plugin_store::Builder::new().build())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let state = app.state::<MdnsState>();
            if let Err(e) = start_discovery(app.handle().clone(), &state) {
                log::error!("mDNS discovery failed: {e}");
            }
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            start_mdns_discovery,
            restart_mdns_discovery,
            secure_request,
            smart_server_request,
            save_smart_server_secret,
            load_smart_server_secret,
            clear_smart_server_secret,
            voice_transcribe,
            voice_synthesize,
            upload_firmware,
            fetch_storage_file,
            upload_storage_file,
            format_storage,
            save_local_file,
            start_syslog_listener,
            stop_syslog_listener
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
