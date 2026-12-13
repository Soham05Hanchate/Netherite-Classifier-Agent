"""Unit and integration tests for Phase 3 Forensics, Hold Ledger, and FastAPI endpoints."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from data_hackathon import api
from data_hackathon.forensics import audit_balance_shifts
from data_hackathon.ledger import HoldLedger


def test_audit_balance_shifts_cash_in_has_no_false_discrepancy() -> None:
    audit = audit_balance_shifts(
        {
            "type": "CASH_IN",
            "amount": 500.0,
            "nameOrig": "C100",
            "oldbalanceOrg": 1000.0,
            "newbalanceOrig": 1500.0,
            "nameDest": "C200",
            "oldbalanceDest": 2000.0,
            "newbalanceDest": 1500.0,
        }
    )
    assert audit["origin"]["error_balance_orig"] == 0.0
    assert audit["destination"]["error_balance_dest"] == 0.0
    assert audit["anomalies"] == []


def test_phase3_scoring_forensics_holds_and_stream(tmp_path: Path) -> None:
    api.state.ledger = HoldLedger(tmp_path / "test_holds.db")
    api.state.scored_tx_cache.clear()
    client = TestClient(api.app)

    res_health = client.get("/health")
    assert res_health.status_code == 200
    assert res_health.json()["model_loaded"] is True

    # 1. Score a legitimate M* merchant payment -> AUTO_APPROVE
    res_legit = client.post(
        "/score",
        json={
            "tx_id": 990001,
            "step": 743,
            "type": "PAYMENT",
            "amount": 1864.28,
            "nameOrig": "C1666544295",
            "oldbalanceOrg": 21249.0,
            "newbalanceOrig": 19384.72,
            "nameDest": "M2044282225",
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        },
    )
    assert res_legit.status_code == 200
    assert res_legit.json()["risk_tier"] == "AUTO_APPROVE"

    # 2. Score a fraud-pattern TRANSFER -> HOLD + cached forensics works
    res_t = client.post(
        "/score",
        json={
            "tx_id": 990002,
            "step": 743,
            "type": "TRANSFER",
            "amount": 339682.13,
            "nameOrig": "C1529008245",
            "oldbalanceOrg": 339682.13,
            "newbalanceOrig": 0.0,
            "nameDest": "C1881841831",
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        },
    )
    assert res_t.status_code == 200
    assert res_t.json()["risk_tier"] in ("VERIFICATION_HOLD", "HARD_HOLD")

    res_live_forensics = client.get("/forensics/tx/990002")
    assert res_live_forensics.status_code == 200
    assert len(res_live_forensics.json()["explanation"]["top_shap_features"]) == 5

    # 3. Verify Hold Ledger & resolve decision
    holds = client.get("/holds").json()["holds"]
    assert any(h["tx_id"] == 990002 for h in holds)

    res_resolve = client.post(
        "/holds/990002/resolve",
        json={
            "decision": "CONFIRMED_FRAUD_FREEZE",
            "forensic_memo": "Full origin drain with zero destination update.",
        },
    )
    assert res_resolve.status_code == 200
    assert res_resolve.json()["hold"]["status"] == "CONFIRMED_FRAUD_FREEZE"

    # 4. Verify Forensics on paired fraud CASH_OUT tx_id=4 uses causal features
    res_tx4 = client.get("/forensics/tx/4")
    assert res_tx4.status_code == 200
    p4 = res_tx4.json()
    assert p4["explanation"]["calibrated_prob"] >= 0.75
    assert any("TRANSFER" in msg for msg in p4["explanation"]["balance_audit"]["anomalies"])
    assert len(p4["subgraph"]["nodes"]) >= 2

    # 5. Verify chronological stream replay & clean reset
    res_stream1 = client.get("/stream/next?batch_size=5&reset=true")
    assert res_stream1.status_code == 200
    assert len(res_stream1.json()["events"]) == 5

    res_stream2 = client.get("/stream/next?batch_size=5&reset=true")
    assert res_stream2.status_code == 200
    assert res_stream2.json()["events"][0]["tx_id"] == res_stream1.json()["events"][0]["tx_id"]
