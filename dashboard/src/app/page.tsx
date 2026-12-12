"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { TopTelemetryBar } from "@/components/TopTelemetryBar";
import { LeftStreamPane } from "@/components/LeftStreamPane";
import { CenterForensicPane } from "@/components/CenterForensicPane";
import { RightAgentPane } from "@/components/RightAgentPane";
import { MobileSimulatorModal } from "@/components/MobileSimulatorModal";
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

export default function WarRoomPage() {
  const [apiOnline, setApiOnline] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 10 | 50>(10);
  const [filterHoldsOnly, setFilterHoldsOnly] = useState(false);

  const [streamRows, setStreamRows] = useState<StreamTxEvent[]>([]);
  const [holds, setHolds] = useState<StreamTxEvent[]>([]);
  const [selectedTx, setSelectedTx] = useState<StreamTxEvent | null>(null);
  const [forensics, setForensics] = useState<ForensicsPayload | null>(null);
  const [loadingForensics, setLoadingForensics] = useState(false);
  const [chatByTx, setChatByTx] = useState<Record<number, ChatMessage[]>>({});
  const [mobileModalOpen, setMobileModalOpen] = useState(false);

  const [txScored, setTxScored] = useState(0);
  const [fraudPrevented, setFraudPrevented] = useState(0);
  const [caughtBeyondLegacy, setCaughtBeyondLegacy] = useState(0);
  const demoIdxRef = useRef(0);

  // Check API health on mount; fallback cleanly to Demo Mode if offline
  useEffect(() => {
    let mounted = true;
    checkApiHealth().then((ok) => {
      if (!mounted) return;
      setApiOnline(ok);
      if (!ok) {
        setDemoMode(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const loadForensicsForTx = useCallback(
    async (tx: StreamTxEvent) => {
      setSelectedTx(tx);
      setLoadingForensics(true);
      try {
        if (demoMode || !apiOnline) {
          setForensics(buildMockForensics(tx));
        } else {
          const payload = await fetchForensics(tx.tx_id);
          setForensics(payload);
        }
      } catch {
        setForensics(buildMockForensics(tx));
      } finally {
        setLoadingForensics(false);
      }
    },
    [apiOnline, demoMode]
  );

  const ingestEvents = useCallback(
    (newEvents: StreamTxEvent[]) => {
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
        const addedDollars = newHolds.reduce((acc, h) => acc + h.amount, 0);
        const beyondLegacy = newHolds.filter(
          (h) => (h.actual_isFlaggedFraud ?? 0) === 0
        ).length;
        setFraudPrevented((d) => d + addedDollars);
        setCaughtBeyondLegacy((c) => c + beyondLegacy);
      }
    },
    []
  );

  // Auto-select first held transaction (or first event) once stream populates
  useEffect(() => {
    if (!selectedTx && holds.length > 0) {
      loadForensicsForTx(holds[0]);
    } else if (!selectedTx && streamRows.length > 0) {
      loadForensicsForTx(streamRows[0]);
    }
  }, [holds, streamRows, selectedTx, loadForensicsForTx]);

  // Live streaming loop (FastAPI /stream/next or Demo Mode)
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = speed === 50 ? 250 : speed === 10 ? 600 : 1200;
    const batchSize = speed === 50 ? 15 : speed === 10 ? 5 : 1;

    const timer = setInterval(async () => {
      if (demoMode || !apiOnline) {
        const nextSlice: StreamTxEvent[] = [];
        for (let i = 0; i < Math.min(batchSize, 2); i++) {
          const item = DEMO_EVENTS[demoIdxRef.current % DEMO_EVENTS.length];
          nextSlice.push({
            ...item,
            tx_id: item.tx_id + Math.floor(demoIdxRef.current / DEMO_EVENTS.length) * 1000,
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
        setDemoMode(true);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isPlaying, speed, demoMode, apiOnline, ingestEvents]);

  const handleReset = async () => {
    setStreamRows([]);
    setHolds([]);
    setSelectedTx(null);
    setForensics(null);
    setTxScored(0);
    setFraudPrevented(0);
    setCaughtBeyondLegacy(0);
    demoIdxRef.current = 0;
    if (!demoMode && apiOnline) {
      try {
        await fetchStreamBatch(1, true);
      } catch {
        // Ignore reset failure
      }
    }
  };

  const handleHoldDecision = async (txId: number, decision: HoldStatus) => {
    const memo = forensics?.report?.balance_shift_explanation;
    if (!demoMode && apiOnline) {
      try {
        await resolveHoldDecision(txId, decision, memo);
      } catch {
        // Update local state gracefully even if offline
      }
    }
    setHolds((prev) =>
      prev.map((h) => (h.tx_id === txId ? { ...h, hold_status: decision } : h))
    );
    setStreamRows((prev) =>
      prev.map((r) => (r.tx_id === txId ? { ...r, hold_status: decision } : r))
    );
    if (selectedTx?.tx_id === txId) {
      setSelectedTx((prev) => (prev ? { ...prev, hold_status: decision } : prev));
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
    if (!demoMode && apiOnline) {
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

  const handleSimulateTakeover = async () => {
    const simulatedTx = {
      tx_id: Math.floor(9_100_000 + Math.random() * 50_000),
      step: 743,
      type: "TRANSFER",
      amount: 181.0,
      nameOrig: "C1305486145",
      oldbalanceOrg: 181.0,
      newbalanceOrig: 0.0,
      nameDest: "C553264065",
      oldbalanceDest: 0.0,
      newbalanceDest: 0.0,
    };

    let scored: StreamTxEvent;
    if (!demoMode && apiOnline) {
      try {
        scored = await scoreTransaction(simulatedTx);
      } catch {
        scored = {
          ...simulatedTx,
          raw_prob: 0.999,
          fraud_prob: 1.0,
          risk_tier: "HARD_HOLD",
          latency_ms: 5.2,
          hold_status: "FROZEN",
          actual_isFraud: 1,
          actual_isFlaggedFraud: 0,
        };
      }
    } else {
      scored = {
        ...simulatedTx,
        raw_prob: 0.999,
        fraud_prob: 1.0,
        risk_tier: "HARD_HOLD",
        latency_ms: 5.2,
        hold_status: "FROZEN",
        actual_isFraud: 1,
        actual_isFlaggedFraud: 0,
      };
    }

    ingestEvents([scored]);
    await loadForensicsForTx(scored);
  };

  const txPerSec = isPlaying
    ? speed === 50
      ? 60.0
      : speed === 10
        ? 8.3
        : 0.8
    : 0.0;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#0B0F17]">
      <TopTelemetryBar
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        speed={speed}
        onSpeedChange={setSpeed}
        onReset={handleReset}
        demoMode={demoMode}
        onToggleDemoMode={() => setDemoMode((d) => !d)}
        apiOnline={apiOnline}
        txScored={txScored}
        txPerSec={txPerSec}
        fraudPreventedDollars={fraudPrevented}
        activeHoldsCount={
          holds.filter(
            (h) =>
              h.hold_status === "PENDING_OTP" || h.hold_status === "FROZEN"
          ).length
        }
        filterHoldsOnly={filterHoldsOnly}
        onToggleFilterHolds={() => setFilterHoldsOnly((f) => !f)}
        caughtBeyondLegacy={caughtBeyondLegacy}
        onOpenMobileSimulator={() => setMobileModalOpen(true)}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <LeftStreamPane
          holds={holds}
          streamRows={streamRows}
          selectedTxId={selectedTx?.tx_id ?? null}
          onSelectTx={loadForensicsForTx}
          filterHoldsOnly={filterHoldsOnly}
        />

        <CenterForensicPane forensics={forensics} loading={loadingForensics} />

        <RightAgentPane
          forensics={forensics}
          chatMessages={selectedTx ? chatByTx[selectedTx.tx_id] ?? [] : []}
          onAskAgent={handleAskAgent}
          onHoldDecision={(decision) =>
            selectedTx ? handleHoldDecision(selectedTx.tx_id, decision) : Promise.resolve()
          }
          onOpenMobilePreview={() => setMobileModalOpen(true)}
        />
      </main>

      <MobileSimulatorModal
        isOpen={mobileModalOpen}
        onClose={() => setMobileModalOpen(false)}
        activeTx={selectedTx}
        onSimulateTakeover={handleSimulateTakeover}
        onResolveFromPhone={handleHoldDecision}
      />
    </div>
  );
}

function buildOfflineAnswer(forensics: ForensicsPayload, question: string): string {
  const q = question.toLowerCase();
  const tx = forensics.transaction;
  if (q.includes("200k") || q.includes("rule") || q.includes("miss")) {
    return `Amount $${tx.amount.toLocaleString("en-US")} bypassed the naive >200k rule (isFlaggedFraud=${tx.isFlaggedFraud ?? 0}), but SentinelPay caught it via TreeSHAP balance anomalies (${forensics.explanation.top_shap_features
      .slice(0, 2)
      .map((d) => `${d.feature}: ${d.shap_value > 0 ? "+" : ""}${d.shap_value}`)
      .join(", ")}).`;
  }
  if (q.includes("sar") || q.includes("draft")) {
    return `SAR DRAFT — TX #${tx.tx_id} (step ${tx.step})\nParties: ${tx.nameOrig} -> ${tx.nameDest} | ${tx.type} $${tx.amount.toFixed(2)}\nFinding: ${forensics.report?.balance_shift_explanation ?? "Balance discrepancy flagged."}`;
  }
  if (q.includes("history") || q.includes("destination")) {
    return `Destination ${tx.nameDest} has ${forensics.destination_history.length} prior 24h transaction(s). ${forensics.subgraph.summary}`;
  }
  return forensics.report?.balance_shift_explanation ?? "Forensic check complete.";
}
