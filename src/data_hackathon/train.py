"""Phase 2: Imbalanced LightGBM training, Isotonic calibration, TreeSHAP, and benchmarking."""

from __future__ import annotations

import json
from pathlib import Path
import pickle
import time
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import shap
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    fbeta_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from data_hackathon.features import (
    CATEGORICAL_FEATURES,
    FEATURE_COLUMNS,
    TYPE_CODE_MAP,
)


def load_split(path: str | Path) -> tuple[pd.DataFrame, np.ndarray, np.ndarray, np.ndarray]:
    """Load feature matrix X, target y, amounts, and legacy flags from a Parquet split."""
    cols = FEATURE_COLUMNS + ["isFraud", "isFlaggedFraud"]
    df = pq.read_table(path, columns=cols).to_pandas()
    X = df[FEATURE_COLUMNS].copy()
    for col in X.columns:
        if col == "type_code":
            X[col] = X[col].astype(np.int32)
        else:
            X[col] = X[col].astype(np.float32)
    y = df["isFraud"].to_numpy(dtype=np.int8)
    amounts = df["amount"].to_numpy(dtype=np.float64)
    flagged = df["isFlaggedFraud"].to_numpy(dtype=np.int8)
    return X, y, amounts, flagged


def evaluate_predictions(
    y_true: np.ndarray,
    y_score: np.ndarray,
    amounts: np.ndarray,
    threshold: float = 0.5,
    is_binary_rule: bool = False,
) -> dict[str, Any]:
    """Compute imbalanced fraud metrics and dollar-impact statistics."""
    y_pred = (y_score >= threshold).astype(np.int8)
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()

    precision = float(precision_score(y_true, y_pred, zero_division=0))
    recall = float(recall_score(y_true, y_pred, zero_division=0))
    f2 = float(fbeta_score(y_true, y_pred, beta=2.0, zero_division=0))
    fpr = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0

    if is_binary_rule:
        pr_auc = float(average_precision_score(y_true, y_pred))
        roc_auc = float(roc_auc_score(y_true, y_pred))
        recall_at_1pct_fpr = recall if fpr <= 0.01 else 0.0
    else:
        pr_auc = float(average_precision_score(y_true, y_score))
        roc_auc = float(roc_auc_score(y_true, y_score))
        fprs, tprs, _ = roc_curve(y_true, y_score)
        valid = tprs[fprs <= 0.01]
        recall_at_1pct_fpr = float(valid.max()) if len(valid) > 0 else 0.0

    fraud_mask = y_true == 1
    caught_mask = fraud_mask & (y_pred == 1)
    held_mask = y_pred == 1

    fraud_dollars_total = float(amounts[fraud_mask].sum())
    fraud_dollars_caught = float(amounts[caught_mask].sum())
    total_dollars_held = float(amounts[held_mask].sum())

    return {
        "threshold": float(threshold),
        "pr_auc": round(pr_auc, 6),
        "roc_auc": round(roc_auc, 6),
        "f2_score": round(f2, 6),
        "precision": round(precision, 6),
        "recall": round(recall, 6),
        "fpr": round(fpr, 6),
        "recall_at_1pct_fpr": round(recall_at_1pct_fpr, 6),
        "tp": int(tp),
        "fp": int(fp),
        "tn": int(tn),
        "fn": int(fn),
        "fraud_dollars_total": round(fraud_dollars_total, 2),
        "fraud_dollars_caught": round(fraud_dollars_caught, 2),
        "fraud_dollars_caught_pct": round(
            (fraud_dollars_caught / fraud_dollars_total * 100.0)
            if fraud_dollars_total > 0
            else 0.0,
            2,
        ),
        "total_dollars_held": round(total_dollars_held, 2),
    }


def evaluate_tier_routing(
    y_true: np.ndarray,
    probs: np.ndarray,
    amounts: np.ndarray,
    verify_thresh: float = 0.25,
    hard_thresh: float = 0.75,
) -> dict[str, Any]:
    """Evaluate Solution B's 3-tier routing (AUTO_APPROVE / VERIFICATION_HOLD / HARD_HOLD)."""
    auto_mask = probs < verify_thresh
    verify_mask = (probs >= verify_thresh) & (probs < hard_thresh)
    hard_mask = probs >= hard_thresh
    held_mask = probs >= verify_thresh
    fraud_mask = y_true == 1

    fraud_total = int(fraud_mask.sum())
    fraud_caught = int((fraud_mask & held_mask).sum())
    fraud_dollars_total = float(amounts[fraud_mask].sum())
    fraud_dollars_caught = float(amounts[fraud_mask & held_mask].sum())

    return {
        "verify_threshold": verify_thresh,
        "hard_threshold": hard_thresh,
        "auto_approve_count": int(auto_mask.sum()),
        "verification_hold_count": int(verify_mask.sum()),
        "hard_hold_count": int(hard_mask.sum()),
        "total_held_count": int(held_mask.sum()),
        "held_traffic_pct": round(float(held_mask.mean() * 100.0), 4),
        "fraud_caught_count": fraud_caught,
        "fraud_missed_count": fraud_total - fraud_caught,
        "fraud_recall_pct": round(
            (fraud_caught / fraud_total * 100.0) if fraud_total > 0 else 0.0, 2
        ),
        "false_positives_held": int((held_mask & (~fraud_mask)).sum()),
        "fraud_dollars_caught": round(fraud_dollars_caught, 2),
        "fraud_dollars_caught_pct": round(
            (fraud_dollars_caught / fraud_dollars_total * 100.0)
            if fraud_dollars_total > 0
            else 0.0,
            2,
        ),
        "total_dollars_held": round(float(amounts[held_mask].sum()), 2),
    }


def train_logistic_baseline(
    X_train: pd.DataFrame,
    y_train: np.ndarray,
    seed: int = 42,
) -> Pipeline:
    """Train a balanced Logistic Regression baseline on all positives + 200k sampled negatives."""
    rng = np.random.default_rng(seed)
    pos_idx = np.where(y_train == 1)[0]
    neg_idx = np.where(y_train == 0)[0]
    sampled_neg = rng.choice(neg_idx, size=min(200_000, len(neg_idx)), replace=False)
    idx = np.concatenate([pos_idx, sampled_neg])

    pipe = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(class_weight="balanced", max_iter=400)),
        ]
    )
    pipe.fit(X_train.iloc[idx], y_train[idx])
    return pipe


def train_and_evaluate(
    data_dir: str | Path = "data",
    models_dir: str | Path = "models",
    verify_thresh: float = 0.25,
    hard_thresh: float = 0.75,
) -> dict[str, Any]:
    """Run full Phase 2 training, calibration, TreeSHAP creation, and held-out evaluation."""
    data_path = Path(data_dir)
    models_path = Path(models_dir)
    models_path.mkdir(parents=True, exist_ok=True)

    t0 = time.perf_counter()
    X_train, y_train, amt_train, _ = load_split(data_path / "features_train.parquet")
    X_val, y_val, amt_val, flag_val = load_split(data_path / "features_val.parquet")
    X_test, y_test, amt_test, flag_test = load_split(data_path / "features_test.parquet")
    print(
        f"Loaded splits in {time.perf_counter() - t0:.1f}s | "
        f"train={len(X_train):,} val={len(X_val):,} test={len(X_test):,}"
    )

    # 1. Baseline: Logistic Regression
    lr_model = train_logistic_baseline(X_train, y_train)
    lr_val_probs = lr_model.predict_proba(X_val)[:, 1]
    lr_test_probs = lr_model.predict_proba(X_test)[:, 1]

    # 2. Tune LightGBM scale_pos_weight on validation PR-AUC (tie-break: lowest val logloss)
    # Using binary_logloss early stopping ensures a full multi-tree ensemble for rich TreeSHAP
    # and smooth probabilities instead of halting at tree #1.
    candidates = [1.0, 3.0, 5.0]
    best_model: lgb.LGBMClassifier | None = None
    best_spw = 1.0
    best_score = (-1.0, float("-inf"))
    tuning_history: list[dict[str, float]] = []

    for spw in candidates:
        clf = lgb.LGBMClassifier(
            objective="binary",
            metric="binary_logloss",
            n_estimators=250,
            learning_rate=0.05,
            num_leaves=15,
            subsample=0.8,
            subsample_freq=1,
            colsample_bytree=0.7,
            min_child_samples=50,
            reg_lambda=1.0,
            scale_pos_weight=spw,
            random_state=42,
            n_jobs=-1,
            verbose=-1,
        )
        clf.fit(
            X_train,
            y_train,
            eval_X=X_val,
            eval_y=y_val,
            categorical_feature=CATEGORICAL_FEATURES,
            callbacks=[lgb.early_stopping(stopping_rounds=25, verbose=False)],
        )
        val_raw = clf.predict_proba(X_val)[:, 1]
        val_ap = float(average_precision_score(y_val, val_raw))
        val_ll = float(log_loss(y_val, val_raw))
        tuning_history.append(
            {
                "scale_pos_weight": float(spw),
                "best_iteration": int(clf.best_iteration_),
                "val_pr_auc": round(val_ap, 6),
                "val_logloss": round(val_ll, 6),
            }
        )
        print(
            f"  [Tune] spw={spw:<5} best_iter={clf.best_iteration_:<4} "
            f"val_PR_AUC={val_ap:.6f} val_logloss={val_ll:.6f}"
        )
        score_tuple = (round(val_ap, 6), -val_ll)
        if score_tuple > best_score:
            best_score = score_tuple
            best_spw = float(spw)
            best_model = clf

    assert best_model is not None

    # 3. Isotonic Calibration on validation set (steps 501-620)
    raw_val_probs = best_model.predict_proba(X_val)[:, 1]
    calibrator = IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds="clip")
    calibrator.fit(raw_val_probs, y_val)

    cal_val_probs = calibrator.predict(raw_val_probs)
    raw_test_probs = best_model.predict_proba(X_test)[:, 1]
    cal_test_probs = calibrator.predict(raw_test_probs)

    # 4. Build TreeSHAP explainer and benchmark single-row latency
    explainer = shap.TreeExplainer(best_model)
    sample_tx = X_test.iloc[[0]]
    lat_start = time.perf_counter()
    for _ in range(50):
        p = float(calibrator.predict(best_model.predict_proba(sample_tx)[:, 1])[0])
        _ = explainer.shap_values(sample_tx)
    avg_score_plus_shap_ms = (time.perf_counter() - lat_start) / 50 * 1000.0

    # Tier-1 only latency (no SHAP)
    t1_start = time.perf_counter()
    for _ in range(100):
        _ = float(calibrator.predict(best_model.predict_proba(sample_tx)[:, 1])[0])
    avg_tier1_ms = (time.perf_counter() - t1_start) / 100 * 1000.0

    # 5. Collect benchmarks on held-out test set (steps 621-743)
    metrics_report: dict[str, Any] = {
        "best_scale_pos_weight": best_spw,
        "best_iteration": int(best_model.best_iteration_),
        "tuning_history": tuning_history,
        "latency_ms": {
            "tier1_lgbm_plus_calibrator": round(avg_tier1_ms, 3),
            "tier2_with_treeshap": round(avg_score_plus_shap_ms, 3),
        },
        "validation": {
            "legacy_isFlaggedFraud": evaluate_predictions(
                y_val, flag_val, amt_val, threshold=0.5, is_binary_rule=True
            ),
            "logistic_regression": evaluate_predictions(
                y_val, lr_val_probs, amt_val, threshold=0.5
            ),
            "lgbm_calibrated_hold25": evaluate_predictions(
                y_val, cal_val_probs, amt_val, threshold=verify_thresh
            ),
            "lgbm_calibrated_tier_routing": evaluate_tier_routing(
                y_val, cal_val_probs, amt_val, verify_thresh, hard_thresh
            ),
        },
        "test": {
            "legacy_isFlaggedFraud": evaluate_predictions(
                y_test, flag_test, amt_test, threshold=0.5, is_binary_rule=True
            ),
            "logistic_regression": evaluate_predictions(
                y_test, lr_test_probs, amt_test, threshold=0.5
            ),
            "lgbm_calibrated_hold25": evaluate_predictions(
                y_test, cal_test_probs, amt_test, threshold=verify_thresh
            ),
            "lgbm_calibrated_hard75": evaluate_predictions(
                y_test, cal_test_probs, amt_test, threshold=hard_thresh
            ),
            "lgbm_calibrated_tier_routing": evaluate_tier_routing(
                y_test, cal_test_probs, amt_test, verify_thresh, hard_thresh
            ),
        },
        "top_feature_importances": [
            {"feature": col, "importance": int(imp)}
            for col, imp in sorted(
                zip(FEATURE_COLUMNS, best_model.feature_importances_),
                key=lambda item: item[1],
                reverse=True,
            )
        ],
    }

    # 6. Persist artifacts
    with open(models_path / "lgbm_fraud.pkl", "wb") as f:
        pickle.dump(best_model, f)
    with open(models_path / "calibrator.pkl", "wb") as f:
        pickle.dump(calibrator, f)
    with open(models_path / "shap_explainer.pkl", "wb") as f:
        pickle.dump(explainer, f)

    thresholds_cfg = {
        "verification_hold_threshold": verify_thresh,
        "hard_hold_threshold": hard_thresh,
        "best_scale_pos_weight": best_spw,
        "feature_columns": FEATURE_COLUMNS,
        "categorical_features": CATEGORICAL_FEATURES,
        "type_code_map": TYPE_CODE_MAP,
    }
    with open(models_path / "thresholds.json", "w", encoding="utf-8") as f:
        json.dump(thresholds_cfg, f, indent=2)
    with open(models_path / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics_report, f, indent=2)

    return metrics_report


if __name__ == "__main__":
    report = train_and_evaluate()
    print("\n=== HELD-OUT TEST BENCHMARK (Steps 621-743) ===")
    print(json.dumps(report["test"], indent=2))
    print("\nLatency (ms):", report["latency_ms"])
