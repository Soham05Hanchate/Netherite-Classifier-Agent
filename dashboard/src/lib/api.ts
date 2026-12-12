import type { ForensicsPayload, HoldStatus, StreamTxEvent } from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function checkApiHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data.model_loaded);
  } catch {
    return false;
  }
}

export async function fetchStreamBatch(
  batchSize = 5,
  reset = false
): Promise<{ cursor: number; total: number; events: StreamTxEvent[] }> {
  const res = await fetch(
    `${API_BASE_URL}/stream/next?batch_size=${batchSize}&reset=${reset}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(`Stream batch failed: ${res.status}`);
  return res.json();
}

export async function scoreTransaction(tx: {
  tx_id?: number;
  step: number;
  type: string;
  amount: number;
  nameOrig: string;
  oldbalanceOrg: number;
  newbalanceOrig: number;
  nameDest: string;
  oldbalanceDest: number;
  newbalanceDest: number;
}): Promise<StreamTxEvent> {
  const res = await fetch(`${API_BASE_URL}/score`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tx),
  });
  if (!res.ok) throw new Error(`Score failed: ${res.status}`);
  return res.json();
}

export async function fetchForensics(txId: number): Promise<ForensicsPayload> {
  const res = await fetch(`${API_BASE_URL}/forensics/tx/${txId}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Forensics failed: ${res.status}`);
  return res.json();
}

export async function resolveHoldDecision(
  txId: number,
  decision: HoldStatus,
  forensicMemo?: string
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/holds/${txId}/resolve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision, forensic_memo: forensicMemo }),
  });
  if (!res.ok) throw new Error(`Resolve failed: ${res.status}`);
}

export async function askAnalystAgent(
  txId: number,
  question: string
): Promise<{ answer: string; mode: string }> {
  const res = await fetch(`${API_BASE_URL}/agent/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tx_id: txId, question }),
  });
  if (!res.ok) throw new Error(`Agent chat failed: ${res.status}`);
  return res.json();
}
