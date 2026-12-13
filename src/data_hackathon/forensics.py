"""Tier-2 Forensics Engine: TreeSHAP attributions, balance accounting audit, DuckDB history, and NetworkX mule subgraphs."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import duckdb
import networkx as nx
import numpy as np
import pandas as pd

from data_hackathon.features import FEATURE_COLUMNS, compute_single_tx_features


def load_tx_with_causal_features(
    tx_id: int,
    data_dir: str | Path = "data",
) -> dict[str, Any] | None:
    """Fetch a transaction row including its precomputed causal features from split Parquets."""
    data_path = Path(data_dir)
    split_glob = (data_path / "features_*.parquet").as_posix()
    con = duckdb.connect()
    try:
        if list(data_path.glob("features_*.parquet")):
            df = con.execute(
                f"SELECT * FROM '{split_glob}' WHERE tx_id = ? LIMIT 1",
                [int(tx_id)],
            ).df()
            if not df.empty:
                return _to_native_dict(df.iloc[0].to_dict())

        base_path = data_path / "paysim_base.parquet"
        if base_path.exists():
            df = con.execute(
                f"SELECT * FROM '{base_path.as_posix()}' WHERE tx_id = ? LIMIT 1",
                [int(tx_id)],
            ).df()
            if not df.empty:
                return _to_native_dict(df.iloc[0].to_dict())
    finally:
        con.close()
    return None


def _to_native_dict(row: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in row.items():
        if hasattr(v, "item"):
            out[k] = v.item()
        else:
            out[k] = v
    return out


def audit_balance_shifts(tx: dict[str, Any]) -> dict[str, Any]:
    """Compute exact expected vs. actual balance shifts and plain-English anomaly flags."""
    tx_type = str(tx["type"])
    amount = float(tx["amount"])
    old_orig = float(tx["oldbalanceOrg"])
    new_orig = float(tx["newbalanceOrig"])
    old_dest = float(tx["oldbalanceDest"])
    new_dest = float(tx["newbalanceDest"])
    name_orig = str(tx["nameOrig"])
    name_dest = str(tx["nameDest"])
    is_merchant = name_dest.startswith("M")

    if tx_type == "CASH_IN":
        expected_orig = old_orig + amount
        err_orig = new_orig - expected_orig
        expected_dest = 0.0 if is_merchant else max(0.0, old_dest - amount)
        err_dest = 0.0 if is_merchant else (expected_dest - new_dest)
    else:
        expected_orig = old_orig - amount
        err_orig = new_orig + amount - old_orig
        expected_dest = 0.0 if is_merchant else (old_dest + amount)
        err_dest = 0.0 if is_merchant else (old_dest + amount - new_dest)

    drain_pct = min(100.0, (amount / (old_orig + 1e-6)) * 100.0) if old_orig > 0 else 0.0
    is_full_drain = new_orig == 0.0 and old_orig > 0.0 and amount > 0.0

    anomalies: list[str] = []
    if is_full_drain:
        anomalies.append(
            f"Origin {name_orig} drained 100.0% ({old_orig:,.2f} -> {new_orig:,.2f})."
        )
    if abs(err_orig) > 1.0:
        anomalies.append(
            f"Origin balance discrepancy of {err_orig:,.2f} (expected {expected_orig:,.2f}, actual {new_orig:,.2f})."
        )
    if not is_merchant and tx_type != "CASH_IN" and abs(err_dest) > 1.0:
        anomalies.append(
            f"Non-merchant recipient {name_dest} ledger discrepancy of {err_dest:,.2f} "
            f"(expected {expected_dest:,.2f}, actual {new_dest:,.2f})."
        )
    if not is_merchant and old_dest == 0.0 and new_dest == 0.0 and amount > 0.0:
        anomalies.append(
            f"Recipient {name_dest} balance remained 0.00 despite {amount:,.2f} {tx_type}."
        )
    if int(tx.get("is_paired_cashout", 0)) == 1:
        anomalies.append(
            f"CASH_OUT of {amount:,.2f} matches a recent TRANSFER within 0-3 steps."
        )

    return {
        "tx_type": tx_type,
        "amount": round(amount, 2),
        "is_merchant_dest": is_merchant,
        "origin": {
            "account": name_orig,
            "old_balance": round(old_orig, 2),
            "expected_new_balance": round(expected_orig, 2),
            "actual_new_balance": round(new_orig, 2),
            "error_balance_orig": round(err_orig, 2),
            "drain_pct": round(drain_pct, 2),
            "is_full_drain": is_full_drain,
        },
        "destination": {
            "account": name_dest,
            "old_balance": round(old_dest, 2),
            "expected_new_balance": round(expected_dest, 2),
            "actual_new_balance": round(new_dest, 2),
            "error_balance_dest": round(err_dest, 2),
        },
        "anomalies": anomalies,
    }


def explain_transaction(
    tx: dict[str, Any],
    model: Any,
    calibrator: Any,
    explainer: Any,
) -> dict[str, Any]:
    """Return calibrated risk score, top-5 TreeSHAP drivers, and balance audit."""
    feats = compute_single_tx_features(tx)
    X = pd.DataFrame([feats])[FEATURE_COLUMNS]
    for col in X.columns:
        X[col] = X[col].astype(np.int32 if col == "type_code" else np.float32)

    raw_prob = float(model.predict_proba(X)[:, 1][0])
    cal_prob = float(calibrator.predict([raw_prob])[0])

    sv = explainer.shap_values(X)
    if isinstance(sv, list):
        sv_row = np.asarray(sv[1])[0]
    else:
        sv_row = np.asarray(sv)[0]

    contribs = [
        {
            "feature": col,
            "value": round(float(feats[col]), 4),
            "shap_value": round(float(val), 4),
            "direction": "increases_risk" if float(val) >= 0 else "decreases_risk",
        }
        for col, val in zip(FEATURE_COLUMNS, sv_row)
    ]
    contribs.sort(key=lambda item: abs(item["shap_value"]), reverse=True)

    return {
        "raw_prob": round(raw_prob, 6),
        "calibrated_prob": round(cal_prob, 6),
        "top_shap_features": contribs[:5],
        "balance_audit": audit_balance_shifts({**tx, **feats}),
    }


def get_account_history(
    account_id: str,
    step: int,
    parquet_path: str | Path = "data/paysim_base.parquet",
    lookback: int = 24,
    limit: int = 50,
) -> list[dict[str, Any]]:
    """Fetch trailing transactions for account_id up to step from DuckDB."""
    path = Path(parquet_path)
    if not path.exists():
        return []

    con = duckdb.connect()
    df = con.execute(
        f"""
        SELECT tx_id, step, type, amount, nameOrig, oldbalanceOrg, newbalanceOrig,
               nameDest, oldbalanceDest, newbalanceDest, isFraud
        FROM '{path.as_posix()}'
        WHERE step BETWEEN ? AND ?
          AND (nameOrig = ? OR nameDest = ?)
        ORDER BY step DESC, tx_id DESC
        LIMIT ?
        """,
        [max(0, int(step) - lookback), int(step), account_id, account_id, limit],
    ).df()
    con.close()
    return [_to_native_dict(r) for r in df.to_dict(orient="records")]


def build_mule_subgraph(
    tx_id: int,
    parquet_path: str | Path = "data/paysim_base.parquet",
    lookback: int = 24,
    tx_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build a 2-hop NetworkX directed graph + (step, amount) TRANSFER<->CASH_OUT mule links."""
    path = Path(parquet_path)
    if not path.exists() and tx_override is None:
        return {"nodes": [], "edges": [], "paired_transfers": [], "summary": "Dataset unavailable."}

    con = duckdb.connect()
    target: dict[str, Any] | None = None
    if tx_override is not None:
        target = dict(tx_override)
    elif path.exists():
        target_df = con.execute(
            f"SELECT * FROM '{path.as_posix()}' WHERE tx_id = ? LIMIT 1", [int(tx_id)]
        ).df()
        if not target_df.empty:
            target = _to_native_dict(target_df.iloc[0].to_dict())

    if target is None:
        con.close()
        return {"nodes": [], "edges": [], "paired_transfers": [], "summary": f"tx_id {tx_id} not found."}

    step = int(target["step"])
    orig = str(target["nameOrig"])
    dest = str(target["nameDest"])
    amt = float(target["amount"])
    min_step = max(0, step - lookback)

    hop1_rows: list[dict[str, Any]] = []
    hop2_rows: list[dict[str, Any]] = []
    paired_list: list[dict[str, Any]] = []

    if path.exists():
        hop1_df = con.execute(
            f"""
            SELECT tx_id, step, type, amount, nameOrig, nameDest, isFraud
            FROM '{path.as_posix()}'
            WHERE step BETWEEN ? AND ?
              AND tx_id <= ?
              AND (nameOrig IN (?, ?) OR nameDest IN (?, ?))
            ORDER BY step DESC, tx_id DESC
            LIMIT 60
            """,
            [min_step, step, int(tx_id), orig, dest, orig, dest],
        ).df()
        hop1_rows = [_to_native_dict(r) for r in hop1_df.to_dict(orient="records")]

        neighbors = sorted(
            {
                str(acc)
                for row in hop1_rows
                for acc in (row["nameOrig"], row["nameDest"])
                if acc not in (orig, dest) and not str(acc).startswith("M")
            }
        )[:12]

        if neighbors:
            placeholders = ", ".join(["?"] * len(neighbors))
            hop2_df = con.execute(
                f"""
                SELECT tx_id, step, type, amount, nameOrig, nameDest, isFraud
                FROM '{path.as_posix()}'
                WHERE step BETWEEN ? AND ?
                  AND tx_id <= ?
                  AND (nameOrig IN ({placeholders}) OR nameDest IN ({placeholders}))
                ORDER BY step DESC, tx_id DESC
                LIMIT 60
                """,
                [min_step, step, int(tx_id), *neighbors, *neighbors],
            ).df()
            hop2_rows = [_to_native_dict(r) for r in hop2_df.to_dict(orient="records")]

        paired_df = con.execute(
            f"""
            SELECT tx_id, step, type, amount, nameOrig, nameDest, isFraud
            FROM '{path.as_posix()}'
            WHERE step BETWEEN ? AND ?
              AND tx_id < ?
              AND type = 'TRANSFER'
              AND ABS(amount - ?) <= 0.01 * ?
            ORDER BY step DESC, tx_id DESC
            LIMIT 10
            """,
            [max(0, step - 3), step, int(tx_id), amt, max(amt, 1.0)],
        ).df()
        paired_list = [_to_native_dict(r) for r in paired_df.to_dict(orient="records")]
    con.close()

    G = nx.DiGraph()
    G.add_node(orig, role="target_origin")
    G.add_node(dest, role="merchant" if dest.startswith("M") else "target_destination")

    seen_tx_ids: set[int] = set()
    for row in [target, *hop1_rows, *hop2_rows]:
        r_tx_id = int(row.get("tx_id", tx_id))
        if r_tx_id in seen_tx_ids:
            continue
        seen_tx_ids.add(r_tx_id)
        u = str(row["nameOrig"])
        v = str(row["nameDest"])
        if u not in G:
            G.add_node(u, role="account")
        if v not in G:
            G.add_node(v, role="merchant" if v.startswith("M") else "account")
        G.add_edge(
            u,
            v,
            tx_id=r_tx_id,
            step=int(row["step"]),
            type=str(row["type"]),
            amount=round(float(row["amount"]), 2),
            is_target=r_tx_id == int(tx_id),
        )

    for p in paired_list:
        u = str(p["nameOrig"])
        v = str(p["nameDest"])
        if u not in G:
            G.add_node(u, role="paired_transfer_origin")
        if v not in G:
            G.add_node(v, role="paired_transfer_dest")
        G.add_edge(
            u,
            v,
            tx_id=int(p["tx_id"]),
            step=int(p["step"]),
            type="PAIRED_TRANSFER",
            amount=round(float(p["amount"]), 2),
            is_target=False,
        )

    nodes = [{"id": n, **attrs} for n, attrs in G.nodes(data=True)]
    edges = [{"source": u, "target": v, **attrs} for u, v, attrs in G.edges(data=True)]
    summary = (
        f"2-hop subgraph has {len(nodes)} accounts and {len(edges)} edges "
        f"({len(paired_list)} matching-amount TRANSFER(s) in steps [{max(0, step - 3)}, {step}])."
    )
    return {
        "nodes": nodes,
        "edges": edges,
        "paired_transfers": paired_list,
        "summary": summary,
    }
