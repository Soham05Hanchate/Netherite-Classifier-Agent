export type RiskTier = "AUTO_APPROVE" | "VERIFICATION_HOLD" | "HARD_HOLD";

export type HoldStatus =
  | "APPROVED"
  | "PENDING_OTP"
  | "FROZEN"
  | "OTP_VERIFIED_RELEASE"
  | "CONFIRMED_FRAUD_FREEZE"
  | "RELEASED";

export interface StreamTxEvent {
  tx_id: number;
  step: number;
  type: "TRANSFER" | "CASH_OUT" | "PAYMENT" | "CASH_IN" | "DEBIT" | string;
  amount: number;
  nameOrig: string;
  nameDest: string;
  raw_prob: number;
  fraud_prob: number;
  risk_tier: RiskTier;
  latency_ms: number;
  hold_status: HoldStatus;
  actual_isFraud?: number;
  actual_isFlaggedFraud?: number;
}

export interface ShapDriver {
  feature: string;
  value: number;
  shap_value: number;
  direction: "increases_risk" | "decreases_risk";
}

export interface BalanceSide {
  account: string;
  old_balance: number;
  expected_new_balance: number;
  actual_new_balance: number;
  error_balance_orig?: number;
  error_balance_dest?: number;
  drain_pct?: number;
  is_full_drain?: boolean;
}

export interface BalanceAudit {
  tx_type: string;
  amount: number;
  is_merchant_dest: boolean;
  origin: BalanceSide;
  destination: BalanceSide;
  anomalies: string[];
}

export interface SubgraphNode {
  id: string;
  role: string;
}

export interface SubgraphEdge {
  source: string;
  target: string;
  tx_id: number;
  step: number;
  type: string;
  amount: number;
  is_target: boolean;
}

export interface InvestigationReport {
  tx_id: number;
  risk_verdict: string;
  balance_shift_explanation: string;
  mule_chain_findings: string;
  recommended_hold_action: string;
  policy_citations: string[];
  top_shap_drivers: ShapDriver[];
  reasoning_trace?: string[];
  mode: string;
}

export interface ForensicsPayload {
  tx_id: number;
  transaction: {
    tx_id: number;
    step: number;
    type: string;
    amount: number;
    nameOrig: string;
    oldbalanceOrg: number;
    newbalanceOrig: number;
    nameDest: string;
    oldbalanceDest: number;
    newbalanceDest: number;
    isFraud?: number;
    isFlaggedFraud?: number;
  };
  explanation: {
    raw_prob: number;
    calibrated_prob: number;
    top_shap_features: ShapDriver[];
    balance_audit: BalanceAudit;
  };
  origin_history: Array<Record<string, unknown>>;
  destination_history: Array<Record<string, unknown>>;
  subgraph: {
    nodes: SubgraphNode[];
    edges: SubgraphEdge[];
    paired_transfers: Array<Record<string, unknown>>;
    summary: string;
  };
  report?: InvestigationReport;
}

export interface ChatMessage {
  role: "user" | "agent";
  text: string;
}
