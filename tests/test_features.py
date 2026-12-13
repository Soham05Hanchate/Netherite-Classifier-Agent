"""Unit tests for strictly causal PaySim feature engineering."""

from __future__ import annotations

import math

import pytest

from data_hackathon.features import (
    FEATURE_COLUMNS,
    CausalStreamState,
    compute_single_tx_features,
)


def test_cash_in_origin_error_is_zero_when_balance_increases() -> None:
    tx = {
        "step": 10,
        "type": "CASH_IN",
        "amount": 500.0,
        "nameOrig": "C100",
        "oldbalanceOrg": 1000.0,
        "newbalanceOrig": 1500.0,
        "nameDest": "C200",
        "oldbalanceDest": 2000.0,
        "newbalanceDest": 1500.0,
    }
    feats = compute_single_tx_features(tx)
    assert feats["errorBalanceOrig"] == pytest.approx(0.0)
    assert feats["isMerchantDest"] == 0
    assert feats["hour_of_day"] == 10
    assert feats["log_amount"] == pytest.approx(math.log1p(500.0))


def test_merchant_dest_zeroes_dest_error() -> None:
    tx = {
        "step": 25,
        "type": "PAYMENT",
        "amount": 1864.28,
        "nameOrig": "C1666544295",
        "oldbalanceOrg": 21249.0,
        "newbalanceOrig": 19384.72,
        "nameDest": "M2044282225",
        "oldbalanceDest": 0.0,
        "newbalanceDest": 0.0,
    }
    feats = compute_single_tx_features(tx)
    assert feats["isMerchantDest"] == 1
    assert feats["errorBalanceOrig"] == pytest.approx(0.0, abs=1e-6)
    assert feats["errorBalanceDest"] == pytest.approx(0.0)
    assert feats["hour_of_day"] == 1


def test_causal_state_no_future_leakage_and_paired_cashout() -> None:
    tx_transfer = {
        "step": 100,
        "type": "TRANSFER",
        "amount": 181.0,
        "nameOrig": "C1",
        "oldbalanceOrg": 181.0,
        "newbalanceOrig": 0.0,
        "nameDest": "C2",
        "oldbalanceDest": 0.0,
        "newbalanceDest": 0.0,
    }
    tx_cashout = {
        "step": 101,
        "type": "CASH_OUT",
        "amount": 181.0,
        "nameOrig": "C3",
        "oldbalanceOrg": 181.0,
        "newbalanceOrig": 0.0,
        "nameDest": "C2",
        "oldbalanceDest": 0.0,
        "newbalanceDest": 181.0,
    }
    tx_future = {
        "step": 105,
        "type": "TRANSFER",
        "amount": 99999.0,
        "nameOrig": "C3",
        "oldbalanceOrg": 99999.0,
        "newbalanceOrig": 0.0,
        "nameDest": "C2",
        "oldbalanceDest": 0.0,
        "newbalanceDest": 0.0,
    }

    # Stream A: only transfer + cashout
    state_a = CausalStreamState()
    f_t_a = compute_single_tx_features(tx_transfer, state=state_a)
    f_c_a = compute_single_tx_features(tx_cashout, state=state_a)

    # Stream B: transfer + cashout + future transaction appended later
    state_b = CausalStreamState()
    f_t_b = compute_single_tx_features(tx_transfer, state=state_b)
    f_c_b = compute_single_tx_features(tx_cashout, state=state_b)
    _ = compute_single_tx_features(tx_future, state=state_b)

    assert f_t_a == f_t_b
    assert f_c_a == f_c_b
    assert f_c_a["is_paired_cashout"] == 1
    assert f_c_a["dest_tx_count_24h"] == 1
    assert f_c_a["dest_total_inflow_24h"] == pytest.approx(181.0)
    assert set(f_c_a.keys()) == set(FEATURE_COLUMNS)
