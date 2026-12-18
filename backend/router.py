"""Tribo Mail — Backend FastAPI + SQLite + IMAP/SMTP (100% Python, zero PHP).

Montado automaticamente em /api/apps/tribo-os--2b1492c4ae9f5710b28a4ad83d871045/...
"""
from __future__ import annotations

import base64
import email
import email.header
import email.utils
import hashlib
import hmac
import html as html_lib
import imaplib
import json
import mimetypes
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import time
import uuid
from email.message import EmailMessage
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel

router = APIRouter()

DATA_DIR = Path(os.environ.get("TRIBO_MAIL_DIR", "/var/tmp/tribo-mail"))
DB_PATH = DATA_DIR / "mail.db"
KEY_PATH = DATA_DIR / ".secret.key"
ATTACH_DIR = DATA_DIR / "attachments"


def _secret_key() -> bytes:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(DATA_DIR, 0o700)
    except OSError:
        pass
    if KEY_PATH.is_file():
        return KEY_PATH.read_bytes()
    key = secrets.token_bytes(32)
    fd = os.open(str(KEY_PATH), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, key)
    finally:
        os.close(fd)
    return key


def _keystream(key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        out.extend(hashlib.sha256(key + nonce + counter.to_bytes(4, "big")).digest())
        counter += 1
    return bytes(out[:length])


def _encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    if plaintext.startswith("enc:v1:"):
        return plaintext
    key = _secret_key()
    nonce = secrets.token_bytes(16)
    raw = plaintext.encode("utf-8")
    stream = _keystream(key, nonce, len(raw))
    ct = bytes(a ^ b for a, b in zip(raw, stream))
    mac = hmac.new(key, nonce + ct, hashlib.sha256).digest()
    token = base64.urlsafe_b64encode(nonce + mac + ct).decode("ascii")
    return f"enc:v1:{token}"


def _decrypt_secret(stored: str | None) -> str:
    if not stored:
        return ""
    if not stored.startswith("enc:v1:"):
        # Legacy plaintext fallback (will be re-encrypted on next save)
        return stored
    key = _secret_key()
    blob = base64.urlsafe_b64decode(stored[7:].encode("ascii"))
    nonce, mac, ct = blob[:16], blob[16:48], blob[48:]
    expected = hmac.new(key, nonce + ct, hashlib.sha256).digest()
    if not hmac.compare_digest(mac, expected):
        raise ValueError("Falha de integridade ao descriptografar credencial.")
    stream = _keystream(key, nonce, len(ct))
    return bytes(a ^ b for a, b in zip(ct, stream)).decode("utf-8")


def _db() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(DATA_DIR, 0o700)
    except OSError:
        pass
    conn = sqlite3.connect(str(DB_PATH), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL DEFAULT '',
            provider TEXT NOT NULL DEFAULT 'custom',
            imap_host TEXT NOT NULL,
            imap_port INTEGER NOT NULL DEFAULT 993,
            imap_tls TEXT NOT NULL DEFAULT 'ssl',
            smtp_host TEXT NOT NULL,
            smtp_port INTEGER NOT NULL DEFAULT 587,
            smtp_tls TEXT NOT NULL DEFAULT 'starttls',
            mirror_only INTEGER NOT NULL DEFAULT 1,
            color TEXT NOT NULL DEFAULT '#3b82f6',
            created_at TEXT NOT NULL,
            last_sync TEXT NOT NULL DEFAULT ''
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            folder TEXT NOT NULL DEFAULT 'inbox',
            uid TEXT NOT NULL DEFAULT '',
            thread_id TEXT NOT NULL,
            from_name TEXT NOT NULL DEFAULT '',
            from_email TEXT NOT NULL DEFAULT '',
            to_json TEXT NOT NULL DEFAULT '[]',
            cc_json TEXT NOT NULL DEFAULT '[]',
            subject TEXT NOT NULL DEFAULT '(sem assunto)',
            date TEXT NOT NULL,
            preview TEXT NOT NULL DEFAULT '',
            body TEXT NOT NULL DEFAULT '',
            body_html TEXT NOT NULL DEFAULT '',
            read INTEGER NOT NULL DEFAULT 0,
            starred INTEGER NOT NULL DEFAULT 0,
            labels_json TEXT NOT NULL DEFAULT '[]',
            attachments_json TEXT NOT NULL DEFAULT '[]',
            UNIQUE(account_id, folder, uid)
        )
    """)
    cols = {row[1] for row in conn.execute("PRAGMA table_info(messages)").fetchall()}
    if "body_html" not in cols:
        conn.execute("ALTER TABLE messages ADD COLUMN body_html TEXT NOT NULL DEFAULT ''")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS labels (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            name TEXT NOT NULL,
            remote_name TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '#3b82f6',
            UNIQUE(account_id, name)
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS trusted_image_domains (
            id TEXT PRIMARY KEY,
            pattern TEXT NOT NULL UNIQUE,
            mode TEXT NOT NULL DEFAULT 'domain',
            label TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)
    conn.commit()
    return conn


def _public_account(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "provider": row["provider"],
        "imapHost": row["imap_host"],
        "imapPort": row["imap_port"],
        "imapTls": row["imap_tls"],
        "smtpHost": row["smtp_host"],
        "smtpPort": row["smtp_port"],
        "smtpTls": row["smtp_tls"],
        "mirrorOnly": bool(row["mirror_only"]),
        "color": row["color"],
        "hasPassword": bool(row["password"]),
        "lastSync": row["last_sync"],
    }


def _safe_decode(raw: bytes, charset: str | None) -> str:
    for enc in (charset, "utf-8", "latin-1"):
        if not enc:
            continue
        try:
            return raw.decode(enc, errors="replace")
        except (LookupError, TypeError):
            continue
    return raw.decode("latin-1", errors="replace")


def _decode_header(val: str | None) -> str:
    if not val:
        return ""
    parts = email.header.decode_header(val)
    out = []
    for chunk, enc in parts:
        if isinstance(chunk, bytes):
            out.append(_safe_decode(chunk, enc))
        else:
            out.append(str(chunk))
    return "".join(out).strip()


_LABEL_PALETTE = (
    "#E67E22", "#3498DB", "#9B59B6", "#2ECC71", "#E74C3C",
    "#1ABC9C", "#F39C12", "#EC4899", "#6366F1", "#14B8A6",
)


def _label_color(name: str) -> str:
    h = int(hashlib.sha256(name.encode("utf-8", errors="ignore")).hexdigest()[:8], 16)
    return _LABEL_PALETTE[h % len(_LABEL_PALETTE)]


def _label_id(account_id: str, name: str) -> str:
    digest = hashlib.sha256(f"{account_id}:{name}".encode("utf-8", errors="ignore")).hexdigest()[:12]
    return f"lbl-{digest}"


def _decode_imap_utf7(raw: str) -> str:
    """Decodifica nomes de pastas IMAP em Modified UTF-7 (RFC 3501)."""
    if "&" not in raw:
        return raw
    out: list[str] = []
    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]
        if ch != "&":
            out.append(ch)
            i += 1
            continue
        end = raw.find("-", i + 1)
        if end == -1:
            out.append(raw[i:])
            break
        if end == i + 1:
            out.append("&")
        else:
            b64 = raw[i + 1:end].replace(",", "/")
            pad = (-len(b64)) % 4
            try:
                decoded = base64.b64decode(b64 + ("=" * pad)).decode("utf-16-be", errors="replace")
                out.append(decoded)
            except Exception:
                out.append(raw[i:end + 1])
        i = end + 1
    return "".join(out)


def _html_to_text(raw_html: str) -> str:
    if not raw_html:
        return ""
    cleaned = re.sub(r"(?is)<(script|style|head)[^>]*>.*?</\1>", " ", raw_html)
    cleaned = re.sub(r"(?i)<br\s*/?>", "\n", cleaned)
    cleaned = re.sub(r"(?i)</(p|div|li|tr|h[1-6])>", "\n", cleaned)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html_lib.unescape(cleaned)
    cleaned = re.sub(r"[ \t\r\f\v]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _extract_body_and_attachments(msg: email.message.Message) -> tuple[str, str, list[dict[str, Any]]]:
    text_body = ""
    html_body = ""
    attachments: list[dict[str, Any]] = []
    inline_cids: dict[str, str] = {}
    safe_inline_mimes = {"image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"}

    if msg.is_multipart():
        for part in msg.walk():
            ctype = (part.get_content_type() or "").lower()
            disp = str(part.get("Content-Disposition") or "").lower()
            cid = str(part.get("Content-ID") or "").strip().strip("<>")
            filename = part.get_filename()
            if cid and ctype in safe_inline_mimes:
                payload = part.get_payload(decode=True) or b""
                if 0 < len(payload) <= 262144:
                    b64 = base64.b64encode(payload).decode("ascii")
                    inline_cids[cid] = f"data:{ctype};base64,{b64}"
                continue
            if filename or "attachment" in disp:
                payload = part.get_payload(decode=True) or b""
                attachments.append({
                    "name": _decode_header(filename) or "anexo",
                    "size": len(payload),
                    "mime": ctype,
                })
                continue
            if ctype == "text/plain" and not text_body:
                payload = part.get_payload(decode=True) or b""
                text_body = _safe_decode(payload, part.get_content_charset())
            elif ctype == "text/html" and not html_body:
                payload = part.get_payload(decode=True) or b""
                html_body = _safe_decode(payload, part.get_content_charset())
    else:
        ctype = (msg.get_content_type() or "").lower()
        payload = msg.get_payload(decode=True) or b""
        decoded = _safe_decode(payload, msg.get_content_charset())
        if ctype == "text/html":
            html_body = decoded
        else:
            text_body = decoded

    if html_body and inline_cids:
        for cid, data_uri in inline_cids.items():
            html_body = html_body.replace(f"cid:{cid}", data_uri)

    if not text_body and html_body:
        text_body = _html_to_text(html_body)

    return text_body.strip(), html_body.strip(), attachments


def _connect_imap(host: str, port: int, tls_mode: str, user: str, password: str):
    ctx = ssl.create_default_context()
    if tls_mode == "ssl":
        imap = imaplib.IMAP4_SSL(host, port, ssl_context=ctx, timeout=10)
    else:
        imap = imaplib.IMAP4(host, port, timeout=10)
        imap.starttls(ssl_context=ctx)
    imap.login(user, password)
    return imap


def _connect_smtp(host: str, port: int, tls_mode: str, user: str, password: str):
    ctx = ssl.create_default_context()
    if tls_mode == "ssl":
        smtp = smtplib.SMTP_SSL(host, port, context=ctx, timeout=10)
    else:
        smtp = smtplib.SMTP(host, port, timeout=10)
        smtp.ehlo()
        smtp.starttls(context=ctx)
        smtp.ehlo()
    smtp.login(user, password)
    return smtp


class AccountPayload(BaseModel):
    id: str = ""
    name: str
    email: str
    password: str = ""
    provider: str = "custom"
    imapHost: str
    imapPort: int = 993
    imapTls: str = "ssl"
    smtpHost: str
    smtpPort: int = 587
    smtpTls: str = "starttls"
    mirrorOnly: bool = True
    color: str = "#3b82f6"


class AttachmentUpload(BaseModel):
    name: str
    mime: str = "application/octet-stream"
    contentBase64: str


class SendPayload(BaseModel):
    accountId: str
    to: list[str]
    cc: list[str] = []
    subject: str
    body: str
    attachments: list[AttachmentUpload] = []


class MessageUpdatePayload(BaseModel):
    ids: list[str]
    read: bool | None = None
    starred: bool | None = None
    folder: str | None = None
    labels: list[str] | None = None


class DraftPayload(BaseModel):
    id: str = ""
    accountId: str
    threadId: str = ""
    to: list[str] = []
    cc: list[str] = []
    subject: str = "(sem assunto)"
    body: str = ""


class ImageDomainPayload(BaseModel):
    pattern: str
    mode: str = "domain"  # 'domain' | 'regex'
    label: str = ""


@router.get("/accounts")
def list_accounts():
    conn = _db()
    try:
        rows = conn.execute("SELECT * FROM accounts ORDER BY created_at ASC").fetchall()
        return {"accounts": [_public_account(r) for r in rows]}
    finally:
        conn.close()


@router.post("/accounts")
def save_account(payload: AccountPayload):
    email_addr = payload.email.strip().lower()
    if "@" not in email_addr:
        raise HTTPException(422, "Endereço de e-mail inválido.")
    conn = _db()
    try:
        existing = None
        if payload.id:
            existing = conn.execute("SELECT * FROM accounts WHERE id = ?", (payload.id,)).fetchone()
        if not existing:
            existing = conn.execute("SELECT * FROM accounts WHERE email = ?", (email_addr,)).fetchone()
        acc_id = existing["id"] if existing else (payload.id or f"acc-{uuid.uuid4().hex[:10]}")
        raw_pw = payload.password if payload.password else (_decrypt_secret(existing["password"]) if existing else "")
        password = _encrypt_secret(raw_pw) if raw_pw else ""
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        if existing:
            conn.execute("""
                UPDATE accounts
                SET name=?, email=?, password=?, provider=?,
                    imap_host=?, imap_port=?, imap_tls=?,
                    smtp_host=?, smtp_port=?, smtp_tls=?,
                    mirror_only=?, color=?
                WHERE id=?
            """, (
                payload.name.strip() or email_addr, email_addr, password, payload.provider,
                payload.imapHost.strip(), int(payload.imapPort), payload.imapTls,
                payload.smtpHost.strip(), int(payload.smtpPort), payload.smtpTls,
                int(payload.mirrorOnly), payload.color or "#3b82f6", acc_id,
            ))
        else:
            conn.execute("""
                INSERT INTO accounts (id, name, email, password, provider, imap_host, imap_port, imap_tls, smtp_host, smtp_port, smtp_tls, mirror_only, color, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                acc_id, payload.name.strip() or email_addr, email_addr, password, payload.provider,
                payload.imapHost.strip(), int(payload.imapPort), payload.imapTls,
                payload.smtpHost.strip(), int(payload.smtpPort), payload.smtpTls,
                int(payload.mirrorOnly), payload.color or "#3b82f6", now,
            ))
        conn.commit()
        row = conn.execute("SELECT * FROM accounts WHERE id = ?", (acc_id,)).fetchone()
        return {"ok": True, "account": _public_account(row)}
    finally:
        conn.close()


@router.delete("/accounts/{account_id}")
def delete_account(account_id: str):
    conn = _db()
    try:
        conn.execute("DELETE FROM messages WHERE account_id = ?", (account_id,))
        conn.execute("DELETE FROM labels WHERE account_id = ?", (account_id,))
        conn.execute("DELETE FROM accounts WHERE id = ?", (account_id,))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


@router.post("/accounts/test")
def test_account(payload: AccountPayload):
    pwd = payload.password
    if not pwd:
        conn = _db()
        try:
            row = None
            if payload.id:
                row = conn.execute("SELECT password FROM accounts WHERE id = ?", (payload.id,)).fetchone()
            if not row and payload.email:
                row = conn.execute("SELECT password FROM accounts WHERE email = ?", (payload.email.strip().lower(),)).fetchone()
            if row and row["password"]:
                pwd = _decrypt_secret(row["password"])
        finally:
            conn.close()
    if not pwd:
        raise HTTPException(400, "Informe a senha (ou Senha de Aplicativo) para testar a conexão.")
    try:
        imap = _connect_imap(payload.imapHost.strip(), int(payload.imapPort), payload.imapTls, payload.email.strip(), pwd)
        try:
            typ, data = imap.select("INBOX", readonly=True)
            total = int(data[0]) if typ == "OK" and data and data[0] else 0
        finally:
            imap.logout()
    except Exception as exc:
        raise HTTPException(400, f"Falha IMAP ({payload.imapHost}:{payload.imapPort}): {exc}")

    try:
        smtp = _connect_smtp(payload.smtpHost.strip(), int(payload.smtpPort), payload.smtpTls, payload.email.strip(), pwd)
        smtp.quit()
    except Exception as exc:
        raise HTTPException(400, f"IMAP OK ({total} mensagens), mas falha SMTP ({payload.smtpHost}:{payload.smtpPort}): {exc}")

    return {"ok": True, "inboxCount": total, "detail": f"IMAP e SMTP autenticados com sucesso! ({total} mensagens na Caixa de Entrada)"}


def _discover_imap_folders(imap) -> tuple[dict[str, str], list[tuple[str, str]]]:
    """Mapeia pastas padrão (inbox, sent, drafts, spam, trash) e retorna marcadores/pastas reais do usuário."""
    mapping: dict[str, str] = {"inbox": "INBOX"}
    custom_labels: list[tuple[str, str]] = []
    typ, boxes = imap.list()
    if typ != "OK" or not boxes:
        return mapping, custom_labels
    fallbacks = {
        "sent": ("sent", "enviados", "sent mail", "sent items", "e-mails enviados"),
        "drafts": ("draft", "rascunhos", "drafts"),
        "spam": ("spam", "junk", "lixo eletrônico", "bulk"),
        "trash": ("trash", "lixeira", "deleted", "bin", "itens excluídos"),
    }
    special_map = {
        "\\sent": "sent",
        "\\drafts": "drafts",
        "\\junk": "spam",
        "\\trash": "trash",
    }
    ignored_system_flags = {"\\all", "\\important", "\\flagged", "\\sent", "\\drafts", "\\junk", "\\trash"}
    parsed_boxes: list[tuple[str, str]] = []
    for raw in boxes:
        if not isinstance(raw, bytes):
            continue
        line = raw.decode("utf-8", errors="replace")
        if ")" not in line:
            continue
        flags_part, rest = line.split(")", 1)
        flags_lower = flags_part.lower()
        rest = rest.strip()
        parts = rest.split(" ", 1)
        if len(parts) < 2:
            continue
        mbox = parts[1].strip()
        if mbox.startswith('"') and mbox.endswith('"'):
            mbox = mbox[1:-1]
        if "\\noselect" in flags_lower:
            continue
        parsed_boxes.append((flags_lower, mbox))
        for flag, key in special_map.items():
            if flag in flags_lower and key not in mapping:
                mapping[key] = mbox
    for key, names in fallbacks.items():
        if key in mapping:
            continue
        for _, mbox in parsed_boxes:
            low = _decode_imap_utf7(mbox).lower().split("/")[-1]
            if any(n in low for n in names):
                mapping[key] = mbox
                break

    mapped_boxes = {v.lower() for v in mapping.values()}
    seen_names: set[str] = set()
    for flags_lower, mbox in parsed_boxes:
        if mbox.lower() in mapped_boxes or mbox.upper() == "INBOX":
            continue
        if any(f in flags_lower for f in ignored_system_flags):
            continue
        decoded = _decode_imap_utf7(mbox).strip()
        low_dec = decoded.lower()
        if not decoded or low_dec.startswith("[gmail]") or low_dec in ("notes", "chats"):
            continue
        if low_dec in seen_names:
            continue
        seen_names.add(low_dec)
        custom_labels.append((decoded, mbox))

    return mapping, custom_labels


def _parse_gm_labels(meta_text: str) -> list[str]:
    """Extrai marcadores reais do Gmail de `X-GM-LABELS (...)`, ignorando flags de sistema (`\\...`)."""
    m = re.search(r"X-GM-LABELS\s*\(([^)]*)\)", meta_text, flags=re.IGNORECASE)
    if not m:
        return []
    inner = m.group(1)
    tokens = re.findall(r'"((?:\\.|[^"\\])*)"|([^\s()]+)', inner)
    out: list[str] = []
    for quoted, bare in tokens:
        raw = quoted if quoted else bare
        if not raw:
            continue
        raw = raw.replace('\\"', '"').replace("\\\\", "\\")
        if raw.startswith("\\"):
            continue
        decoded = _decode_imap_utf7(raw).strip()
        if decoded and not decoded.lower().startswith("[gmail]"):
            out.append(decoded)
    return out


def _upsert_account_label(conn: sqlite3.Connection, account_id: str, name: str, remote_name: str = "") -> str:
    lid = _label_id(account_id, name)
    conn.execute("""
        INSERT OR IGNORE INTO labels (id, account_id, name, remote_name, color)
        VALUES (?, ?, ?, ?, ?)
    """, (lid, account_id, name, remote_name or name, _label_color(name)))
    return lid


def _quote_mbox(mbox: str) -> str:
    escaped = mbox.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


@router.post("/accounts/{account_id}/sync")
def sync_account(account_id: str, folder: str = "inbox", limit: int = 20):
    folder_key = folder.strip().lower()
    if folder_key not in ("inbox", "sent", "drafts", "spam", "trash"):
        folder_key = "inbox"
    conn = _db()
    try:
        acc = conn.execute("SELECT * FROM accounts WHERE id = ?", (account_id,)).fetchone()
        if not acc:
            raise HTTPException(404, "Conta não encontrada.")
        if not acc["password"]:
            raise HTTPException(400, "Conta sem senha salva. Edite a conta e informe a senha.")
        pwd = _decrypt_secret(acc["password"])

        synced = 0
        imap = _connect_imap(acc["imap_host"], int(acc["imap_port"]), acc["imap_tls"], acc["email"], pwd)
        try:
            folders, custom_labels = _discover_imap_folders(imap)
            if folder_key == "inbox":
                for label_name, remote_name in custom_labels:
                    _upsert_account_label(conn, account_id, label_name, remote_name)
            remote_box = folders.get(folder_key)
            if not remote_box:
                return {"ok": True, "folder": folder_key, "synced": 0, "skipped": True}
            typ, _ = imap.select(_quote_mbox(remote_box), readonly=True)
            if typ != "OK":
                return {"ok": True, "folder": folder_key, "synced": 0, "skipped": True}
            typ, data = imap.uid("search", None, "ALL")
            uids = (data[0].split() if typ == "OK" and data and data[0] else [])
            supports_gm_labels = "gmail" in (acc["imap_host"] or "").lower()
            for raw_uid in reversed(uids[-min(max(limit, 1), 40):]):
                uid = raw_uid.decode("ascii", errors="ignore")
                existing = conn.execute(
                    "SELECT id, body_html FROM messages WHERE account_id=? AND folder=? AND uid=?",
                    (account_id, folder_key, uid),
                ).fetchone()
                if existing and existing["body_html"]:
                    continue
                fetch_spec = "(RFC822 FLAGS X-GM-LABELS)" if supports_gm_labels else "(RFC822 FLAGS)"
                ftyp, fdata = imap.uid("fetch", raw_uid, fetch_spec)
                if ftyp != "OK" and supports_gm_labels:
                    supports_gm_labels = False
                    ftyp, fdata = imap.uid("fetch", raw_uid, "(RFC822 FLAGS)")
                if ftyp != "OK" or not fdata or not isinstance(fdata[0], tuple):
                    continue
                raw_msg = fdata[0][1]
                meta_text = fdata[0][0].decode("latin1", errors="ignore")
                parsed = email.message_from_bytes(raw_msg)
                from_name, from_email = email.utils.parseaddr(parsed.get("From", ""))
                from_name = _decode_header(from_name) or from_email
                subject = _decode_header(parsed.get("Subject")) or "(sem assunto)"
                date_hdr = parsed.get("Date")
                try:
                    dt = email.utils.parsedate_to_datetime(date_hdr)
                    iso_date = dt.isoformat()
                except Exception:
                    iso_date = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                body_text, body_html, attachments = _extract_body_and_attachments(parsed)
                preview = " ".join(body_text.split())[:140]
                msg_id = f"imap-{account_id}-{folder_key}-{uid}"
                is_read = 1 if ("\\Seen" in meta_text or folder_key in ("sent", "drafts")) else 0
                is_starred = 1 if "\\Flagged" in meta_text else 0
                msg_label_ids: list[str] = []
                for lname in _parse_gm_labels(meta_text):
                    msg_label_ids.append(_upsert_account_label(conn, account_id, lname))
                to_list = [{"name": _decode_header(n) or e, "email": e} for n, e in email.utils.getaddresses([parsed.get("To", "")]) if e]
                if existing:
                    conn.execute("""
                        UPDATE messages
                        SET preview=?, body=?, body_html=?, labels_json=?, attachments_json=?
                        WHERE id=?
                    """, (
                        preview, body_text[:65000], body_html[:250000],
                        json.dumps(msg_label_ids), json.dumps(attachments), existing["id"],
                    ))
                else:
                    conn.execute("""
                        INSERT OR IGNORE INTO messages
                        (id, account_id, folder, uid, thread_id, from_name, from_email, to_json, cc_json, subject, date, preview, body, body_html, read, starred, labels_json, attachments_json)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (
                        msg_id, account_id, folder_key, uid, msg_id, from_name, from_email,
                        json.dumps(to_list), subject, iso_date, preview, body_text[:65000], body_html[:250000],
                        is_read, is_starred, json.dumps(msg_label_ids), json.dumps(attachments),
                    ))
                synced += 1
        finally:
            try:
                imap.logout()
            except Exception:
                pass

        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        conn.execute("UPDATE accounts SET last_sync = ? WHERE id = ?", (now, account_id))
        conn.commit()
        return {"ok": True, "folder": folder_key, "remoteBox": remote_box, "synced": synced, "lastSync": now}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(500, f"Erro ao sincronizar IMAP ({folder_key}): {exc}")
    finally:
        conn.close()


@router.get("/labels")
def list_labels(account_id: str | None = None):
    conn = _db()
    try:
        if account_id:
            rows = conn.execute(
                "SELECT * FROM labels WHERE account_id = ? ORDER BY name COLLATE NOCASE ASC",
                (account_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM labels ORDER BY name COLLATE NOCASE ASC").fetchall()
        return {
            "labels": [
                {
                    "id": r["id"],
                    "accountId": r["account_id"],
                    "name": r["name"],
                    "remoteName": r["remote_name"],
                    "color": r["color"],
                }
                for r in rows
            ]
        }
    finally:
        conn.close()


@router.get("/security/image-domains")
def list_trusted_image_domains():
    conn = _db()
    try:
        rows = conn.execute("SELECT * FROM trusted_image_domains ORDER BY created_at DESC").fetchall()
        return {
            "rules": [
                {
                    "id": r["id"],
                    "pattern": r["pattern"],
                    "mode": r["mode"],
                    "label": r["label"],
                    "createdAt": r["created_at"],
                }
                for r in rows
            ]
        }
    finally:
        conn.close()


@router.post("/security/image-domains")
def add_trusted_image_domain(payload: ImageDomainPayload):
    pattern = payload.pattern.strip()
    mode = payload.mode.strip().lower()
    if mode not in ("domain", "regex"):
        raise HTTPException(422, "Modo inválido: use 'domain' ou 'regex'.")
    if not pattern:
        raise HTTPException(422, "Informe um domínio ou expressão regular.")
    if mode == "domain":
        pattern = re.sub(r"^https?://", "", pattern, flags=re.IGNORECASE).split("/")[0].strip().lower()
        if not re.match(r"^(\*\.)?[a-z0-9.-]+\.[a-z]{2,}$", pattern):
            raise HTTPException(422, f"Domínio inválido: '{pattern}'. Exemplos: github.com ou *.googleusercontent.com")
    else:
        if len(pattern) > 200:
            raise HTTPException(422, "Regex muito longa (máximo 200 caracteres).")
        try:
            re.compile(pattern)
        except re.error as exc:
            raise HTTPException(422, f"Regex inválida: {exc}")

    conn = _db()
    try:
        existing = conn.execute("SELECT * FROM trusted_image_domains WHERE pattern = ?", (pattern,)).fetchone()
        if existing:
            return {
                "ok": True,
                "rule": {
                    "id": existing["id"],
                    "pattern": existing["pattern"],
                    "mode": existing["mode"],
                    "label": existing["label"],
                    "createdAt": existing["created_at"],
                },
            }
        rid = f"dom-{uuid.uuid4().hex[:10]}"
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        conn.execute(
            "INSERT INTO trusted_image_domains (id, pattern, mode, label, created_at) VALUES (?, ?, ?, ?, ?)",
            (rid, pattern, mode, payload.label.strip(), now),
        )
        conn.commit()
        return {
            "ok": True,
            "rule": {"id": rid, "pattern": pattern, "mode": mode, "label": payload.label.strip(), "createdAt": now},
        }
    finally:
        conn.close()


@router.delete("/security/image-domains/{rule_id}")
def delete_trusted_image_domain(rule_id: str):
    conn = _db()
    try:
        conn.execute("DELETE FROM trusted_image_domains WHERE id = ?", (rule_id,))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


@router.get("/messages")
def list_messages(account_id: str | None = None, folder: str | None = None):
    conn = _db()
    try:
        q = "SELECT * FROM messages WHERE 1=1"
        args: list[Any] = []
        if account_id:
            q += " AND account_id = ?"
            args.append(account_id)
        if folder:
            q += " AND folder = ?"
            args.append(folder)
        q += " ORDER BY date DESC LIMIT 200"
        rows = conn.execute(q, args).fetchall()
        msgs = []
        for r in rows:
            msgs.append({
                "id": r["id"],
                "accountId": r["account_id"],
                "folder": r["folder"],
                "threadId": r["thread_id"],
                "from": {"name": r["from_name"], "email": r["from_email"]},
                "to": json.loads(r["to_json"] or "[]"),
                "cc": json.loads(r["cc_json"] or "[]"),
                "subject": r["subject"],
                "date": r["date"],
                "preview": r["preview"],
                "body": r["body"],
                "bodyHtml": r["body_html"] or "",
                "read": bool(r["read"]),
                "starred": bool(r["starred"]),
                "important": False,
                "labels": json.loads(r["labels_json"] or "[]"),
                "attachments": json.loads(r["attachments_json"] or "[]"),
            })
        return {"messages": msgs}
    finally:
        conn.close()


def _safe_attach_dir(msg_id: str) -> Path:
    safe = re.sub(r"[^a-zA-Z0-9._-]", "_", msg_id)[:120]
    d = ATTACH_DIR / safe
    d.mkdir(parents=True, exist_ok=True)
    return d


def _apply_imap_mutation(acc: sqlite3.Row, rows: list[sqlite3.Row], payload: MessageUpdatePayload) -> str | None:
    """Espelha alterações de flags (lida/estrela) e pasta (lixeira/spam/arquivo) no servidor IMAP."""
    imap_rows = [r for r in rows if r["uid"] and r["uid"].isdigit()]
    if not imap_rows or not acc["password"]:
        return None
    try:
        pwd = _decrypt_secret(acc["password"])
        imap = _connect_imap(acc["imap_host"], int(acc["imap_port"]), acc["imap_tls"], acc["email"], pwd)
        try:
            folders, _ = _discover_imap_folders(imap)
            by_folder: dict[str, list[sqlite3.Row]] = {}
            for r in imap_rows:
                by_folder.setdefault(r["folder"], []).append(r)

            for src_folder, items in by_folder.items():
                src_box = folders.get(src_folder)
                if not src_box:
                    continue
                typ, _ = imap.select(_quote_mbox(src_box), readonly=False)
                if typ != "OK":
                    continue
                uid_set = ",".join(r["uid"] for r in items)
                if payload.read is not None:
                    imap.uid("store", uid_set, "+FLAGS.SILENT" if payload.read else "-FLAGS.SILENT", "(\\Seen)")
                if payload.starred is not None:
                    imap.uid("store", uid_set, "+FLAGS.SILENT" if payload.starred else "-FLAGS.SILENT", "(\\Flagged)")
                if payload.folder and payload.folder != src_folder:
                    target_box = folders.get(payload.folder)
                    if target_box:
                        ctyp, _ = imap.uid("copy", uid_set, _quote_mbox(target_box))
                        if ctyp == "OK":
                            imap.uid("store", uid_set, "+FLAGS.SILENT", "(\\Deleted)")
                            imap.expunge()
                    elif payload.folder == "archive" and "gmail" in (acc["imap_host"] or "").lower() and src_folder == "inbox":
                        # No Gmail, arquivar da INBOX remove da INBOX mantendo em Todos os e-mails
                        imap.uid("store", uid_set, "+FLAGS.SILENT", "(\\Deleted)")
                        imap.expunge()
        finally:
            try:
                imap.logout()
            except Exception:
                pass
        return None
    except Exception as exc:
        return str(exc)


@router.post("/messages/update")
def update_messages(payload: MessageUpdatePayload):
    if not payload.ids:
        return {"ok": True, "updated": 0}
    conn = _db()
    try:
        placeholders = ",".join("?" for _ in payload.ids)
        rows = conn.execute(f"SELECT * FROM messages WHERE id IN ({placeholders})", payload.ids).fetchall()
        if not rows:
            return {"ok": True, "updated": 0}

        sets: list[str] = []
        args: list[Any] = []
        if payload.read is not None:
            sets.append("read = ?")
            args.append(int(payload.read))
        if payload.starred is not None:
            sets.append("starred = ?")
            args.append(int(payload.starred))
        if payload.folder is not None:
            sets.append("folder = ?")
            args.append(payload.folder)
        if payload.labels is not None:
            sets.append("labels_json = ?")
            args.append(json.dumps(payload.labels))

        if sets:
            conn.execute(f"UPDATE messages SET {', '.join(sets)} WHERE id IN ({placeholders})", args + payload.ids)
            conn.commit()

        # Espelha no IMAP por conta (best-effort sem perder persistência local)
        warnings: list[str] = []
        by_acc: dict[str, list[sqlite3.Row]] = {}
        for r in rows:
            by_acc.setdefault(r["account_id"], []).append(r)
        for acc_id, acc_rows in by_acc.items():
            acc = conn.execute("SELECT * FROM accounts WHERE id = ?", (acc_id,)).fetchone()
            if acc:
                warn = _apply_imap_mutation(acc, acc_rows, payload)
                if warn:
                    warnings.append(warn)

        return {"ok": True, "updated": len(rows), "imapWarnings": warnings}
    finally:
        conn.close()


@router.post("/drafts")
def save_draft(payload: DraftPayload):
    conn = _db()
    try:
        acc = conn.execute("SELECT * FROM accounts WHERE id = ?", (payload.accountId,)).fetchone()
        if not acc:
            raise HTTPException(404, "Conta não encontrada.")
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        mid = payload.id or f"draft-{uuid.uuid4().hex[:10]}"
        tid = payload.threadId or mid
        to_json = json.dumps([{"name": x.split("@")[0], "email": x} for x in payload.to if x])
        cc_json = json.dumps([{"name": x.split("@")[0], "email": x} for x in payload.cc if x])
        preview = " ".join(payload.body.split())[:140]
        conn.execute("""
            INSERT INTO messages (id, account_id, folder, uid, thread_id, from_name, from_email, to_json, cc_json, subject, date, preview, body, body_html, read, starred, labels_json, attachments_json)
            VALUES (?, ?, 'drafts', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1, 0, '[]', '[]')
            ON CONFLICT(id) DO UPDATE SET
                to_json=excluded.to_json, cc_json=excluded.cc_json,
                subject=excluded.subject, date=excluded.date,
                preview=excluded.preview, body=excluded.body
        """, (mid, acc["id"], mid, tid, acc["name"], acc["email"], to_json, cc_json, payload.subject or "(sem assunto)", now, preview, payload.body))
        conn.commit()
        return {"ok": True, "id": mid}
    finally:
        conn.close()


@router.get("/messages/{message_id}/attachments/{index}")
def download_attachment(message_id: str, index: int):
    if index < 0:
        raise HTTPException(400, "Índice de anexo inválido.")
    conn = _db()
    try:
        row = conn.execute("SELECT * FROM messages WHERE id = ?", (message_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Mensagem não encontrada.")
        attachments = json.loads(row["attachments_json"] or "[]")
        if index >= len(attachments):
            raise HTTPException(404, "Anexo não encontrado.")
        meta = attachments[index]
        filename = str(meta.get("name") or f"anexo-{index}")
        mime = str(meta.get("mime") or mimetypes.guess_type(filename)[0] or "application/octet-stream")
        safe_name = re.sub(r'["\r\n\\]', "_", filename)

        cache_file = _safe_attach_dir(message_id) / f"{index}.bin"
        if cache_file.is_file():
            return Response(
                content=cache_file.read_bytes(),
                media_type=mime,
                headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
            )

        uid = row["uid"]
        if not uid or not uid.isdigit():
            raise HTTPException(404, "Conteúdo do anexo não disponível em cache local.")

        acc = conn.execute("SELECT * FROM accounts WHERE id = ?", (row["account_id"],)).fetchone()
        if not acc or not acc["password"]:
            raise HTTPException(400, "Conta sem credenciais para baixar o anexo via IMAP.")

        pwd = _decrypt_secret(acc["password"])
        imap = _connect_imap(acc["imap_host"], int(acc["imap_port"]), acc["imap_tls"], acc["email"], pwd)
        try:
            folders, _ = _discover_imap_folders(imap)
            remote_box = folders.get(row["folder"], "INBOX")
            typ, _ = imap.select(_quote_mbox(remote_box), readonly=True)
            if typ != "OK":
                raise HTTPException(404, f"Pasta remota '{remote_box}' indisponível.")
            ftyp, fdata = imap.uid("fetch", uid.encode("ascii"), "(RFC822)")
            if ftyp != "OK" or not fdata or not isinstance(fdata[0], tuple):
                raise HTTPException(404, "Mensagem não encontrada no servidor IMAP.")
            parsed = email.message_from_bytes(fdata[0][1])
            found_idx = 0
            for part in parsed.walk():
                ctype = (part.get_content_type() or "").lower()
                disp = str(part.get("Content-Disposition") or "").lower()
                cid = str(part.get("Content-ID") or "").strip().strip("<>")
                fname = part.get_filename()
                if cid and ctype in {"image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"} and not fname:
                    continue
                if fname or "attachment" in disp:
                    if found_idx == index:
                        payload_bytes = part.get_payload(decode=True) or b""
                        cache_file.write_bytes(payload_bytes)
                        return Response(
                            content=payload_bytes,
                            media_type=ctype or mime,
                            headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
                        )
                    found_idx += 1
            raise HTTPException(404, "Anexo não localizado na mensagem IMAP.")
        finally:
            try:
                imap.logout()
            except Exception:
                pass
    finally:
        conn.close()


@router.post("/send")
def send_email(payload: SendPayload):
    conn = _db()
    try:
        acc = conn.execute("SELECT * FROM accounts WHERE id = ?", (payload.accountId,)).fetchone()
        if not acc:
            raise HTTPException(404, "Conta não encontrada.")
        if not acc["password"]:
            raise HTTPException(400, "Conta sem senha salva.")
        pwd = _decrypt_secret(acc["password"])
        msg = EmailMessage()
        msg["From"] = f'{acc["name"]} <{acc["email"]}>'
        msg["To"] = ", ".join(payload.to)
        if payload.cc:
            msg["Cc"] = ", ".join(payload.cc)
        msg["Subject"] = payload.subject
        msg.set_content(payload.body)

        decoded_attachments: list[tuple[str, str, bytes]] = []
        total_bytes = 0
        for att in payload.attachments:
            try:
                raw = base64.b64decode(att.contentBase64, validate=False)
            except Exception:
                raise HTTPException(400, f"Anexo inválido: {att.name}")
            total_bytes += len(raw)
            if total_bytes > 15 * 1024 * 1024:
                raise HTTPException(413, "Tamanho total dos anexos excede o limite de 15 MB.")
            mime = att.mime or mimetypes.guess_type(att.name)[0] or "application/octet-stream"
            maintype, _, subtype = mime.partition("/")
            if not subtype:
                maintype, subtype = "application", "octet-stream"
            msg.add_attachment(raw, maintype=maintype, subtype=subtype, filename=att.name)
            decoded_attachments.append((att.name, f"{maintype}/{subtype}", raw))

        smtp = _connect_smtp(acc["smtp_host"], int(acc["smtp_port"]), acc["smtp_tls"], acc["email"], pwd)
        try:
            smtp.send_message(msg)
        finally:
            smtp.quit()

        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        mid = f"sent-{uuid.uuid4().hex[:10]}"
        saved_meta: list[dict[str, Any]] = []
        if decoded_attachments:
            adir = _safe_attach_dir(mid)
            for idx, (name, mime, raw) in enumerate(decoded_attachments):
                (adir / f"{idx}.bin").write_bytes(raw)
                saved_meta.append({"name": name, "size": len(raw), "mime": mime})

        conn.execute("""
            INSERT INTO messages (id, account_id, folder, uid, thread_id, from_name, from_email, to_json, cc_json, subject, date, preview, body, body_html, read, starred, labels_json, attachments_json)
            VALUES (?, ?, 'sent', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1, 0, '[]', ?)
        """, (
            mid, acc["id"], mid, mid, acc["name"], acc["email"],
            json.dumps([{"name": x, "email": x} for x in payload.to]),
            json.dumps([{"name": x, "email": x} for x in payload.cc]),
            payload.subject, now, " ".join(payload.body.split())[:140], payload.body,
            json.dumps(saved_meta),
        ))
        conn.commit()
        return {"ok": True, "id": mid}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(500, f"Erro ao enviar via SMTP: {exc}")
    finally:
        conn.close()
