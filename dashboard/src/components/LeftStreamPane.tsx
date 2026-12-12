"use client";

import React from "react";
import { ArrowRight, ShieldAlert, Radio } from "lucide-react";
import type { StreamTxEvent } from "@/lib/types";

interface LeftStreamPaneProps {
  holds: StreamTxEvent[];
  streamRows: StreamTxEvent[];
  selectedTxId: number | null;
  onSelectTx: (tx: StreamTxEvent) => void;
  filterHoldsOnly: boolean;
}

function getStatusPill(tx: StreamTxEvent) {
  if (tx.hold_status === "OTP_VERIFIED_RELEASE" || tx.hold_status === "RELEASED") {
    return {
      label: "RELEASED",
      cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    };
  }
  if (tx.hold_status === "CONFIRMED_FRAUD_FREEZE" || tx.risk_tier === "HARD_HOLD") {
    return {
      label: tx.hold_status === "CONFIRMED_FRAUD_FREEZE" ? "FROZEN (CONFIRMED)" : "FROZEN",
      cls: "bg-red-500/15 text-red-400 border-red-500/30",
    };
  }
  if (tx.risk_tier === "VERIFICATION_HOLD" || tx.hold_status === "PENDING_OTP") {
    return {
      label: "OTP_PENDING",
      cls: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    };
  }
  return {
    label: "AUTO_APPROVE",
    cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  };
}

export function LeftStreamPane({
  holds,
  streamRows,
  selectedTxId,
  onSelectTx,
  filterHoldsOnly,
}: LeftStreamPaneProps) {
  const displayedStream = filterHoldsOnly
    ? streamRows.filter((r) => r.risk_tier !== "AUTO_APPROVE")
    : streamRows;

  return (
    <aside className="w-[28%] min-w-[300px] h-full border-r border-[#1F2937] bg-[#0B0F17] flex flex-col overflow-hidden">
      {/* Top Half: Pinned Active Hold Queue */}
      <div className="h-1/2 flex flex-col border-b border-[#1F2937] overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#111827] border-b border-[#1F2937] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Active Hold Queue
            </h2>
          </div>
          <span className="font-mono text-xs px-2 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/30">
            {holds.length} Flagged
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {holds.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 text-center px-4">
              Waiting for VERIFICATION_HOLD or HARD_HOLD events...
            </div>
          ) : (
            holds.map((tx) => {
              const isSelected = tx.tx_id === selectedTxId;
              const pill = getStatusPill(tx);
              const isAmber = tx.risk_tier === "VERIFICATION_HOLD";
              return (
                <button
                  key={tx.tx_id}
                  type="button"
                  onClick={() => onSelectTx(tx)}
                  className={`w-full text-left rounded-lg border p-2.5 transition ${
                    isSelected
                      ? "border-cyan-400 bg-cyan-500/10"
                      : isAmber
                        ? "border-amber-500/30 bg-[#111827] hover:border-amber-400/60"
                        : "border-red-500/30 bg-[#111827] hover:border-red-400/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">
                        {tx.type}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        #{tx.tx_id}
                      </span>
                    </div>
                    <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${pill.cls}`}>
                      {pill.label}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-100">
                      ${tx.amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        isAmber ? "text-amber-400" : "text-red-400"
                      }`}
                    >
                      Risk {(tx.fraud_prob * 100).toFixed(1)}%
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center gap-1 font-mono text-[11px] text-slate-400 truncate">
                    <span className="truncate">{tx.nameOrig}</span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-slate-600" />
                    <span className="truncate">{tx.nameDest}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Half: Live Transaction Stream */}
      <div className="h-1/2 flex flex-col overflow-hidden">
        <div className="px-3.5 py-2.5 bg-[#111827] border-b border-[#1F2937] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-emerald-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Live Transaction Stream
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {displayedStream.length} recent
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#1F2937]/70">
          {displayedStream.map((tx) => {
            const isSelected = tx.tx_id === selectedTxId;
            const dotColor =
              tx.risk_tier === "HARD_HOLD"
                ? "bg-red-500"
                : tx.risk_tier === "VERIFICATION_HOLD"
                  ? "bg-amber-400"
                  : "bg-emerald-400";
            const isMerchant = tx.nameDest.startsWith("M");

            return (
              <button
                key={`${tx.tx_id}-${tx.step}`}
                type="button"
                onClick={() => onSelectTx(tx)}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition ${
                  isSelected ? "bg-cyan-500/10" : "hover:bg-[#111827]"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`h-2 w-2 rounded-full shrink-0 ${dotColor}`} />
                  <span className="font-mono text-[11px] text-slate-500 w-9 shrink-0">
                    s:{tx.step}
                  </span>
                  <span className="font-mono text-[11px] text-slate-300 truncate">
                    {tx.type}
                  </span>
                  {isMerchant && (
                    <span className="text-[10px] px-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                      M*
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs text-slate-200">
                    ${tx.amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 w-11 text-right">
                    {tx.latency_ms.toFixed(1)}ms
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
