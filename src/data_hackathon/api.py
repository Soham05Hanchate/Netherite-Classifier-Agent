"""FastAPI Tier-1 Real-Time Scoring & Tier-2 Forensics/Hold API."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
import pickle
import time
from typing import Any
from urllib import request as urlrequest

import duckdb
from fastapi import BackgroundTasks, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
import numpy as np
import pandas as pd
from pydantic import BaseModel, Field

from data_hackathon.agent import answer_analyst_question, investigate_transaction
from data_hackathon.features import (
    FEATURE_COLUMNS,
    CausalStreamState,
    compute_single_tx_features,
)
from data_hackathon.forensics import (
    build_mule_subgraph,
    explain_transaction,
    get_account_history,
    load_tx_with_causal_features,
)
from data_hackathon.ledger import HoldLedger

MODELS_DIR = Path("models")
DATA_DIR = Path("data")
MAX_CACHED_TX = 20_000


class TransactionIn(BaseModel):
    tx_id: int | None = None
    step: int
    type: str
    amount: float
    nameOrig: str
    oldbalanceOrg: float
    newbalanceOrig: float
    nameDest: str
    oldbalanceDest: float
    newbalanceDest: float


class HoldDecisionIn(BaseModel):
    decision: str = Field(
        ...,
        description="OTP_VERIFIED_RELEASE | CONFIRMED_FRAUD_FREEZE | PENDING_OTP | FROZEN | RELEASED",
    )
    forensic_memo: str | None = None


class AgentChatIn(BaseModel):
    tx_id: int
    question: str


class RuntimeState:
    def __init__(self) -> None:
        self.model: Any = None
        self.calibrator: Any = None
        self.explainer: Any = None
        self.thresholds: dict[str, Any] = {}
        self.stream_state = CausalStreamState()
        self.ledger = HoldLedger()
        self.replay_df: pd.DataFrame | None = None
        self.replay_cursor: int = 0
        self.next_tx_id: int = 9_000_000
        self.scored_tx_cache: OrderedDict[int, dict[str, Any]] = OrderedDict()

    def load(self) -> None:
        if self.model is not None:
            return
        lgbm_path = MODELS_DIR / "lgbm_fraud.pkl"
        cal_path = MODELS_DIR / "calibrator.pkl"
        shap_path = MODELS_DIR / "shap_explainer.pkl"
        thresh_path = MODELS_DIR / "thresholds.json"
        if not (lgbm_path.exists() and cal_path.exists() and shap_path.exists()):
            return
        with open(lgbm_path, "rb") as f:
            self.model = pickle.load(f)
        with open(cal_path, "rb") as f:
            self.calibrator = pickle.load(f)
        with open(shap_path, "rb") as f:
            self.explainer = pickle.load(f)
        if thresh_path.exists():
            self.thresholds = json.loads(thresh_path.read_text(encoding="utf-8"))
        self.reset_stream_state()

    def reset_stream_state(self) -> None:
        """Reset causal stream state and pre-warm with trailing 24 validation steps."""
        self.stream_state = CausalStreamState()
        val_path = DATA_DIR / "features_val.parquet"
        if val_path.exists():
            con = duckdb.connect()
            warm_df = con.execute(
                f"""
                SELECT step, type, amount, nameOrig, nameDest
                FROM '{val_path.as_posix()}'
                WHERE step >= 597
                ORDER BY step ASC, tx_id ASC
                """
            ).df()
            con.close()
            for row in warm_df.to_dict(orient="records"):
                self.stream_state.record(row)

    def cache_scored_tx(self, tx_id: int, tx_with_feats: dict[str, Any]) -> None:
        self.scored_tx_cache[int(tx_id)] = tx_with_feats
        self.scored_tx_cache.move_to_end(int(tx_id))
        while len(self.scored_tx_cache) > MAX_CACHED_TX:
            self.scored_tx_cache.popitem(last=False)

    def ensure_replay_loaded(self) -> pd.DataFrame:
        if self.replay_df is None:
            test_path = DATA_DIR / "features_test.parquet"
            if not test_path.exists():
                raise HTTPException(
                    status_code=404,
                    detail="data/features_test.parquet not found.",
                )
            con = duckdb.connect()
            self.replay_df = con.execute(
                f"""
                SELECT tx_id, step, type, amount, nameOrig, oldbalanceOrg, newbalanceOrig,
                       nameDest, oldbalanceDest, newbalanceDest, isFraud, isFlaggedFraud
                FROM '{test_path.as_posix()}'
                ORDER BY step ASC, tx_id ASC
                """
            ).df()
            con.close()
        return self.replay_df


state = RuntimeState()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    state.load()
    yield


app = FastAPI(
    title="Code601 Real-Time Mobile Money Fraud Investigation API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _assign_risk_tier(prob: float, verify_t: float, hard_t: float) -> str:
    if prob >= hard_t:
        return "HARD_HOLD"
    if prob >= verify_t:
        return "VERIFICATION_HOLD"
    return "AUTO_APPROVE"


def _score_single(tx_dict: dict[str, Any]) -> dict[str, Any]:
    state.load()
    if state.model is None or state.calibrator is None:
        raise HTTPException(
            status_code=503,
            detail="Model artifacts missing in models/. Run `uv run python -m data_hackathon.train` first.",
        )
    t0 = time.perf_counter()
    if tx_dict.get("tx_id") is None:
        state.next_tx_id += 1
        tx_dict["tx_id"] = state.next_tx_id

    tx_id = int(tx_dict["tx_id"])
    feats = compute_single_tx_features(tx_dict, state=state.stream_state, update_state=True)
    state.cache_scored_tx(tx_id, {**tx_dict, **feats})

    X = pd.DataFrame([feats])[FEATURE_COLUMNS]
    for col in X.columns:
        X[col] = X[col].astype(np.int32 if col == "type_code" else np.float32)

    raw_prob = float(state.model.predict_proba(X)[:, 1][0])
    cal_prob = float(state.calibrator.predict([raw_prob])[0])

    verify_t = float(state.thresholds.get("verification_hold_threshold", 0.25))
    hard_t = float(state.thresholds.get("hard_hold_threshold", 0.75))
    risk_tier = _assign_risk_tier(cal_prob, verify_t, hard_t)
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    hold_record = None
    if risk_tier in ("VERIFICATION_HOLD", "HARD_HOLD"):
        hold_record = state.ledger.upsert_hold(
            tx_id=tx_id,
            step=int(tx_dict["step"]),
            tx_type=str(tx_dict["type"]),
            amount=float(tx_dict["amount"]),
            name_orig=str(tx_dict["nameOrig"]),
            name_dest=str(tx_dict["nameDest"]),
            fraud_prob=cal_prob,
            risk_tier=risk_tier,
            reason=f"Tier-1 calibrated risk {cal_prob:.4f} exceeded {risk_tier} threshold.",
        )

    return {
        "tx_id": tx_id,
        "step": int(tx_dict["step"]),
        "type": str(tx_dict["type"]),
        "amount": float(tx_dict["amount"]),
        "nameOrig": str(tx_dict["nameOrig"]),
        "nameDest": str(tx_dict["nameDest"]),
        "raw_prob": round(raw_prob, 6),
        "fraud_prob": round(cal_prob, 6),
        "risk_tier": risk_tier,
        "latency_ms": latency_ms,
        "hold_status": hold_record["status"] if hold_record else "APPROVED",
    }


def _resolve_tx_row(tx_id: int) -> dict[str, Any]:
    cached = state.scored_tx_cache.get(int(tx_id))
    if cached is not None:
        return dict(cached)
    row = load_tx_with_causal_features(int(tx_id), DATA_DIR)
    if row is None:
        raise HTTPException(status_code=404, detail=f"tx_id {tx_id} not found.")
    return row


@app.get("/")
def root() -> dict[str, Any]:
    state.load()
    return {
        "service": "Code601 SentinelPay Fraud Investigation API",
        "status": "ok",
        "model_loaded": state.model is not None,
        "docs": "/docs",
        "health": "/health",
        "holds": "/holds",
        "stream_next": "/stream/next",
    }


@app.get("/health")
def health() -> dict[str, Any]:
    state.load()
    return {"status": "ok", "model_loaded": state.model is not None}


def _dispatch_n8n_webhook(payload: dict[str, Any]) -> None:
    webhook_url = os.getenv("N8N_WEBHOOK_URL")
    if not webhook_url:
        return
    try:
        data = json.dumps(payload).encode("utf-8")
        req = urlrequest.Request(
            webhook_url, data=data, headers={"Content-Type": "application/json"}, method="POST"
        )
        with urlrequest.urlopen(req, timeout=3):
            pass
    except Exception:
        pass


@app.post("/score")
def score_transaction(tx: TransactionIn, background_tasks: BackgroundTasks) -> dict[str, Any]:
    result = _score_single(tx.model_dump())
    if result["risk_tier"] in ("VERIFICATION_HOLD", "HARD_HOLD"):
        background_tasks.add_task(_dispatch_n8n_webhook, result)
    return result


@app.post("/investigate/{tx_id}")
@app.post("/investigate-direct/{tx_id}")
def investigate_tx_endpoint(tx_id: int, use_llm: bool = True) -> dict[str, Any]:
    forensics = forensics_for_tx(tx_id, include_report=False)
    report = investigate_transaction(forensics, use_llm=use_llm)
    memo = (
        f"[{report['risk_verdict']}] {report['balance_shift_explanation']} "
        f"Action: {report['recommended_hold_action']}"
    )
    existing = state.ledger.get_hold(tx_id)
    if existing is not None:
        state.ledger.resolve_hold(tx_id, existing["status"], forensic_memo=memo)
    return {"report": report, "forensics": forensics}


@app.get("/forensics/tx/{tx_id}")
@app.get("/forensics/accounting/{tx_id}")
def forensics_for_tx(tx_id: int, include_report: bool = True) -> dict[str, Any]:
    state.load()
    if state.model is None or state.calibrator is None or state.explainer is None:
        raise HTTPException(
            status_code=503,
            detail="Model artifacts missing in models/. Run `uv run python -m data_hackathon.train` first.",
        )
    tx_row = _resolve_tx_row(tx_id)
    base_path = DATA_DIR / "paysim_base.parquet"
    explanation = explain_transaction(tx_row, state.model, state.calibrator, state.explainer)
    orig_history = get_account_history(str(tx_row["nameOrig"]), int(tx_row["step"]), base_path)
    dest_history = get_account_history(str(tx_row["nameDest"]), int(tx_row["step"]), base_path)
    subgraph = build_mule_subgraph(int(tx_id), base_path, tx_override=tx_row)

    payload: dict[str, Any] = {
        "tx_id": int(tx_id),
        "transaction": tx_row,
        "explanation": explanation,
        "origin_history": orig_history,
        "destination_history": dest_history,
        "subgraph": subgraph,
    }
    if include_report:
        payload["report"] = investigate_transaction(payload, use_llm=False)
    return payload


@app.post("/agent/chat")
def agent_chat(body: AgentChatIn) -> dict[str, Any]:
    forensics = forensics_for_tx(body.tx_id, include_report=True)
    chat_webhook = os.getenv("N8N_CHAT_WEBHOOK_URL")
    if chat_webhook:
        try:
            payload = json.dumps(
                {
                    "tx_id": body.tx_id,
                    "question": body.question,
                    "report": forensics.get("report"),
                    "forensics": forensics,
                },
                default=str,
            ).encode("utf-8")
            req = urlrequest.Request(
                chat_webhook,
                data=payload,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urlrequest.urlopen(req, timeout=10) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            answer = raw.get("answer") or raw.get("output") or raw.get("text")
            if isinstance(answer, str) and answer.strip():
                return {
                    "tx_id": body.tx_id,
                    "question": body.question,
                    "answer": answer.strip(),
                    "mode": str(raw.get("mode", "n8n_agent")),
                }
        except Exception:
            pass

    reply = answer_analyst_question(forensics, forensics["report"], body.question)
    return {"tx_id": body.tx_id, "question": body.question, **reply}


@app.get("/forensics/history/{account_id}")
def forensics_history(account_id: str, step: int = Query(..., ge=0)) -> dict[str, Any]:
    history = get_account_history(account_id, step, DATA_DIR / "paysim_base.parquet")
    return {"account_id": account_id, "step": step, "history": history}


@app.get("/forensics/subgraph/{tx_id}")
def forensics_subgraph(tx_id: int) -> dict[str, Any]:
    tx_row = state.scored_tx_cache.get(int(tx_id))
    return build_mule_subgraph(tx_id, DATA_DIR / "paysim_base.parquet", tx_override=tx_row)


@app.get("/holds")
def list_holds(status: str | None = None, limit: int = 100) -> dict[str, Any]:
    return {"holds": state.ledger.list_holds(status=status, limit=limit)}


@app.post("/holds/{tx_id}/resolve")
@app.post("/holds/{tx_id}/decision")
def resolve_hold(tx_id: int, body: HoldDecisionIn) -> dict[str, Any]:
    try:
        updated = state.ledger.resolve_hold(tx_id, body.decision, body.forensic_memo)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Hold for tx_id {tx_id} not found.")
    return {"hold": updated}


@app.get("/stream/next")
def stream_next(batch_size: int = Query(10, ge=1, le=200), reset: bool = False) -> dict[str, Any]:
    df = state.ensure_replay_loaded()
    if reset:
        state.replay_cursor = 0
        state.reset_stream_state()
    start = state.replay_cursor
    end = min(start + batch_size, len(df))
    batch = df.iloc[start:end].to_dict(orient="records")
    state.replay_cursor = end

    events = []
    for row in batch:
        scored = _score_single(row)
        scored["actual_isFraud"] = int(row["isFraud"])
        scored["actual_isFlaggedFraud"] = int(row["isFlaggedFraud"])
        events.append(scored)

    return {
        "cursor": state.replay_cursor,
        "total": len(df),
        "events": events,
    }


@app.get("/stream/events")
async def stream_events(speed: int = Query(10, ge=1, le=50), reset: bool = False):
    """Server-Sent Events endpoint replaying test transactions chronologically."""
    df = state.ensure_replay_loaded()
    if reset:
        state.replay_cursor = 0
        state.reset_stream_state()

    delay = max(0.03, 0.5 / speed)

    async def event_generator():
        while state.replay_cursor < len(df):
            row = df.iloc[state.replay_cursor].to_dict()
            state.replay_cursor += 1
            scored = _score_single(row)
            scored["actual_isFraud"] = int(row["isFraud"])
            scored["actual_isFlaggedFraud"] = int(row["isFlaggedFraud"])
            scored["nameOrig"] = str(row["nameOrig"])
            scored["nameDest"] = str(row["nameDest"])
            yield f"data: {json.dumps(scored)}\n\n"
            await asyncio.sleep(delay)

    return StreamingResponse(event_generator(), media_type="text/event-stream")
