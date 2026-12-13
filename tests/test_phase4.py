"""Unit and integration tests for Phase 4 Investigation Agent, Policy RAG, and n8n export."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from data_hackathon import api
from data_hackathon.agent import investigate_transaction
from data_hackathon.ledger import HoldLedger


def test_agent_investigation_fraud_merchant_and_grayzone(tmp_path: Path) -> None:
    api.state.ledger = HoldLedger(tmp_path / "test_phase4_holds.db")
    api.state.scored_tx_cache.clear()
    client = TestClient(api.app)

    # 1. Fraud paired CASH_OUT (tx_id=4) -> CONFIRMED_TAKEOVER_PATTERN + FREEZE_ORIG_AND_DEST
    res_fraud = client.post("/investigate/4?use_llm=false")
    assert res_fraud.status_code == 200
    rep = res_fraud.json()["report"]
    assert rep["risk_verdict"] == "CONFIRMED_TAKEOVER_PATTERN"
    assert rep["recommended_hold_action"] == "FREEZE_ORIG_AND_DEST"
    assert "181.00 -> 0.00" in rep["balance_shift_explanation"]
    assert "21,363.00" in rep["balance_shift_explanation"]
    assert any("SOP-3.2" in c for c in rep["policy_citations"])

    # 2. Legitimate M* merchant PAYMENT (tx_id=1) -> FALSE_POSITIVE_MERCHANT + RELEASE_HOLD
    res_merch = client.post("/investigate/1?use_llm=false")
    assert res_merch.status_code == 200
    rep_m = res_merch.json()["report"]
    assert rep_m["risk_verdict"] == "FALSE_POSITIVE_MERCHANT"
    assert rep_m["recommended_hold_action"] == "RELEASE_HOLD"
    assert any("SOP-2.4" in c for c in rep_m["policy_citations"])

    # 3. Medium-risk gray-zone case -> NEEDS_OTP + TRIGGER_OTP_HOLD
    gray_payload = res_merch.json()["forensics"]
    gray_payload["explanation"]["calibrated_prob"] = 0.52
    gray_payload["explanation"]["balance_audit"]["is_merchant_dest"] = False
    gray_payload["explanation"]["balance_audit"]["origin"]["is_full_drain"] = False
    gray_payload["explanation"]["balance_audit"]["origin"]["drain_pct"] = 40.0
    gray_payload["explanation"]["balance_audit"]["destination"]["error_balance_dest"] = 0.0
    gray_payload["subgraph"]["paired_transfers"] = []

    rep_gray = investigate_transaction(gray_payload, use_llm=False)
    assert rep_gray["risk_verdict"] == "NEEDS_OTP"
    assert rep_gray["recommended_hold_action"] == "TRIGGER_OTP_HOLD"
    assert any("SOP-4.1" in c for c in rep_gray["policy_citations"])


def test_investigate_updates_hold_ledger_and_n8n_json_valid(tmp_path: Path) -> None:
    api.state.ledger = HoldLedger(tmp_path / "test_phase4_ledger.db")
    api.state.scored_tx_cache.clear()
    client = TestClient(api.app)

    score_res = client.post(
        "/score",
        json={
            "tx_id": 990010,
            "step": 743,
            "type": "TRANSFER",
            "amount": 500000.0,
            "nameOrig": "C111111111",
            "oldbalanceOrg": 500000.0,
            "newbalanceOrig": 0.0,
            "nameDest": "C222222222",
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        },
    )
    assert score_res.status_code == 200

    inv_res = client.post("/investigate-direct/990010?use_llm=false")
    assert inv_res.status_code == 200

    hold = api.state.ledger.get_hold(990010)
    assert hold is not None
    assert hold["forensic_memo"] is not None
    assert "500,000.00" in hold["forensic_memo"]

    wf = json.loads(Path("n8n/fraud_investigation_n8n.json").read_text(encoding="utf-8"))
    assert len(wf["nodes"]) == 6
    assert "Webhook: Hold Trigger" in wf["connections"]


def test_agent_chat_and_forensics_includes_report(tmp_path: Path) -> None:
    api.state.ledger = HoldLedger(tmp_path / "test_chat_holds.db")
    client = TestClient(api.app)

    f_res = client.get("/forensics/tx/4")
    assert f_res.status_code == 200
    assert "report" in f_res.json()
    assert f_res.json()["report"]["risk_verdict"] == "CONFIRMED_TAKEOVER_PATTERN"

    chat_res = client.post(
        "/agent/chat",
        json={"tx_id": 4, "question": "Why did >200k rule miss this?"},
    )
    assert chat_res.status_code == 200
    assert "181.00" in chat_res.json()["answer"]

    sar_res = client.post(
        "/agent/chat",
        json={"tx_id": 4, "question": "Draft SAR summary"},
    )
    assert sar_res.status_code == 200
    assert "SUSPICIOUS ACTIVITY REPORT" in sar_res.json()["answer"]


def test_agent_chat_n8n_webhook_fallback_and_json_valid(
    tmp_path: Path, monkeypatch
) -> None:
    api.state.ledger = HoldLedger(tmp_path / "test_n8n_chat_holds.db")
    client = TestClient(api.app)

    # Unreachable n8n URL should gracefully fall back to deterministic_forensic
    monkeypatch.setenv("N8N_CHAT_WEBHOOK_URL", "http://127.0.0.1:59999/webhook/ledgerwatch-chat")
    res = client.post(
        "/agent/chat",
        json={"tx_id": 4, "question": "Why did >200k rule miss this?"},
    )
    assert res.status_code == 200
    assert res.json()["mode"] == "deterministic_forensic"
    assert "181.00" in res.json()["answer"]

    chat_wf = json.loads(
        Path("n8n/ledgerwatch_chat_n8n.json").read_text(encoding="utf-8")
    )
    assert len(chat_wf["nodes"]) == 3
    assert "Webhook: LedgerWatch Chat" in chat_wf["connections"]
