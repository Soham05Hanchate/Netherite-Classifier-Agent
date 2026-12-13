"""Unit tests for trained LightGBM, calibrator, TreeSHAP, and artifacts."""

from __future__ import annotations

import json
from pathlib import Path
import pickle
import time

import pandas as pd
import pytest

from data_hackathon.features import FEATURE_COLUMNS, compute_single_tx_features

MODELS_DIR = Path("models")


@pytest.mark.skipif(
    not (MODELS_DIR / "lgbm_fraud.pkl").exists(),
    reason="Model artifacts not generated yet.",
)
def test_saved_artifacts_and_tier1_latency() -> None:
    with open(MODELS_DIR / "lgbm_fraud.pkl", "rb") as f:
        model = pickle.load(f)
    with open(MODELS_DIR / "calibrator.pkl", "rb") as f:
        calibrator = pickle.load(f)
    with open(MODELS_DIR / "shap_explainer.pkl", "rb") as f:
        explainer = pickle.load(f)
    thresholds = json.loads((MODELS_DIR / "thresholds.json").read_text(encoding="utf-8"))
    metrics = json.loads((MODELS_DIR / "metrics.json").read_text(encoding="utf-8"))

    assert thresholds["feature_columns"] == FEATURE_COLUMNS
    assert (
        metrics["test"]["lgbm_calibrated_hold25"]["pr_auc"]
        > metrics["test"]["legacy_isFlaggedFraud"]["pr_auc"]
    )

    fraud_cashout = compute_single_tx_features(
        {
            "step": 743,
            "type": "CASH_OUT",
            "amount": 339682.13,
            "nameOrig": "C786484425",
            "oldbalanceOrg": 339682.13,
            "newbalanceOrig": 0.0,
            "nameDest": "C776919290",
            "oldbalanceDest": 0.0,
            "newbalanceDest": 339682.13,
            "is_paired_cashout": 1,
        }
    )
    legit_merchant = compute_single_tx_features(
        {
            "step": 743,
            "type": "PAYMENT",
            "amount": 1864.28,
            "nameOrig": "C1666544295",
            "oldbalanceOrg": 21249.0,
            "newbalanceOrig": 19384.72,
            "nameDest": "M2044282225",
            "oldbalanceDest": 0.0,
            "newbalanceDest": 0.0,
        }
    )

    X = pd.DataFrame([fraud_cashout, legit_merchant])[FEATURE_COLUMNS]
    raw = model.predict_proba(X)[:, 1]
    probs = calibrator.predict(raw)

    assert 0.0 <= probs[0] <= 1.0
    assert 0.0 <= probs[1] <= 1.0
    assert probs[0] > probs[1]

    shap_vals = explainer.shap_values(X.iloc[[0]])
    assert shap_vals is not None

    # Check Tier-1 single-row latency stays fast (<15 ms target; allow small CI jitter)
    single_row = X.iloc[[0]]
    start = time.perf_counter()
    for _ in range(25):
        _ = calibrator.predict(model.predict_proba(single_row)[:, 1])[0]
    avg_ms = (time.perf_counter() - start) / 25 * 1000.0
    assert avg_ms < 25.0
