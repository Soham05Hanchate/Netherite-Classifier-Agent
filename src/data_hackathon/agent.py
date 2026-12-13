"""Tier-2 Fraud Investigation Agent with Policy Playbook RAG, cached demo dossiers, and analyst chat."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any
from urllib import request as urlrequest

from pydantic import BaseModel, Field

CACHED_DOSSIERS_PATH = Path(__file__).with_name("cached_dossiers.json")

POLICY_PLAYBOOK: list[dict[str, str]] = [
    {
        "id": "SOP-2.4",
        "title": "Merchant (M*) Zero-Balance Accounting Rule",
        "rule": (
            "Recipients prefixed with 'M' are merchants whose destination balances are "
            "untracked (0.00). Do not flag M* PAYMENT transactions for destination ledger discrepancies."
        ),
    },
    {
        "id": "SOP-3.1",
        "title": "Account Takeover Full-Drain Rule",
        "rule": (
            "When a TRANSFER or CASH_OUT drains >=95% of oldbalanceOrg leaving newbalanceOrig=0.00, "
            "escalate to HARD_HOLD and freeze origin/destination pending forensic review."
        ),
    },
    {
        "id": "SOP-3.2",
        "title": "Paired TRANSFER -> CASH_OUT Mule Chain",
        "rule": (
            "A CASH_OUT matching a prior TRANSFER amount (+/-1%) within 0-3 hourly steps indicates "
            "a rapid cash-out attack chain; freeze funds and inspect upstream mule accounts."
        ),
    },
    {
        "id": "SOP-3.3",
        "title": "Destination Ledger Discrepancy Rule",
        "rule": (
            "For non-merchant (C*) recipients, if actual newbalanceDest diverges from "
            "(oldbalanceDest + amount) by >1.00, flag anomalous balance shift and hold transfer."
        ),
    },
    {
        "id": "SOP-4.1",
        "title": "Gray-Zone Step-Up OTP Verification",
        "rule": (
            "Transactions with calibrated fraud probability between 0.25 and 0.75 enter "
            "VERIFICATION_HOLD and require customer OTP/KYC confirmation before release."
        ),
    },
]


class InvestigationReport(BaseModel):
    tx_id: int
    risk_verdict: str = Field(
        ...,
        description="CONFIRMED_TAKEOVER_PATTERN | SUSPICIOUS_MULE_CHAIN | FALSE_POSITIVE_MERCHANT | NEEDS_OTP",
    )
    balance_shift_explanation: str
    mule_chain_findings: str
    recommended_hold_action: str = Field(
        ...,
        description="TRIGGER_OTP_HOLD | FREEZE_ORIG_AND_DEST | RELEASE_HOLD",
    )
    policy_citations: list[str]
    top_shap_drivers: list[dict[str, Any]]
    reasoning_trace: list[str] = Field(default_factory=list)
    mode: str = "deterministic_forensic"


def _load_cached_dossier(tx_id: int) -> dict[str, Any] | None:
    if not CACHED_DOSSIERS_PATH.exists():
        return None
    try:
        data = json.loads(CACHED_DOSSIERS_PATH.read_text(encoding="utf-8"))
        return data.get(str(tx_id))
    except Exception:
        return None


def retrieve_relevant_policies(forensics_payload: dict[str, Any]) -> list[dict[str, str]]:
    """Retrieve matching fraud SOP clauses grounded in deterministic forensic signals."""
    audit = forensics_payload["explanation"]["balance_audit"]
    subgraph = forensics_payload["subgraph"]
    prob = float(forensics_payload["explanation"]["calibrated_prob"])

    matched_ids: list[str] = []
    if audit["is_merchant_dest"] and audit["tx_type"] == "PAYMENT":
        matched_ids.append("SOP-2.4")
    if audit["origin"]["is_full_drain"] or audit["origin"]["drain_pct"] >= 95.0:
        matched_ids.append("SOP-3.1")
    if subgraph.get("paired_transfers"):
        matched_ids.append("SOP-3.2")
    if not audit["is_merchant_dest"] and abs(audit["destination"]["error_balance_dest"]) > 1.0:
        matched_ids.append("SOP-3.3")
    if 0.25 <= prob < 0.75 or not matched_ids:
        matched_ids.append("SOP-4.1")

    by_id = {p["id"]: p for p in POLICY_PLAYBOOK}
    return [by_id[pid] for pid in matched_ids if pid in by_id]


def _build_reasoning_trace(
    forensics_payload: dict[str, Any], policies: list[dict[str, str]]
) -> list[str]:
    orig_cnt = len(forensics_payload.get("origin_history", []))
    dest_cnt = len(forensics_payload.get("destination_history", []))
    nodes_cnt = len(forensics_payload.get("subgraph", {}).get("nodes", []))
    edges_cnt = len(forensics_payload.get("subgraph", {}).get("edges", []))
    return [
        "Balance Accounting Checked (Origin & Destination equations verified)",
        f"24h Account History Queried ({orig_cnt} origin, {dest_cnt} destination records)",
        f"2-Hop Mule Subgraph Traced ({nodes_cnt} nodes, {edges_cnt} directed edges)",
        f"Hold Policy Evaluated ({', '.join(p['id'] for p in policies)})",
    ]


def _deterministic_investigate(
    forensics_payload: dict[str, Any],
    policies: list[dict[str, str]],
) -> InvestigationReport:
    tx_id = int(forensics_payload["tx_id"])
    exp = forensics_payload["explanation"]
    prob = float(exp["calibrated_prob"])
    audit = exp["balance_audit"]
    orig = audit["origin"]
    dest = audit["destination"]
    subgraph = forensics_payload["subgraph"]
    paired = subgraph.get("paired_transfers", [])

    if audit["is_merchant_dest"] and prob < 0.25:
        verdict = "FALSE_POSITIVE_MERCHANT"
        action = "RELEASE_HOLD"
    elif prob >= 0.75 and paired:
        verdict = "CONFIRMED_TAKEOVER_PATTERN"
        action = "FREEZE_ORIG_AND_DEST"
    elif prob >= 0.75 or len(paired) > 0:
        verdict = "SUSPICIOUS_MULE_CHAIN"
        action = "FREEZE_ORIG_AND_DEST"
    elif prob >= 0.25:
        verdict = "NEEDS_OTP"
        action = "TRIGGER_OTP_HOLD"
    else:
        verdict = "FALSE_POSITIVE_MERCHANT" if audit["is_merchant_dest"] else "NEEDS_OTP"
        action = "RELEASE_HOLD"

    if audit["is_merchant_dest"]:
        dest_note = (
            f"Merchant recipient {dest['account']} (M*) does not report destination balances "
            f"(0.00 -> 0.00)."
        )
    else:
        dest_note = (
            f"Non-merchant recipient {dest['account']} shifted "
            f"{dest['old_balance']:,.2f} -> {dest['actual_new_balance']:,.2f} "
            f"(expected {dest['expected_new_balance']:,.2f}; ledger discrepancy "
            f"{dest['error_balance_dest']:,.2f})."
        )

    balance_explanation = (
        f"{audit['tx_type']} of {audit['amount']:,.2f} from {orig['account']} "
        f"({orig['old_balance']:,.2f} -> {orig['actual_new_balance']:,.2f}, "
        f"{orig['drain_pct']:.1f}% drain; origin error {orig['error_balance_orig']:,.2f}). "
        f"{dest_note}"
    )

    if paired:
        p0 = paired[0]
        mule_findings = (
            f"{subgraph['summary']} Upstream matching TRANSFER tx_id={p0['tx_id']} "
            f"({p0['nameOrig']} -> {p0['nameDest']} for {float(p0['amount']):,.2f} at step {p0['step']}) "
            f"matches this cash-out pattern."
        )
    else:
        mule_findings = subgraph["summary"]

    return InvestigationReport(
        tx_id=tx_id,
        risk_verdict=verdict,
        balance_shift_explanation=balance_explanation,
        mule_chain_findings=mule_findings,
        recommended_hold_action=action,
        policy_citations=[f"{p['id']}: {p['title']}" for p in policies],
        top_shap_drivers=exp["top_shap_features"],
        reasoning_trace=_build_reasoning_trace(forensics_payload, policies),
        mode="deterministic_forensic",
    )


def _try_gemini_synthesis(
    forensics_payload: dict[str, Any],
    policies: list[dict[str, str]],
    fallback: InvestigationReport,
) -> InvestigationReport:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        return fallback

    prompt = (
        "You are a financial fraud forensics analyst. Using ONLY the verified facts below, "
        "return a strict JSON object with keys: risk_verdict "
        "(CONFIRMED_TAKEOVER_PATTERN|SUSPICIOUS_MULE_CHAIN|FALSE_POSITIVE_MERCHANT|NEEDS_OTP), "
        "balance_shift_explanation, mule_chain_findings, recommended_hold_action "
        "(TRIGGER_OTP_HOLD|FREEZE_ORIG_AND_DEST|RELEASE_HOLD).\n\n"
        f"Forensics: {json.dumps(forensics_payload, default=str)[:4000]}\n"
        f"Policies: {json.dumps(policies)}"
    )
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={api_key}"
    )
    body = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
        }
    ).encode("utf-8")

    try:
        req = urlrequest.Request(
            url, data=body, headers={"Content-Type": "application/json"}, method="POST"
        )
        with urlrequest.urlopen(req, timeout=8) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text = raw["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        return InvestigationReport(
            tx_id=fallback.tx_id,
            risk_verdict=parsed.get("risk_verdict", fallback.risk_verdict),
            balance_shift_explanation=parsed.get(
                "balance_shift_explanation", fallback.balance_shift_explanation
            ),
            mule_chain_findings=parsed.get(
                "mule_chain_findings", fallback.mule_chain_findings
            ),
            recommended_hold_action=parsed.get(
                "recommended_hold_action", fallback.recommended_hold_action
            ),
            policy_citations=fallback.policy_citations,
            top_shap_drivers=fallback.top_shap_drivers,
            reasoning_trace=fallback.reasoning_trace,
            mode="gemini_rag_grounded",
        )
    except Exception:
        return fallback


def investigate_transaction(
    forensics_payload: dict[str, Any],
    use_llm: bool = True,
) -> dict[str, Any]:
    """Run Tier-2 Investigation Agent with Policy RAG, cached safety net, and deterministic fallback."""
    tx_id = int(forensics_payload["tx_id"])
    if os.getenv("DEMO_CACHED_MODE", "").lower() in ("1", "true", "yes"):
        cached = _load_cached_dossier(tx_id)
        if cached is not None:
            return cached

    policies = retrieve_relevant_policies(forensics_payload)
    fallback = _deterministic_investigate(forensics_payload, policies)
    if use_llm and os.getenv("GEMINI_API_KEY"):
        report = _try_gemini_synthesis(forensics_payload, policies, fallback)
    else:
        report = fallback
    return report.model_dump()


def answer_analyst_question(
    forensics_payload: dict[str, Any],
    report: dict[str, Any],
    question: str,
) -> dict[str, str]:
    """Answer analyst follow-up queries grounded in transaction forensics and policy RAG."""
    q = question.strip().lower()
    tx = forensics_payload["transaction"]
    audit = forensics_payload["explanation"]["balance_audit"]
    dest_hist = forensics_payload.get("destination_history", [])
    orig_hist = forensics_payload.get("origin_history", [])
    paired = forensics_payload.get("subgraph", {}).get("paired_transfers", [])
    top_drivers = forensics_payload["explanation"].get("top_shap_features", [])

    if "destination" in q or "history" in q:
        if not dest_hist:
            ans = (
                f"No prior 24-step transactions were found for destination {tx['nameDest']}. "
                f"Origin {tx['nameOrig']} has {len(orig_hist)} record(s) in the trailing window."
            )
        else:
            lines = [
                f"- step {h['step']}: {h['type']} {float(h['amount']):,.2f} ({h['nameOrig']} -> {h['nameDest']})"
                for h in dest_hist[:5]
            ]
            ans = (
                f"Trailing 24-step history for destination {tx['nameDest']} ({len(dest_hist)} tx found):\n"
                + "\n".join(lines)
            )
        return {"answer": ans, "mode": "deterministic_forensic"}

    if "200k" in q or "rule" in q or "legacy" in q or "miss" in q:
        amt = float(tx["amount"])
        flagged = int(tx.get("isFlaggedFraud", 0))
        if amt < 200_000:
            reason = (
                f"Amount {amt:,.2f} is below the legacy >200,000 single-transfer threshold, "
                "so isFlaggedFraud remained 0."
            )
        else:
            reason = (
                f"Even though amount {amt:,.2f} exceeds 200,000, PaySim's naive isFlaggedFraud={flagged} "
                "only triggers on rare consecutive massive transfers (16 of 8,213 frauds)."
            )
        driver_str = ", ".join(
            f"{d['feature']} ({d['shap_value']:+.3f})" for d in top_drivers[:3]
        )
        ans = (
            f"{reason} SentinelPay caught this via multi-signal TreeSHAP drivers: {driver_str}. "
            f"Audit note: {report['balance_shift_explanation']}"
        )
        return {"answer": ans, "mode": "deterministic_forensic"}

    if "sar" in q or "summary" in q or "draft" in q or "report" in q:
        pair_note = (
            f"Paired with upstream TRANSFER tx_id={paired[0]['tx_id']} ({float(paired[0]['amount']):,.2f})."
            if paired
            else "No upstream matching TRANSFER in 0-3 steps."
        )
        ans = (
            f"SUSPICIOUS ACTIVITY REPORT (DRAFT) — TX #{tx['tx_id']} (Step {tx['step']})\n"
            f"Verdict: {report['risk_verdict']} | Recommended Action: {report['recommended_hold_action']}\n"
            f"Parties: {tx['nameOrig']} -> {tx['nameDest']} | Type: {tx['type']} | Amount: {float(tx['amount']):,.2f}\n"
            f"Ledger Forensics: {report['balance_shift_explanation']}\n"
            f"Network Context: {pair_note}\n"
            f"Policy Citations: {', '.join(report['policy_citations'])}"
        )
        return {"answer": ans, "mode": "deterministic_forensic"}

    driver_str = ", ".join(
        f"{d['feature']}={d['value']} ({d['shap_value']:+.3f})" for d in top_drivers[:3]
    )
    ans = (
        f"TX #{tx['tx_id']} ({tx['type']} {float(tx['amount']):,.2f}) verdict is {report['risk_verdict']}. "
        f"{report['balance_shift_explanation']} Top ML drivers: {driver_str}. "
        f"Recommended action: {report['recommended_hold_action']}."
    )
    return {"answer": ans, "mode": "deterministic_forensic"}
