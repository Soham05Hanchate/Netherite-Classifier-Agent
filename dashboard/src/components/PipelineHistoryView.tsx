"use client";

import React from "react";
import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Scale,
  ShieldAlert,
  Zap,
} from "lucide-react";
import type { ForensicsPayload, HoldStatus, StreamTxEvent } from "@/lib/types";

interface PipelineHistoryViewProps {
  isPlaying: boolean;
  onTogglePlay: () => void;
  speed: 1 | 10 | 50;
  onSpeedChange: (speed: 1 | 10 | 50) => void;
  onReset: () => void;
  txScored: number;
  fraudPrevented: number;
  caughtBeyondLegacy: number;
  holds: StreamTxEvent[];
  streamRows: StreamTxEvent[];
  selectedTx: StreamTxEvent | null;
  forensics: ForensicsPayload | null;
  onSelectTx: (tx: StreamTxEvent) => void;
  onHoldDecision: (txId: number, decision: HoldStatus) => Promise<void>;
}

export function PipelineHistoryView({
  isPlaying,
  onTogglePlay,
  speed,
  onSpeedChange,
  onReset,
  txScored,
  fraudPrevented,
  caughtBeyondLegacy,
  holds,
  streamRows,
  selectedTx,
  forensics,
  onSelectTx,
  onHoldDecision,
}: PipelineHistoryViewProps) {
  const shapData = (forensics?.explanation.top_shap_features ?? []).map((d) => ({
    feature: d.feature,
    shap: d.shap_value,
  }));

  const activeHoldCount = holds.filter(
    (h) => h.hold_status === "PENDING_OTP" || h.hold_status === "FROZEN"
  ).length;

  const audit = forensics?.explanation.balance_audit;
  const orig = audit?.origin;
  const dest = audit?.destination;

  return (
    <div className="pb-16">
      {/* Sleek LedgerWatch Top Strip */}
      <div className="bg-gradient-to-r from-[#0B1528] via-[#0B66E4] to-[#00A6E0] py-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="text-white">
            <h1 className="text-lg font-bold tracking-tight">
              Pipeline &amp; Execution History
            </h1>
            <p className="text-xs text-blue-100">
              Live PaySim stream replay, active verification holds, balance shift audit, and SHAP attributions
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl bg-white/10 p-1 backdrop-blur-sm ring-1 ring-white/20">
              <button
                type="button"
                onClick={onTogglePlay}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <Play className="h-3.5 w-3.5 text-emerald-300" />
                )}
                <span>{isPlaying ? "Pause Stream" : "Start Stream"}</span>
              </button>
              {([1, 10, 50] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSpeedChange(s)}
                  className={`rounded-lg px-2.5 py-1.5 font-mono text-xs transition ${
                    speed === s
                      ? "bg-white text-[#0B1528] font-bold"
                      : "text-blue-100 hover:bg-white/10"
                  }`}
                >
                  {s}x
                </button>
              ))}
              <button
                type="button"
                onClick={onReset}
                title="Reset stream"
                className="rounded-lg p-1.5 text-blue-100 hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mt-6 space-y-6">
        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Transactions Scored</span>
              <Activity className="h-4 w-4 text-[#0B66E4]" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#0B1528]">
              {txScored.toLocaleString()}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Fraud Prevented</span>
              <ShieldAlert className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-emerald-700">
              ${fraudPrevented.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Active Holds</span>
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-amber-600">
              {activeHoldCount}
            </div>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Caught Beyond &gt;200k</span>
              <Zap className="h-4 w-4 text-[#FF5238]" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#D9381E]">
              {caughtBeyondLegacy}
            </div>
          </div>
        </div>

        {/* Hold Queue + Execution Log Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Active Hold Queue */}
          <div className="lg:col-span-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 flex flex-col max-h-[420px]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#0B1528]">
                Active Hold Queue
              </h2>
              <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-red-50 text-[#D9381E] border border-red-200">
                {holds.length} flagged
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {holds.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  No held transactions yet. Assess a transaction in Review or click Start Stream.
                </div>
              ) : (
                holds.map((tx) => {
                  const isSelected = selectedTx?.tx_id === tx.tx_id;
                  const isReleased =
                    tx.hold_status === "OTP_VERIFIED_RELEASE" ||
                    tx.hold_status === "RELEASED";
                  return (
                    <div
                      key={tx.tx_id}
                      onClick={() => onSelectTx(tx)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        isSelected
                          ? "border-[#0B66E4] bg-blue-50/40 ring-1 ring-[#0B66E4]/20"
                          : "border-slate-200 hover:border-slate-300 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-[#0B1528]">
                            {tx.type}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            #{tx.tx_id}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            isReleased
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                              : tx.risk_tier === "VERIFICATION_HOLD"
                                ? "bg-amber-50 border-amber-200 text-amber-800"
                                : "bg-red-50 border-red-200 text-[#D9381E]"
                          }`}
                        >
                          {tx.hold_status}
                        </span>
                      </div>

                      <div className="mt-2 flex items-baseline justify-between">
                        <span className="font-mono text-sm font-bold text-[#0B1528]">
                          ${tx.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#D9381E]">
                          Risk {(tx.fraud_prob * 100).toFixed(1)}%
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 font-mono text-[11px] text-slate-500 truncate">
                          <span>{tx.nameOrig}</span>
                          <ArrowRight className="h-3 w-3 shrink-0" />
                          <span>{tx.nameDest}</span>
                        </div>
                        {!isReleased && (
                          <div className="flex gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onHoldDecision(tx.tx_id, "CONFIRMED_FRAUD_FREEZE");
                              }}
                              className="rounded-md bg-red-50 hover:bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700"
                            >
                              Freeze
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onHoldDecision(tx.tx_id, "OTP_VERIFIED_RELEASE");
                              }}
                              className="rounded-md bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"
                            >
                              Release
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Execution Stream History Table */}
          <div className="lg:col-span-7 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 flex flex-col max-h-[420px]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#0B1528]">
                Execution History
              </h2>
              <span className="font-mono text-xs text-slate-400">
                Latest {streamRows.length} scored events
              </span>
            </div>

            <div className="flex-1 overflow-y-auto">
              {streamRows.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Stream paused. Click Start Stream above or assess a payment in the Review tab.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 px-2.5 rounded-l-lg">Step</th>
                      <th className="py-2 px-2.5">Type</th>
                      <th className="py-2 px-2.5">Route</th>
                      <th className="py-2 px-2.5 text-right">Amount</th>
                      <th className="py-2 px-2.5 text-right">Tier</th>
                      <th className="py-2 px-2.5 text-right rounded-r-lg">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {streamRows.map((tx, idx) => (
                      <tr
                        key={`${tx.tx_id}-${idx}`}
                        onClick={() => onSelectTx(tx)}
                        className={`cursor-pointer transition ${
                          selectedTx?.tx_id === tx.tx_id
                            ? "bg-blue-50/50"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="py-2 px-2.5 text-slate-500">{tx.step}</td>
                        <td className="py-2 px-2.5 font-semibold text-[#0B1528]">
                          {tx.type}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600 truncate max-w-[180px]">
                          {tx.nameOrig} → {tx.nameDest}
                        </td>
                        <td className="py-2 px-2.5 text-right text-[#0B1528]">
                          ${tx.amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              tx.risk_tier === "HARD_HOLD"
                                ? "bg-red-50 text-[#D9381E]"
                                : tx.risk_tier === "VERIFICATION_HOLD"
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {tx.risk_tier}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-right text-slate-400">
                          {tx.latency_ms.toFixed(1)}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Deep Forensics: Balance Shift Audit + TreeSHAP Chart */}
        {forensics && audit && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-[#0B66E4]" />
                  <h2 className="text-sm font-bold text-[#0B1528]">
                    Balance Shift Audit — TX #{forensics.tx_id}
                  </h2>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  step {forensics.transaction.step} • {audit.tx_type}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs">
                  <div className="text-[11px] font-sans font-semibold text-slate-500 mb-1">
                    Origin ({orig?.account})
                  </div>
                  <div className="font-bold text-[#0B1528]">
                    ${orig?.old_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })} → $
                    {orig?.actual_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    Expected: ${orig?.expected_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs">
                  <div className="text-[11px] font-sans font-semibold text-slate-500 mb-1">
                    Destination ({dest?.account})
                  </div>
                  <div className="font-bold text-[#0B1528]">
                    ${dest?.old_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })} → $
                    {dest?.actual_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {audit.is_merchant_dest
                      ? "Merchant M* (untracked)"
                      : `Expected: $${dest?.expected_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}
                  </div>
                </div>
              </div>

              {audit.anomalies.length > 0 ? (
                <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#D9381E]" />
                  <div className="space-y-0.5 font-mono text-[11px]">
                    {audit.anomalies.map((msg, i) => (
                      <div key={i}>{msg}</div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Balance math verified with no ledger discrepancies.</span>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[#0B1528]">
                  Top ML Risk Drivers (TreeSHAP)
                </h2>
                <span className="font-mono text-xs font-semibold text-[#0B66E4]">
                  {(forensics.explanation.calibrated_prob * 100).toFixed(1)}% Risk
                </span>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={shapData}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 6, bottom: 6 }}
                  >
                    <XAxis
                      type="number"
                      stroke="#94A3B8"
                      tick={{ fill: "#64748B", fontSize: 10 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="feature"
                      width={130}
                      stroke="#94A3B8"
                      tick={{ fill: "#0B1528", fontSize: 11 }}
                    />
                    <ReferenceLine x={0} stroke="#CBD5E1" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#FFFFFF",
                        borderColor: "#E2E8F0",
                        borderRadius: "10px",
                        fontSize: "11px",
                        fontFamily: "var(--font-jetbrains-mono)",
                      }}
                    />
                    <Bar dataKey="shap" radius={[4, 4, 4, 4]}>
                      {shapData.map((entry, idx) => (
                        <Cell
                          key={`cell-${idx}`}
                          fill={entry.shap >= 0 ? "#FF5238" : "#10B981"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
