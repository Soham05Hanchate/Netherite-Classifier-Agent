"""SQLite Hold Ledger for managing VERIFICATION_HOLD and HARD_HOLD lifecycles."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from typing import Any

DEFAULT_DB_PATH = Path("holds.db")

VALID_DECISIONS = {
    "PENDING_OTP",
    "FROZEN",
    "OTP_VERIFIED_RELEASE",
    "CONFIRMED_FRAUD_FREEZE",
    "RELEASED",
}


class HoldLedger:
    """Thread-safe SQLite store for flagged transaction holds and analyst overrides."""

    def __init__(self, db_path: str | Path = DEFAULT_DB_PATH) -> None:
        self.db_path = str(db_path)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS holds (
                    tx_id INTEGER PRIMARY KEY,
                    step INTEGER NOT NULL,
                    type TEXT NOT NULL,
                    amount REAL NOT NULL,
                    nameOrig TEXT NOT NULL,
                    nameDest TEXT NOT NULL,
                    fraud_prob REAL NOT NULL,
                    risk_tier TEXT NOT NULL,
                    status TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    forensic_memo TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def upsert_hold(
        self,
        tx_id: int,
        step: int,
        tx_type: str,
        amount: float,
        name_orig: str,
        name_dest: str,
        fraud_prob: float,
        risk_tier: str,
        reason: str,
        forensic_memo: str | None = None,
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        status = "FROZEN" if risk_tier == "HARD_HOLD" else "PENDING_OTP"
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO holds (
                    tx_id, step, type, amount, nameOrig, nameDest,
                    fraud_prob, risk_tier, status, reason, forensic_memo,
                    created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(tx_id) DO UPDATE SET
                    fraud_prob = excluded.fraud_prob,
                    risk_tier = excluded.risk_tier,
                    reason = excluded.reason,
                    updated_at = excluded.updated_at
                """,
                (
                    int(tx_id),
                    int(step),
                    tx_type,
                    float(amount),
                    name_orig,
                    name_dest,
                    float(fraud_prob),
                    risk_tier,
                    status,
                    reason,
                    forensic_memo,
                    now,
                    now,
                ),
            )
            conn.commit()
        return self.get_hold(int(tx_id)) or {}

    def get_hold(self, tx_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM holds WHERE tx_id = ?", (int(tx_id),)
            ).fetchone()
            return dict(row) if row else None

    def list_holds(
        self, status: str | None = None, limit: int = 100
    ) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if status:
                rows = conn.execute(
                    "SELECT * FROM holds WHERE status = ? ORDER BY updated_at DESC LIMIT ?",
                    (status, int(limit)),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM holds ORDER BY updated_at DESC LIMIT ?",
                    (int(limit),),
                ).fetchall()
            return [dict(r) for r in rows]

    def resolve_hold(
        self, tx_id: int, decision: str, forensic_memo: str | None = None
    ) -> dict[str, Any] | None:
        if decision not in VALID_DECISIONS:
            raise ValueError(f"Invalid decision '{decision}'. Must be one of {sorted(VALID_DECISIONS)}")
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE holds
                SET status = ?,
                    forensic_memo = COALESCE(?, forensic_memo),
                    updated_at = ?
                WHERE tx_id = ?
                """,
                (decision, forensic_memo, now, int(tx_id)),
            )
            conn.commit()
            if cur.rowcount == 0:
                return None
        return self.get_hold(int(tx_id))
