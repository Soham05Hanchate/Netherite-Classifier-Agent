"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { TopRibbon, type NavTab } from "@/components/TopRibbon";
import {
  ReviewTransactionView,
  type TxFormValues,
} from "@/components/ReviewTransactionView";
import { PipelineHistoryView } from "@/components/PipelineHistoryView";
import { ChatbotWidget } from "@/components/ChatbotWidget";
import {
  askAnalystAgent,
  checkApiHealth,
  fetchForensics,
  fetchStreamBatch,
  resolveHoldDecision,
  scoreTransaction,
} from "@/lib/api";
import { buildMockForensics, DEMO_EVENTS } from "@/lib/mockData";
import type {
  ChatMessage,
  ForensicsPayload,
  HoldStatus,
  StreamTxEvent,
} from "@/lib/types";

export default function LedgerWatchApp() {
  const [activeTab, setActiveTab] = useState<NavTab>("review");
  const [apiOnline, setApiOnline] = useState(false);

  // Review state (Left & Right cards)
  const [assessedTx, setAssessedTx] = useState<StreamTxEvent | null>(null);
  const [forensics, setForensics] = useState<ForensicsPayload | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  // Pipeline & Execution History state (default paused so Execution History stays clean)
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 10 | 50>(10);
  const [streamRows, setStreamRows] = useState<StreamTxEvent[]>([]);
  const [holds, setHolds] = useState<StreamTxEvent[]>([]);
  const [txScored, setTxScored] = useState(0);
  const [fraudPrevented, setFraudPrevented] = useState(0);
  const [caughtBeyondLegacy, setCaughtBeyondLegacy] = useState(0);
  const demoIdxRef = useRef(0);

  // Expandable Chatbot Widget
  const [chatOpen, setChatOpen] = useState(false);
  const [chatByTx, setChatByTx] = useState<Record<number, ChatMessage[]>>({});

  useEffect(() => {
    let mounted = true;
    checkApiHealth().then((ok) => {
      if (mounted) setApiOnline(ok);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const ingestEvents = useCallback((newEvents: StreamTxEvent[]) => {
    if (newEvents.length === 0) return;

    setStreamRows((prev) => [...newEvents.slice().reverse(), ...prev].slice(0, 120));
    setTxScored((n) => n + newEvents.length);

    const newHolds = newEvents.filter((e) => e.risk_tier !== "AUTO_APPROVE");
    if (newHolds.length > 0) {
      setHolds((prev) => {
        const existingIds = new Set(prev.map((p) => p.tx_id));
        const uniqueNew = newHolds.filter((h) => !existingIds.has(h.tx_id));
        return [...uniqueNew.reverse(), ...prev].slice(0, 100);
      });
      setFraudPrevented(
        (d) => d + newHolds.reduce((acc, h) => acc + h.amount, 0)
      );
      setCaughtBeyondLegacy(
        (c) =>
          c +
          newHolds.filter((h) => (h.actual_isFlaggedFraud ?? 0) === 0).length
      );
    }
  }, []);

  // Background stream replay for Pipeline & execution history
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = speed === 50 ? 250 : speed === 10 ? 600 : 1200;
    const batchSize = speed === 50 ? 15 : speed === 10 ? 5 : 1;

    const timer = setInterval(async () => {
      if (!apiOnline) {
        const nextSlice: StreamTxEvent[] = [];
        for (let i = 0; i < Math.min(batchSize, 2); i++) {
          const item = DEMO_EVENTS[demoIdxRef.current % DEMO_EVENTS.length];
          nextSlice.push({
            ...item,
            tx_id:
              item.tx_id +
              Math.floor(demoIdxRef.current / DEMO_EVENTS.length) * 1000,
          });
          demoIdxRef.current += 1;
        }
        ingestEvents(nextSlice);
        return;
      }

      try {
        const data = await fetchStreamBatch(batchSize, false);
        ingestEvents(data.events);
      } catch {
        setApiOnline(false);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isPlaying, speed, apiOnline, ingestEvents]);

  const loadForensicsForTx = useCallback(
    async (tx: StreamTxEvent) => {
      setAssessedTx(tx);
      try {
        if (!apiOnline) {
          setForensics(buildMockForensics(tx));
        } else {
          const payload = await fetchForensics(tx.tx_id);
          setForensics(payload);
        }
      } catch {
        setForensics(buildMockForensics(tx));
      }
    },
    [apiOnline]
  );

  const handleAssessForm = async (values: TxFormValues) => {
    setSubmittingReview(true);
    const txId = Math.floor(9_200_000 + Math.random() * 70_000);
    const payload = { tx_id: txId, ...values };

    try {
      let scored: StreamTxEvent;
      if (apiOnline) {
        try {
          scored = await scoreTransaction(payload);
        } catch {
          setApiOnline(false);
          scored = scoreOfflineFallback(payload);
        }
      } else {
        scored = scoreOfflineFallback(payload);
      }

      ingestEvents([scored]);
      setAssessedTx(scored);

      if (apiOnline) {
        try {
          const f = await fetchForensics(scored.tx_id);
          setForensics(f);
          return;
        } catch {
          // Fall through to form-accurate offline forensics
        }
      }
      setForensics(buildOfflineFormForensics(scored, values));
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleHoldDecision = async (txId: number, decision: HoldStatus) => {
    const memo = forensics?.report?.balance_shift_explanation;
    if (apiOnline) {
      try {
        await resolveHoldDecision(txId, decision, memo);
      } catch {
        // Gracefully update UI state
      }
    }
    setHolds((prev) =>
      prev.map((h) => (h.tx_id === txId ? { ...h, hold_status: decision } : h))
    );
    setStreamRows((prev) =>
      prev.map((r) => (r.tx_id === txId ? { ...r, hold_status: decision } : r))
    );
    if (assessedTx?.tx_id === txId) {
      setAssessedTx((prev) => (prev ? { ...prev, hold_status: decision } : prev));
    }
  };

  const handleAskAgent = async (question: string) => {
    if (!forensics) return;
    const txId = forensics.tx_id;
    setChatByTx((prev) => ({
      ...prev,
      [txId]: [...(prev[txId] ?? []), { role: "user", text: question }],
    }));

    let answer = "";
    if (apiOnline) {
      try {
        const res = await askAnalystAgent(txId, question);
        answer = res.answer;
      } catch {
        answer = buildOfflineAnswer(forensics, question);
      }
    } else {
      answer = buildOfflineAnswer(forensics, question);
    }

    setChatByTx((prev) => ({
      ...prev,
      [txId]: [...(prev[txId] ?? []), { role: "agent", text: answer }],
    }));
  };

  const handleResetStream = async () => {
    setStreamRows([]);
    setHolds([]);
    setTxScored(0);
    setFraudPrevented(0);
    setCaughtBeyondLegacy(0);
    demoIdxRef.current = 0;
    if (apiOnline) {
      try {
        await fetchStreamBatch(1, true);
      } catch {
        // Ignore reset failure
      }
    }
  };

  const activeHoldsCount = holds.filter(
    (h) => h.hold_status === "PENDING_OTP" || h.hold_status === "FROZEN"
  ).length;

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#0B1528]">
      <TopRibbon
        activeTab={activeTab}
        onTabChange={setActiveTab}
        activeHoldsCount={activeHoldsCount}
      />

      <main>
        {activeTab === "review" ? (
          <ReviewTransactionView
            assessedTx={assessedTx}
            forensics={forensics}
            submitting={submittingReview}
            onAssess={handleAssessForm}
            onHoldDecision={handleHoldDecision}
            onOpenChat={() => setChatOpen(true)}
            onOpenPipeline={() => setActiveTab("pipeline")}
          />
        ) : (
          <PipelineHistoryView
            isPlaying={isPlaying}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            speed={speed}
            onSpeedChange={setSpeed}
            onReset={handleResetStream}
            txScored={txScored}
            fraudPrevented={fraudPrevented}
            caughtBeyondLegacy={caughtBeyondLegacy}
            holds={holds}
            streamRows={streamRows}
            selectedTx={assessedTx}
            forensics={forensics}
            onSelectTx={loadForensicsForTx}
            onHoldDecision={handleHoldDecision}
          />
        )}
      </main>

      <ChatbotWidget
        isOpen={chatOpen}
        onToggleOpen={() => setChatOpen((o) => !o)}
        forensics={forensics}
        messages={forensics ? chatByTx[forensics.tx_id] ?? [] : []}
        onAsk={handleAskAgent}
      />
    </div>
  );
}

function scoreOfflineFallback(tx: {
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
}): StreamTxEvent {
  const isMerchant = tx.nameDest.startsWith("M");
  const isFullDrain = tx.oldbalanceOrg > 0 && tx.newbalanceOrig === 0 && tx.amount > 0;
  const errDest = isMerchant ? 0 : tx.oldbalanceDest + tx.amount - tx.newbalanceDest;
  const highRisk =
    (tx.type === "TRANSFER" || tx.type === "CASH_OUT") &&
    isFullDrain &&
    (Math.abs(errDest) > 1 || tx.amount > 0);
  const fraudProb =
    tx.type === "PAYMENT" && isMerchant
      ? 0.001
      : highRisk
        ? 0.99
        : isFullDrain
          ? 0.55
          : 0.02;
  const riskTier =
    fraudProb >= 0.75
      ? "HARD_HOLD"
      : fraudProb >= 0.25
        ? "VERIFICATION_HOLD"
        : "AUTO_APPROVE";

  return {
    tx_id: tx.tx_id,
    step: tx.step,
    type: tx.type,
    amount: tx.amount,
    nameOrig: tx.nameOrig,
    nameDest: tx.nameDest,
    raw_prob: fraudProb,
    fraud_prob: fraudProb,
    risk_tier: riskTier,
    latency_ms: 5.1,
    hold_status:
      riskTier === "HARD_HOLD"
        ? "FROZEN"
        : riskTier === "VERIFICATION_HOLD"
          ? "PENDING_OTP"
          : "APPROVED",
    actual_isFlaggedFraud: 0,
  };
}

function buildOfflineFormForensics(
  scored: StreamTxEvent,
  values: TxFormValues
): ForensicsPayload {
  const base = buildMockForensics(scored);
  const isMerchant = values.nameDest.startsWith("M");
  const errOrig =
    values.type === "CASH_IN"
      ? values.newbalanceOrig - (values.oldbalanceOrg + values.amount)
      : values.newbalanceOrig + values.amount - values.oldbalanceOrg;
  const errDest = isMerchant
    ? 0.0
    : values.oldbalanceDest + values.amount - values.newbalanceDest;
  const isFullDrain =
    values.oldbalanceOrg > 0 && values.newbalanceOrig === 0 && values.amount > 0;
  const drainPct =
    values.oldbalanceOrg > 0
      ? Math.min(100, (values.amount / values.oldbalanceOrg) * 100)
      : 0;

  base.transaction = { ...values, tx_id: scored.tx_id };
  base.explanation.balance_audit.origin = {
    account: values.nameOrig,
    old_balance: values.oldbalanceOrg,
    expected_new_balance:
      values.type === "CASH_IN"
        ? values.oldbalanceOrg + values.amount
        : values.oldbalanceOrg - values.amount,
    actual_new_balance: values.newbalanceOrig,
    error_balance_orig: errOrig,
    drain_pct: drainPct,
    is_full_drain: isFullDrain,
  };
  base.explanation.balance_audit.destination = {
    account: values.nameDest,
    old_balance: values.oldbalanceDest,
    expected_new_balance: isMerchant ? 0 : values.oldbalanceDest + values.amount,
    actual_new_balance: values.newbalanceDest,
    error_balance_dest: errDest,
  };
  return base;
}

function buildOfflineAnswer(forensics: ForensicsPayload, question: string): string {
  const q = question.toLowerCase();
  const tx = forensics.transaction;
  if (q.includes("200k") || q.includes("rule") || q.includes("miss")) {
    return `Amount $${tx.amount.toLocaleString("en-US")} bypassed the naive >200k rule (isFlaggedFraud=${tx.isFlaggedFraud ?? 0}), whereas LedgerWatch scored it at ${(forensics.explanation.calibrated_prob * 100).toFixed(1)}% using TreeSHAP balance signals.`;
  }
  if (q.includes("sar") || q.includes("draft")) {
    return `SAR DRAFT — TX #${tx.tx_id} (step ${tx.step})\nParties: ${tx.nameOrig} -> ${tx.nameDest} | ${tx.type} $${tx.amount.toFixed(2)}\nFinding: ${forensics.report?.balance_shift_explanation ?? "Balance discrepancy flagged."}`;
  }
  if (q.includes("history") || q.includes("destination")) {
    return `Destination ${tx.nameDest} has ${forensics.destination_history.length} trailing 24h record(s). ${forensics.subgraph.summary}`;
  }
  return (
    forensics.report?.balance_shift_explanation ??
    "Transaction assessed against balance integrity and historical patterns."
  );
}
