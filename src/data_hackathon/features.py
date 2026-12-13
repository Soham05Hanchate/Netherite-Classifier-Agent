"""Causal feature engineering for PaySim real-time fraud detection."""

from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass, field
import math
from pathlib import Path
from typing import Any

import duckdb

TYPE_CODE_MAP: dict[str, int] = {
    "CASH_IN": 0,
    "CASH_OUT": 1,
    "DEBIT": 2,
    "PAYMENT": 3,
    "TRANSFER": 4,
}

FEATURE_COLUMNS: list[str] = [
    "type_code",
    "amount",
    "log_amount",
    "hour_of_day",
    "oldbalanceOrg",
    "newbalanceOrig",
    "oldbalanceDest",
    "newbalanceDest",
    "isMerchantDest",
    "errorBalanceOrig",
    "errorBalanceDest",
    "origDrainRatio",
    "isOrigZeroAfter",
    "isDestZeroBeforeAfter",
    "dest_tx_count_24h",
    "dest_total_inflow_24h",
    "orig_tx_count_24h",
    "is_paired_cashout",
]

CATEGORICAL_FEATURES: list[str] = ["type_code"]


@dataclass
class CausalStreamState:
    """In-memory strictly causal trailing state for <15 ms Tier-1 scoring."""

    dest_history: dict[str, deque[tuple[int, float]]] = field(
        default_factory=lambda: defaultdict(deque)
    )
    orig_history: dict[str, deque[int]] = field(
        default_factory=lambda: defaultdict(deque)
    )
    recent_transfers: dict[float, deque[int]] = field(
        default_factory=lambda: defaultdict(deque)
    )

    def _evict_old(self, current_step: int) -> None:
        cutoff_24 = current_step - 24
        cutoff_3 = current_step - 3
        for dq in list(self.dest_history.values()):
            while dq and dq[0][0] < cutoff_24:
                dq.popleft()
        for dq in list(self.orig_history.values()):
            while dq and dq[0] < cutoff_24:
                dq.popleft()
        for amt_key in list(self.recent_transfers.keys()):
            dq = self.recent_transfers[amt_key]
            while dq and dq[0] < cutoff_3:
                dq.popleft()
            if not dq:
                del self.recent_transfers[amt_key]

    def query_features(self, tx: dict[str, Any]) -> tuple[int, float, int, int]:
        """Return (dest_tx_count_24h, dest_total_inflow_24h, orig_tx_count_24h, is_paired_cashout) strictly prior to tx."""
        step = int(tx["step"])
        dest = str(tx["nameDest"])
        orig = str(tx["nameOrig"])
        tx_type = str(tx["type"])
        amount = float(tx["amount"])
        cutoff_24 = step - 24

        dest_dq = self.dest_history.get(dest)
        if dest_dq:
            while dest_dq and dest_dq[0][0] < cutoff_24:
                dest_dq.popleft()
            dest_count = len(dest_dq)
            dest_inflow = sum(a for _, a in dest_dq)
        else:
            dest_count = 0
            dest_inflow = 0.0

        orig_dq = self.orig_history.get(orig)
        if orig_dq:
            while orig_dq and orig_dq[0] < cutoff_24:
                orig_dq.popleft()
            orig_count = len(orig_dq)
        else:
            orig_count = 0

        is_paired = 0
        if tx_type == "CASH_OUT":
            amt_key = round(amount, 2)
            t_dq = self.recent_transfers.get(amt_key)
            if t_dq:
                cutoff_3 = step - 3
                while t_dq and t_dq[0] < cutoff_3:
                    t_dq.popleft()
                if t_dq:
                    is_paired = 1
                else:
                    del self.recent_transfers[amt_key]

        return dest_count, dest_inflow, orig_count, is_paired

    def record(self, tx: dict[str, Any]) -> None:
        """Record tx into causal state after its features have been computed."""
        step = int(tx["step"])
        amount = float(tx["amount"])
        self.dest_history[str(tx["nameDest"])].append((step, amount))
        self.orig_history[str(tx["nameOrig"])].append(step)
        if str(tx["type"]) == "TRANSFER":
            self.recent_transfers[round(amount, 2)].append(step)


def compute_single_tx_features(
    tx: dict[str, Any],
    state: CausalStreamState | None = None,
    update_state: bool = True,
) -> dict[str, float | int]:
    """Compute the exact 18 model features for a single transaction dict."""
    tx_type = str(tx["type"])
    if tx_type not in TYPE_CODE_MAP:
        raise ValueError(f"Unsupported transaction type: {tx_type}")

    step = int(tx["step"])
    amount = float(tx["amount"])
    old_orig = float(tx["oldbalanceOrg"])
    new_orig = float(tx["newbalanceOrig"])
    old_dest = float(tx["oldbalanceDest"])
    new_dest = float(tx["newbalanceDest"])
    name_dest = str(tx["nameDest"])

    is_merchant = 1 if name_dest.startswith("M") else 0
    if tx_type == "CASH_IN":
        err_orig = new_orig - (old_orig + amount)
    else:
        err_orig = new_orig + amount - old_orig

    err_dest = 0.0 if is_merchant else (old_dest + amount - new_dest)
    drain_ratio = amount / (old_orig + 1e-6)
    is_orig_zero_after = 1 if (new_orig == 0.0 and amount > 0.0) else 0
    is_dest_zero_both = (
        1 if (old_dest == 0.0 and new_dest == 0.0 and amount > 0.0) else 0
    )

    if state is not None:
        dest_cnt, dest_inflow, orig_cnt, is_paired = state.query_features(tx)
        if update_state:
            state.record(tx)
    else:
        dest_cnt = int(tx.get("dest_tx_count_24h", 0))
        dest_inflow = float(tx.get("dest_total_inflow_24h", 0.0))
        orig_cnt = int(tx.get("orig_tx_count_24h", 0))
        is_paired = int(tx.get("is_paired_cashout", 0))

    return {
        "type_code": TYPE_CODE_MAP[tx_type],
        "amount": amount,
        "log_amount": math.log1p(amount),
        "hour_of_day": step % 24,
        "oldbalanceOrg": old_orig,
        "newbalanceOrig": new_orig,
        "oldbalanceDest": old_dest,
        "newbalanceDest": new_dest,
        "isMerchantDest": is_merchant,
        "errorBalanceOrig": err_orig,
        "errorBalanceDest": err_dest,
        "origDrainRatio": drain_ratio,
        "isOrigZeroAfter": is_orig_zero_after,
        "isDestZeroBeforeAfter": is_dest_zero_both,
        "dest_tx_count_24h": dest_cnt,
        "dest_total_inflow_24h": dest_inflow,
        "orig_tx_count_24h": orig_cnt,
        "is_paired_cashout": is_paired,
    }


def build_parquet_splits(
    csv_path: str | Path,
    data_dir: str | Path = "data",
    train_max_step: int = 500,
    val_max_step: int = 620,
) -> dict[str, Path]:
    """Convert raw PaySim CSV to causal base and train/val/test Parquet splits via DuckDB."""
    data_path = Path(data_dir)
    data_path.mkdir(parents=True, exist_ok=True)
    csv_str = str(Path(csv_path).resolve()).replace("\\", "/")

    base_parquet = data_path / "paysim_base.parquet"
    train_parquet = data_path / "features_train.parquet"
    val_parquet = data_path / "features_val.parquet"
    test_parquet = data_path / "features_test.parquet"

    con = duckdb.connect()
    con.execute(
        f"""
        COPY (
            SELECT
                ROW_NUMBER() OVER () AS tx_id,
                step,
                type,
                CASE type
                    WHEN 'CASH_IN' THEN 0
                    WHEN 'CASH_OUT' THEN 1
                    WHEN 'DEBIT' THEN 2
                    WHEN 'PAYMENT' THEN 3
                    WHEN 'TRANSFER' THEN 4
                END AS type_code,
                amount,
                LN(1.0 + amount) AS log_amount,
                step % 24 AS hour_of_day,
                step // 24 AS day_index,
                nameOrig,
                oldbalanceOrg,
                newbalanceOrig,
                nameDest,
                oldbalanceDest,
                newbalanceDest,
                STARTS_WITH(nameDest, 'M')::INT AS isMerchantDest,
                CASE
                    WHEN type = 'CASH_IN' THEN newbalanceOrig - (oldbalanceOrg + amount)
                    ELSE newbalanceOrig + amount - oldbalanceOrg
                END AS errorBalanceOrig,
                CASE
                    WHEN STARTS_WITH(nameDest, 'M') THEN 0.0
                    ELSE oldbalanceDest + amount - newbalanceDest
                END AS errorBalanceDest,
                amount / (oldbalanceOrg + 1e-6) AS origDrainRatio,
                (newbalanceOrig = 0 AND amount > 0)::INT AS isOrigZeroAfter,
                (oldbalanceDest = 0 AND newbalanceDest = 0 AND amount > 0)::INT AS isDestZeroBeforeAfter,
                isFraud,
                isFlaggedFraud
            FROM read_csv_auto('{csv_str}')
        ) TO '{base_parquet.as_posix()}' (FORMAT PARQUET);
        """
    )

    con.execute(
        f"""
        CREATE OR REPLACE TEMP TABLE enriched AS
        WITH base AS (
            SELECT * FROM '{base_parquet.as_posix()}'
        ),
        vel AS (
            SELECT
                *,
                (
                    COUNT(*) OVER (PARTITION BY nameDest ORDER BY step RANGE BETWEEN 24 PRECEDING AND 1 PRECEDING)
                    + COUNT(*) OVER (PARTITION BY nameDest, step ORDER BY tx_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)
                ) AS dest_tx_count_24h,
                (
                    COALESCE(SUM(amount) OVER (PARTITION BY nameDest ORDER BY step RANGE BETWEEN 24 PRECEDING AND 1 PRECEDING), 0.0)
                    + COALESCE(SUM(amount) OVER (PARTITION BY nameDest, step ORDER BY tx_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0.0)
                ) AS dest_total_inflow_24h,
                (
                    COUNT(*) OVER (PARTITION BY nameOrig ORDER BY step RANGE BETWEEN 24 PRECEDING AND 1 PRECEDING)
                    + COUNT(*) OVER (PARTITION BY nameOrig, step ORDER BY tx_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)
                ) AS orig_tx_count_24h
            FROM base
        ),
        transfers AS (
            SELECT tx_id AS t_tx_id, step AS t_step, ROUND(amount, 2) AS amt_key
            FROM base
            WHERE type = 'TRANSFER'
        ),
        paired AS (
            SELECT
                v.*,
                CASE
                    WHEN v.type = 'CASH_OUT' AND EXISTS (
                        SELECT 1 FROM transfers t
                        WHERE t.amt_key = ROUND(v.amount, 2)
                          AND t.t_tx_id < v.tx_id
                          AND t.t_step BETWEEN v.step - 3 AND v.step
                    ) THEN 1 ELSE 0
                END AS is_paired_cashout
            FROM vel v
        )
        SELECT * FROM paired;

        COPY (SELECT * FROM enriched WHERE step <= {train_max_step}) TO '{train_parquet.as_posix()}' (FORMAT PARQUET);
        COPY (SELECT * FROM enriched WHERE step > {train_max_step} AND step <= {val_max_step}) TO '{val_parquet.as_posix()}' (FORMAT PARQUET);
        COPY (SELECT * FROM enriched WHERE step > {val_max_step}) TO '{test_parquet.as_posix()}' (FORMAT PARQUET);
        """
    )
    con.close()
    return {
        "base": base_parquet,
        "train": train_parquet,
        "val": val_parquet,
        "test": test_parquet,
    }
