import type { ForensicsPayload, StreamTxEvent } from "./types";

export const DEMO_EVENTS: StreamTxEvent[] = [
  {
    tx_id: 6272025,
    step: 621,
    type: "PAYMENT",
    amount: 9839.64,
    nameOrig: "C1231006815",
    nameDest: "M1979787155",
    raw_prob: 0.0001,
    fraud_prob: 0.0,
    risk_tier: "AUTO_APPROVE",
    latency_ms: 4.1,
    hold_status: "APPROVED",
    actual_isFraud: 0,
    actual_isFlaggedFraud: 0,
  },
  {
    tx_id: 6272031,
    step: 621,
    type: "TRANSFER",
    amount: 181.0,
    nameOrig: "C1305486145",
    nameDest: "C553264065",
    raw_prob: 0.9984,
    fraud_prob: 0.99,
    risk_tier: "HARD_HOLD",
    latency_ms: 5.4,
    hold_status: "FROZEN",
    actual_isFraud: 1,
    actual_isFlaggedFraud: 0,
  },
  {
    tx_id: 6272032,
    step: 621,
    type: "CASH_OUT",
    amount: 181.0,
    nameOrig: "C840083671",
    nameDest: "C38997010",
    raw_prob: 0.9992,
    fraud_prob: 1.0,
    risk_tier: "HARD_HOLD",
    latency_ms: 5.8,
    hold_status: "FROZEN",
    actual_isFraud: 1,
    actual_isFlaggedFraud: 0,
  },
  {
    tx_id: 6272040,
    step: 621,
    type: "PAYMENT",
    amount: 1864.28,
    nameOrig: "C1666544295",
    nameDest: "M2044282225",
    raw_prob: 0.0002,
    fraud_prob: 0.0,
    risk_tier: "AUTO_APPROVE",
    latency_ms: 3.9,
    hold_status: "APPROVED",
    actual_isFraud: 0,
    actual_isFlaggedFraud: 0,
  },
  {
    tx_id: 6272055,
    step: 622,
    type: "TRANSFER",
    amount: 84500.0,
    nameOrig: "C491029384",
    nameDest: "C771928374",
    raw_prob: 0.56,
    fraud_prob: 0.56,
    risk_tier: "VERIFICATION_HOLD",
    latency_ms: 6.1,
    hold_status: "PENDING_OTP",
    actual_isFraud: 1,
    actual_isFlaggedFraud: 0,
  },
  {
    tx_id: 6272068,
    step: 622,
    type: "TRANSFER",
    amount: 339682.13,
    nameOrig: "C1529008245",
    nameDest: "C1881841831",
    raw_prob: 0.999,
    fraud_prob: 1.0,
    risk_tier: "HARD_HOLD",
    latency_ms: 5.2,
    hold_status: "FROZEN",
    actual_isFraud: 1,
    actual_isFlaggedFraud: 0,
  },
  {
    tx_id: 6272075,
    step: 622,
    type: "PAYMENT",
    amount: 11668.14,
    nameOrig: "C2048537720",
    nameDest: "M1230701703",
    raw_prob: 0.0001,
    fraud_prob: 0.0,
    risk_tier: "AUTO_APPROVE",
    latency_ms: 4.0,
    hold_status: "APPROVED",
    actual_isFraud: 0,
    actual_isFlaggedFraud: 0,
  },
];

export function buildMockForensics(tx: StreamTxEvent): ForensicsPayload {
  const isMerchant = tx.nameDest.startsWith("M");
  const isHeld = tx.risk_tier !== "AUTO_APPROVE";
  const isCashOut = tx.type === "CASH_OUT";
  const oldOrig = isHeld ? tx.amount : tx.amount * 3.2;
  const newOrig = isHeld ? 0.0 : oldOrig - tx.amount;
  const oldDest = isCashOut && tx.tx_id === 6272032 ? 21182.0 : isMerchant ? 0.0 : 4500.0;
  const newDest = isHeld ? 0.0 : isMerchant ? 0.0 : oldDest + tx.amount;
  const errDest = isMerchant ? 0.0 : oldDest + tx.amount - newDest;

  const anomalies: string[] = [];
  if (isHeld) {
    anomalies.push(
      `Origin ${tx.nameOrig} drained 100.0% (${oldOrig.toLocaleString("en-US", { minimumFractionDigits: 2 })} -> 0.00).`
    );
  }
  if (!isMerchant && Math.abs(errDest) > 1) {
    anomalies.push(
      `Destination Ledger Mismatch (${tx.nameDest}): Expected ${(oldDest + tx.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}, Actual ${newDest.toLocaleString("en-US", { minimumFractionDigits: 2 })}.`
    );
  }
  if (isCashOut && isHeld) {
    anomalies.push(`CASH_OUT of ${tx.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} matches upstream TRANSFER within 0-3 steps.`);
  }

  return {
    tx_id: tx.tx_id,
    transaction: {
      tx_id: tx.tx_id,
      step: tx.step,
      type: tx.type,
      amount: tx.amount,
      nameOrig: tx.nameOrig,
      oldbalanceOrg: oldOrig,
      newbalanceOrig: newOrig,
      nameDest: tx.nameDest,
      oldbalanceDest: oldDest,
      newbalanceDest: newDest,
      isFraud: tx.actual_isFraud ?? (isHeld ? 1 : 0),
      isFlaggedFraud: tx.actual_isFlaggedFraud ?? 0,
    },
    explanation: {
      raw_prob: tx.raw_prob,
      calibrated_prob: tx.fraud_prob,
      top_shap_features: isHeld
        ? [
            { feature: "origDrainRatio", value: 1.0, shap_value: 4.82, direction: "increases_risk" },
            { feature: "errorBalanceDest", value: errDest, shap_value: 3.91, direction: "increases_risk" },
            { feature: "is_paired_cashout", value: isCashOut ? 1 : 0, shap_value: isCashOut ? 3.44 : 0.45, direction: "increases_risk" },
            { feature: "isOrigZeroAfter", value: 1, shap_value: 2.18, direction: "increases_risk" },
            { feature: "isMerchantDest", value: 0, shap_value: 0.62, direction: "increases_risk" },
          ]
        : [
            { feature: "isMerchantDest", value: 1, shap_value: -3.25, direction: "decreases_risk" },
            { feature: "origDrainRatio", value: 0.31, shap_value: -2.41, direction: "decreases_risk" },
            { feature: "errorBalanceDest", value: 0.0, shap_value: -1.85, direction: "decreases_risk" },
            { feature: "is_paired_cashout", value: 0, shap_value: -1.12, direction: "decreases_risk" },
            { feature: "isOrigZeroAfter", value: 0, shap_value: -0.94, direction: "decreases_risk" },
          ],
      balance_audit: {
        tx_type: tx.type,
        amount: tx.amount,
        is_merchant_dest: isMerchant,
        origin: {
          account: tx.nameOrig,
          old_balance: oldOrig,
          expected_new_balance: oldOrig - tx.amount,
          actual_new_balance: newOrig,
          error_balance_orig: 0.0,
          drain_pct: isHeld ? 100.0 : 31.2,
          is_full_drain: isHeld,
        },
        destination: {
          account: tx.nameDest,
          old_balance: oldDest,
          expected_new_balance: isMerchant ? 0.0 : oldDest + tx.amount,
          actual_new_balance: newDest,
          error_balance_dest: errDest,
        },
        anomalies,
      },
    },
    origin_history: [],
    destination_history: isHeld
      ? [{ step: tx.step - 1, type: "TRANSFER", amount: tx.amount, nameOrig: "C1305486145", nameDest: tx.nameDest }]
      : [],
    subgraph: {
      nodes: [
        { id: tx.nameOrig, role: "target_origin" },
        { id: tx.nameDest, role: isMerchant ? "merchant" : "target_destination" },
        ...(isHeld
          ? [
              { id: "C1305486145", role: "paired_transfer_origin" },
              { id: "C553264065", role: "paired_transfer_dest" },
            ]
          : []),
      ],
      edges: [
        {
          source: tx.nameOrig,
          target: tx.nameDest,
          tx_id: tx.tx_id,
          step: tx.step,
          type: tx.type,
          amount: tx.amount,
          is_target: true,
        },
        ...(isHeld
          ? [
              {
                source: "C1305486145",
                target: "C553264065",
                tx_id: tx.tx_id - 1,
                step: tx.step,
                type: "PAIRED_TRANSFER",
                amount: tx.amount,
                is_target: false,
              },
              {
                source: "C553264065",
                target: tx.nameOrig,
                tx_id: tx.tx_id - 1,
                step: tx.step,
                type: "TRANSFER",
                amount: tx.amount,
                is_target: false,
              },
            ]
          : []),
      ],
      paired_transfers: isHeld
        ? [{ tx_id: tx.tx_id - 1, step: tx.step, amount: tx.amount, nameOrig: "C1305486145", nameDest: "C553264065" }]
        : [],
      summary: isHeld
        ? `2-hop subgraph traced 4 accounts and 3 edges (paired TRANSFER of ${tx.amount.toFixed(2)} within 0-3 steps).`
        : `Normal ${tx.type} to ${isMerchant ? "Merchant M*" : "Customer C*"} account.`,
    },
    report: {
      tx_id: tx.tx_id,
      risk_verdict:
        tx.risk_tier === "HARD_HOLD"
          ? "CONFIRMED_TAKEOVER_PATTERN"
          : tx.risk_tier === "VERIFICATION_HOLD"
            ? "NEEDS_OTP"
            : "FALSE_POSITIVE_MERCHANT",
      balance_shift_explanation: isHeld
        ? `${tx.type} of ${tx.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} drained ${tx.nameOrig} 100.0% (${oldOrig.toLocaleString("en-US", { minimumFractionDigits: 2 })} -> 0.00), while non-merchant ${tx.nameDest} showed a ${errDest.toLocaleString("en-US", { minimumFractionDigits: 2 })} ledger discrepancy.`
        : `Legitimate ${tx.type} of ${tx.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} to merchant ${tx.nameDest} (M* accounts do not track destination balances).`,
      mule_chain_findings: isHeld
        ? `Matched upstream TRANSFER of ${tx.amount.toFixed(2)} in step ${tx.step} consistent with account-takeover cash-out.`
        : "No mule chaining detected.",
      recommended_hold_action:
        tx.risk_tier === "HARD_HOLD"
          ? "FREEZE_ORIG_AND_DEST"
          : tx.risk_tier === "VERIFICATION_HOLD"
            ? "TRIGGER_OTP_HOLD"
            : "RELEASE_HOLD",
      policy_citations: isHeld
        ? ["SOP-3.1: Account Takeover Full-Drain Rule", "SOP-3.2: Paired TRANSFER -> CASH_OUT Mule Chain"]
        : ["SOP-2.4: Merchant (M*) Zero-Balance Accounting Rule"],
      top_shap_drivers: [],
      reasoning_trace: [
        "Balance Accounting Checked (Origin & Destination equations verified)",
        `24h Account History Queried (${isHeld ? "1" : "0"} linked records)`,
        `2-Hop Mule Subgraph Traced (${isHeld ? "4" : "2"} nodes)`,
        `Hold Policy Evaluated (${isHeld ? "SOP-3.1, SOP-3.2" : "SOP-2.4"})`,
      ],
      mode: "demo_fallback",
    },
  };
}
