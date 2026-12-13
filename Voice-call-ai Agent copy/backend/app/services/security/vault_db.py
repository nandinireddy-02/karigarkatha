from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import threading
from typing import Any, Dict, List, Optional

from app.services.security.vault_crypto import decrypt_str, encrypt_str

_BACKEND_ROOT = Path(__file__).resolve().parents[3]
_DB_PATH = _BACKEND_ROOT / "data" / "karigarkhata_vault.db"


class EncryptedVaultDB:
    """SQLite persistence layer with AES-256-GCM encrypted sensitive columns."""

    def __init__(self, db_path: Path = _DB_PATH) -> None:
        self._db_path = db_path
        self._lock = threading.Lock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self._db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock:
            conn = self._connect()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS shop_profile (
                        id INTEGER PRIMARY KEY CHECK (id = 1),
                        payload_enc TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS karigars (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        phone_enc TEXT NOT NULL,
                        payload_enc TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS orders (
                        no TEXT PRIMARY KEY,
                        karigar_id TEXT NOT NULL,
                        customer_phone_enc TEXT NOT NULL,
                        payload_enc TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS ledger_entries (
                        no INTEGER PRIMARY KEY,
                        karigar_id TEXT NOT NULL,
                        grams_enc TEXT NOT NULL,
                        payload_enc TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS saved_contacts (
                        id TEXT PRIMARY KEY,
                        phone_enc TEXT NOT NULL,
                        payload_enc TEXT NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS settlements (
                        key TEXT PRIMARY KEY,
                        karigar_id TEXT NOT NULL,
                        period TEXT NOT NULL,
                        payload_enc TEXT NOT NULL
                    );
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def save_state(self, state: Dict[str, Any]) -> str:
        now_iso = datetime.now(timezone.utc).isoformat()
        with self._lock:
            conn = self._connect()
            try:
                cur = conn.cursor()
                if state.get("shop") is not None:
                    cur.execute(
                        "INSERT OR REPLACE INTO shop_profile (id, payload_enc, updated_at) VALUES (1, ?, ?)",
                        (encrypt_str(json.dumps(state["shop"], ensure_ascii=False)), now_iso),
                    )

                if isinstance(state.get("karigars"), list):
                    cur.execute("DELETE FROM karigars")
                    for k in state["karigars"]:
                        cur.execute(
                            "INSERT OR REPLACE INTO karigars (id, name, phone_enc, payload_enc) VALUES (?, ?, ?, ?)",
                            (
                                str(k.get("id") or ""),
                                str(k.get("name") or ""),
                                encrypt_str(str(k.get("phone") or "")),
                                encrypt_str(json.dumps(k, ensure_ascii=False)),
                            ),
                        )

                if isinstance(state.get("orders"), list):
                    cur.execute("DELETE FROM orders")
                    for o in state["orders"]:
                        cur.execute(
                            "INSERT OR REPLACE INTO orders (no, karigar_id, customer_phone_enc, payload_enc) VALUES (?, ?, ?, ?)",
                            (
                                str(o.get("no") or ""),
                                str(o.get("karigarId") or ""),
                                encrypt_str(str(o.get("customerPhone") or "")),
                                encrypt_str(json.dumps(o, ensure_ascii=False)),
                            ),
                        )

                if isinstance(state.get("ledger"), list):
                    cur.execute("DELETE FROM ledger_entries")
                    for idx, e in enumerate(state["ledger"]):
                        entry_no = int(e.get("no") or (idx + 1))
                        cur.execute(
                            "INSERT OR REPLACE INTO ledger_entries (no, karigar_id, grams_enc, payload_enc) VALUES (?, ?, ?, ?)",
                            (
                                entry_no,
                                str(e.get("karigarId") or ""),
                                encrypt_str(str(e.get("grams") or "0")),
                                encrypt_str(json.dumps(e, ensure_ascii=False)),
                            ),
                        )

                if isinstance(state.get("savedContacts"), list):
                    cur.execute("DELETE FROM saved_contacts")
                    for c in state["savedContacts"]:
                        cur.execute(
                            "INSERT OR REPLACE INTO saved_contacts (id, phone_enc, payload_enc) VALUES (?, ?, ?)",
                            (
                                str(c.get("id") or ""),
                                encrypt_str(str(c.get("phone") or "")),
                                encrypt_str(json.dumps(c, ensure_ascii=False)),
                            ),
                        )

                if isinstance(state.get("settlements"), list):
                    cur.execute("DELETE FROM settlements")
                    for st in state["settlements"]:
                        kid = str(st.get("karigarId") or "")
                        period = str(st.get("period") or "")
                        cur.execute(
                            "INSERT OR REPLACE INTO settlements (key, karigar_id, period, payload_enc) VALUES (?, ?, ?, ?)",
                            (
                                f"{kid}::{period}",
                                kid,
                                period,
                                encrypt_str(json.dumps(st, ensure_ascii=False)),
                            ),
                        )

                conn.commit()
            finally:
                conn.close()
        return now_iso

    def load_state(self) -> Optional[Dict[str, Any]]:
        with self._lock:
            conn = self._connect()
            try:
                shop_row = conn.execute("SELECT payload_enc FROM shop_profile WHERE id = 1").fetchone()
                if not shop_row:
                    return None
                shop = json.loads(decrypt_str(shop_row["payload_enc"]))
                karigars: List[Dict[str, Any]] = [
                    json.loads(decrypt_str(r["payload_enc"]))
                    for r in conn.execute("SELECT payload_enc FROM karigars").fetchall()
                ]
                orders: List[Dict[str, Any]] = [
                    json.loads(decrypt_str(r["payload_enc"]))
                    for r in conn.execute("SELECT payload_enc FROM orders").fetchall()
                ]
                ledger: List[Dict[str, Any]] = [
                    json.loads(decrypt_str(r["payload_enc"]))
                    for r in conn.execute("SELECT payload_enc FROM ledger_entries ORDER BY no ASC").fetchall()
                ]
                saved_contacts: List[Dict[str, Any]] = [
                    json.loads(decrypt_str(r["payload_enc"]))
                    for r in conn.execute("SELECT payload_enc FROM saved_contacts").fetchall()
                ]
                settlements: List[Dict[str, Any]] = [
                    json.loads(decrypt_str(r["payload_enc"]))
                    for r in conn.execute("SELECT payload_enc FROM settlements").fetchall()
                ]
                return {
                    "shop": shop,
                    "karigars": karigars,
                    "orders": orders,
                    "ledger": ledger,
                    "savedContacts": saved_contacts,
                    "settlements": settlements,
                }
            finally:
                conn.close()


vault_db = EncryptedVaultDB()
