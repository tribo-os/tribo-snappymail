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
import imaplib
import json
import os
import secrets
import smtplib
import sqlite3
import ssl
import time
import uuid
from email.message import EmailMessage
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter()

DATA_DIR = Path(os.environ.get("TRIBO_MAIL_DIR", "/var/tmp/tribo-mail"))
DB_PATH = DATA_DIR / "mail.db"
KEY_PATH = DATA_DIR / ".secret.key"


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
            read INTEGER NOT NULL DEFAULT 0,
            starred INTEGER NOT NULL DEFAULT 0,
            labels_json TEXT NOT NULL DEFAULT '[]',
            attachments_json TEXT NOT NULL DEFAULT '[]',
            UNIQUE(account_id, folder, uid)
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


def _extract_body_and_attachments(msg: email.message.Message) -> tuple[str, list[dict[str, Any]]]:
    text_body = ""
    html_body = ""
    attachments: list[dict[str, Any]] = []
    if msg.is_multipart():
        for part in msg.walk():
            ctype = part.get_content_type()
            disp = str(part.get("Content-Disposition") or "").lower()
            filename = part.get_filename()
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
        payload = msg.get_payload(decode=True) or b""
        text_body = _safe_decode(payload, msg.get_content_charset())
    return (text_body or html_body or "").strip(), attachments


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


class SendPayload(BaseModel):
    accountId: str
    to: list[str]
    cc: list[str] = []
    subject: str
    body: str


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


def _discover_imap_folders(imap) -> dict[str, str]:
    """Mapeia pastas padrão (inbox, sent, drafts, spam, trash) via RFC 6154 SPECIAL-USE e nomes comuns."""
    mapping: dict[str, str] = {"inbox": "INBOX"}
    typ, boxes = imap.list()
    if typ != "OK" or not boxes:
        return mapping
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
    parsed_boxes: list[tuple[str, str]] = []
    for raw in boxes:
        if not isinstance(raw, bytes):
            continue
        line = raw.decode("utf-8", errors="replace")
        # Format: (\HasNoChildren \Sent) "/" "[Gmail]/Sent Mail"
        if ")" not in line:
            continue
        flags_part, rest = line.split(")", 1)
        flags_lower = flags_part.lower()
        rest = rest.strip()
        # Extract mailbox name after delimiter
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
            low = mbox.lower().split("/")[-1]
            if any(n in low for n in names):
                mapping[key] = mbox
                break
    return mapping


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
            folders = _discover_imap_folders(imap)
            remote_box = folders.get(folder_key)
            if not remote_box:
                return {"ok": True, "folder": folder_key, "synced": 0, "skipped": True}
            typ, _ = imap.select(_quote_mbox(remote_box), readonly=True)
            if typ != "OK":
                return {"ok": True, "folder": folder_key, "synced": 0, "skipped": True}
            typ, data = imap.uid("search", None, "ALL")
            uids = (data[0].split() if typ == "OK" and data and data[0] else [])
            for raw_uid in reversed(uids[-min(max(limit, 1), 40):]):
                uid = raw_uid.decode("ascii", errors="ignore")
                exists = conn.execute(
                    "SELECT 1 FROM messages WHERE account_id=? AND folder=? AND uid=?",
                    (account_id, folder_key, uid),
                ).fetchone()
                if exists:
                    continue
                ftyp, fdata = imap.uid("fetch", raw_uid, "(RFC822 FLAGS)")
                if ftyp != "OK" or not fdata or not isinstance(fdata[0], tuple):
                    continue
                raw_msg = fdata[0][1]
                flags = fdata[0][0].decode("latin1", errors="ignore")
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
                body, attachments = _extract_body_and_attachments(parsed)
                preview = " ".join(body.split())[:140]
                msg_id = f"imap-{account_id}-{folder_key}-{uid}"
                is_read = 1 if ("\\Seen" in flags or folder_key in ("sent", "drafts")) else 0
                is_starred = 1 if "\\Flagged" in flags else 0
                to_list = [{"name": _decode_header(n) or e, "email": e} for n, e in email.utils.getaddresses([parsed.get("To", "")]) if e]
                conn.execute("""
                    INSERT OR IGNORE INTO messages
                    (id, account_id, folder, uid, thread_id, from_name, from_email, to_json, cc_json, subject, date, preview, body, read, starred, labels_json, attachments_json)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, '[]', ?)
                """, (
                    msg_id, account_id, folder_key, uid, msg_id, from_name, from_email,
                    json.dumps(to_list), subject, iso_date, preview, body[:65000],
                    is_read, is_starred, json.dumps(attachments),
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
                "read": bool(r["read"]),
                "starred": bool(r["starred"]),
                "important": False,
                "labels": json.loads(r["labels_json"] or "[]"),
                "attachments": json.loads(r["attachments_json"] or "[]"),
            })
        return {"messages": msgs}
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

        smtp = _connect_smtp(acc["smtp_host"], int(acc["smtp_port"]), acc["smtp_tls"], acc["email"], pwd)
        try:
            smtp.send_message(msg)
        finally:
            smtp.quit()

        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        mid = f"sent-{uuid.uuid4().hex[:10]}"
        conn.execute("""
            INSERT INTO messages (id, account_id, folder, uid, thread_id, from_name, from_email, to_json, cc_json, subject, date, preview, body, read, starred, labels_json, attachments_json)
            VALUES (?, ?, 'sent', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, '[]', '[]')
        """, (
            mid, acc["id"], mid, mid, acc["name"], acc["email"],
            json.dumps([{"name": x, "email": x} for x in payload.to]),
            json.dumps([{"name": x, "email": x} for x in payload.cc]),
            payload.subject, now, " ".join(payload.body.split())[:140], payload.body,
        ))
        conn.commit()
        return {"ok": True, "id": mid}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(500, f"Erro ao enviar via SMTP: {exc}")
    finally:
        conn.close()
