"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MessageSquareText,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Timer,
} from "lucide-react";
import type { ForensicsPayload, HoldStatus, StreamTxEvent } from "@/lib/types";

export interface TxFormValues {
  step: number;
  type: "PAYMENT" | "TRANSFER" | "CASH_OUT" | "CASH_IN" | "DEBIT";
  amount: number;
  nameOrig: string;
  oldbalanceOrg: number;
  newbalanceOrig: number;
  nameDest: string;
  oldbalanceDest: number;
  newbalanceDest: number;
}

const EXAMPLES: Array<{ label: string; values: TxFormValues }> = [
  {
    label: "Normal payment",
    values: {
      step: 743,
      type: "PAYMENT",
      amount: 1864.28,
      nameOrig: "C1666544295",
      oldbalanceOrg: 21249.0,
      newbalanceOrig: 19384.72,
      nameDest: "M2044282225",
      oldbalanceDest: 0.0,
      newbalanceDest: 0.0,
    },
  },
  {
    label: "Full-drain transfer",
    values: {
      step: 743,
      type: "TRANSFER",
      amount: 181.0,
      nameOrig: "C1305486145",
      oldbalanceOrg: 181.0,
      newbalanceOrig: 0.0,
      nameDest: "C553264065",
      oldbalanceDest: 0.0,
      newbalanceDest: 0.0,
    },
  },
  {
    label: "Paired cash-out",
    values: {
      step: 743,
      type: "CASH_OUT",
      amount: 339682.13,
      nameOrig: "C786484425",
      oldbalanceOrg: 339682.13,
      newbalanceOrig: 0.0,
      nameDest: "C776919290",
      oldbalanceDest: 0.0,
      newbalanceDest: 339682.13,
    },
  },
];

interface ReviewTransactionViewProps {
  assessedTx: StreamTxEvent | null;
  forensics: ForensicsPayload | null;
  submitting: boolean;
  onAssess: (values: TxFormValues) => Promise<void>;
  onHoldDecision: (txId: number, decision: HoldStatus) => Promise<void>;
  onOpenChat: () => void;
  onOpenPipeline: () => void;
}

export function ReviewTransactionView({
  assessedTx,
  forensics,
  submitting,
  onAssess,
  onHoldDecision,
  onOpenChat,
  onOpenPipeline,
}: ReviewTransactionViewProps) {
  const [form, setForm] = useState<TxFormValues>(EXAMPLES[1].values);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAssess(form);
  };

  const prob = assessedTx?.fraud_prob ?? forensics?.explanation.calibrated_prob ?? 0;
  const riskPct = (prob * 100).toFixed(1);
  const audit = forensics?.explanation.balance_audit;
  const orig = audit?.origin;
  const dest = audit?.destination;
  const topDrivers = forensics?.explanation.top_shap_features.slice(0, 3) ?? [];

  const statusMeta = (() => {
    if (!assessedTx) return null;
    if (
      assessedTx.hold_status === "OTP_VERIFIED_RELEASE" ||
      assessedTx.hold_status === "RELEASED" ||
      assessedTx.risk_tier === "AUTO_APPROVE"
    ) {
      return {
        label:
          assessedTx.risk_tier === "AUTO_APPROVE"
            ? "AUTO-APPROVED"
            : "VERIFIED & RELEASED",
        bg: "bg-emerald-50 border-emerald-200 text-emerald-800",
        bar: "bg-emerald-500",
        icon: CheckCircle2,
      };
    }
    if (
      assessedTx.hold_status === "CONFIRMED_FRAUD_FREEZE" ||
      assessedTx.risk_tier === "HARD_HOLD"
    ) {
      return {
        label:
          assessedTx.hold_status === "CONFIRMED_FRAUD_FREEZE"
            ? "FROZEN (CONFIRMED FRAUD)"
            : "HARD HOLD • ACCOUNT AT RISK",
        bg: "bg-red-50 border-red-200 text-red-800",
        bar: "bg-[#FF5238]",
        icon: ShieldAlert,
      };
    }
    return {
      label: "OTP VERIFICATION HOLD",
      bg: "bg-amber-50 border-amber-200 text-amber-800",
      bar: "bg-amber-500",
      icon: Timer,
    };
  })();

  const ledgMismatch =
    audit && !audit.is_merchant_dest
      ? Math.abs(dest?.error_balance_dest ?? 0) + Math.abs(orig?.error_balance_orig ?? 0)
      : Math.abs(orig?.error_balance_orig ?? 0);

  return (
    <div className="relative pb-16">
      {/* Clean LedgerWatch Gradient Backdrop (No unwanted banner text) */}
      <div className="h-28 w-full bg-gradient-to-r from-[#0B1528] via-[#0B66E4] to-[#00A6E0]" />

      <div className="mx-auto -mt-16 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left Card: Review a transaction */}
          <div className="lg:col-span-5 rounded-2xl bg-white p-6 shadow-lg shadow-slate-900/5 ring-1 ring-slate-200/80">
            <h1 className="text-lg font-bold tracking-tight text-[#0B1528]">
              Review a transaction
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Enter the payment details, or start from an example.
            </p>

            {/* Preset Example Chips */}
            <div className="mt-4">
              <div className="text-xs font-medium text-slate-600 mb-2">
                Try an example
              </div>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => setForm(ex.values)}
                    className="rounded-full bg-[#EFF6FF] hover:bg-[#DBEAFE] px-3 py-1.5 text-xs font-semibold text-[#0B66E4] ring-1 ring-[#0B66E4]/15 transition"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Examples only fill the fields below; nothing is sent or saved.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Transaction type
                </label>
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      type: e.target.value as TxFormValues["type"],
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B1528] focus:border-[#0B66E4] focus:outline-none focus:ring-2 focus:ring-[#0B66E4]/15"
                >
                  <option value="TRANSFER">TRANSFER</option>
                  <option value="CASH_OUT">CASH_OUT</option>
                  <option value="PAYMENT">PAYMENT</option>
                  <option value="CASH_IN">CASH_IN</option>
                  <option value="DEBIT">DEBIT</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Transaction amount{" "}
                  <span className="font-normal text-slate-400">(currency units)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.amount}
                  onChange={(e) =>
                    setForm({ ...form, amount: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-mono text-sm text-[#0B1528] focus:border-[#0B66E4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B66E4]/15"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Sender old balance
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.oldbalanceOrg}
                    onChange={(e) =>
                      setForm({ ...form, oldbalanceOrg: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 font-mono text-sm text-[#0B1528] focus:border-[#0B66E4] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Sender new balance
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.newbalanceOrig}
                    onChange={(e) =>
                      setForm({ ...form, newbalanceOrig: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 font-mono text-sm text-[#0B1528] focus:border-[#0B66E4] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Recipient old balance
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.oldbalanceDest}
                    onChange={(e) =>
                      setForm({ ...form, oldbalanceDest: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 font-mono text-sm text-[#0B1528] focus:border-[#0B66E4] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Recipient new balance
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.newbalanceDest}
                    onChange={(e) =>
                      setForm({ ...form, newbalanceDest: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 font-mono text-sm text-[#0B1528] focus:border-[#0B66E4] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Collapsible Account IDs & Step */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((s) => !s)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0B66E4]"
                >
                  {showAdvanced ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  <span>Account IDs &amp; time step</span>
                </button>

                {showAdvanced && (
                  <div className="mt-2.5 grid grid-cols-3 gap-2.5 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Sender ID
                      </label>
                      <input
                        type="text"
                        value={form.nameOrig}
                        onChange={(e) =>
                          setForm({ ...form, nameOrig: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0B1528]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Recipient ID
                      </label>
                      <input
                        type="text"
                        value={form.nameDest}
                        onChange={(e) =>
                          setForm({ ...form, nameDest: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0B1528]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Step (hr)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={form.step}
                        onChange={(e) =>
                          setForm({ ...form, step: Number(e.target.value) })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0B1528]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#0B66E4] hover:bg-[#0953BD] px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition disabled:opacity-50"
              >
                {submitting ? "Scoring transaction..." : "Assess transaction"}
              </button>
            </form>
          </div>

          {/* Right Card: Model assessment (Clean Executive Gist / Summary) */}
          <div className="lg:col-span-7 rounded-2xl bg-white p-6 shadow-lg shadow-slate-900/5 ring-1 ring-slate-200/80">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold tracking-tight text-[#0B1528]">
                Model assessment
              </h2>
              {assessedTx && (
                <span className="font-mono text-xs text-slate-400">
                  TX #{assessedTx.tx_id} • {assessedTx.latency_ms.toFixed(1)} ms
                </span>
              )}
            </div>

            {!assessedTx || !forensics || !statusMeta ? (
              <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-14 px-6 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-[#0B66E4] mb-3">
                  <Sparkles className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-slate-600">
                  Submit a transaction to view its assessment.
                </p>
                <p className="mt-1 text-xs text-slate-400 max-w-sm">
                  You&apos;ll see a concise risk verdict, balance-shift summary, and hold controls.
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                {/* 1. Verdict & Risk Score Banner */}
                <div className={`rounded-xl border p-4 ${statusMeta.bg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <statusMeta.icon className="h-5 w-5 shrink-0" />
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider">
                          {statusMeta.label}
                        </div>
                        <div className="text-xs opacity-80 font-mono">
                          {assessedTx.type} • $
                          {assessedTx.amount.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] font-medium uppercase opacity-75">
                        Fraud Probability
                      </div>
                      <div className="font-mono text-2xl font-bold leading-none">
                        {riskPct}%
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/70">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${statusMeta.bar}`}
                      style={{ width: `${Math.max(4, Math.min(100, prob * 100))}%` }}
                    />
                  </div>
                </div>

                {/* 2. Gist Metrics (3 compact summary cards) */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Origin Shift
                    </div>
                    <div className="mt-1 font-mono text-sm font-bold text-[#0B1528]">
                      ${orig?.old_balance.toLocaleString("en-US", { maximumFractionDigits: 0 })} → $
                      {orig?.actual_new_balance.toLocaleString("en-US", {
                        maximumFractionDigits: 0,
                      })}
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-slate-500">
                      {orig?.is_full_drain ? (
                        <span className="text-[#D9381E] font-semibold">100% drained</span>
                      ) : (
                        `${orig?.drain_pct?.toFixed(0) ?? 0}% of balance`
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Recipient
                    </div>
                    <div className="mt-1 font-mono text-sm font-bold text-[#0B1528]">
                      ${dest?.old_balance.toLocaleString("en-US", { maximumFractionDigits: 0 })} → $
                      {dest?.actual_new_balance.toLocaleString("en-US", {
                        maximumFractionDigits: 0,
                      })}
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-slate-500 truncate">
                      {audit?.is_merchant_dest ? "Merchant (M*)" : `Customer (${dest?.account})`}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Ledger Check
                    </div>
                    <div
                      className={`mt-1 font-mono text-sm font-bold ${
                        ledgMismatch > 1 ? "text-[#D9381E]" : "text-emerald-700"
                      }`}
                    >
                      {ledgMismatch > 1
                        ? `Δ $${ledgMismatch.toLocaleString("en-US", {
                            maximumFractionDigits: 0,
                          })}`
                        : "Balanced"}
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-slate-500">
                      {audit?.is_merchant_dest
                        ? "M* exempt rule"
                        : ledgMismatch > 1
                          ? "Anomalous shift"
                          : "Math verified"}
                    </div>
                  </div>
                </div>

                {/* 3. Concise Summary Gist */}
                <div className="rounded-xl border border-slate-200/90 bg-white p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                    Summary Gist
                  </div>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {forensics.report?.balance_shift_explanation}
                  </p>
                  {topDrivers.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-400 mr-1">
                        Key signals:
                      </span>
                      {topDrivers.map((d) => (
                        <span
                          key={d.feature}
                          className={`font-mono text-[11px] px-2 py-0.5 rounded-md border ${
                            d.shap_value >= 0
                              ? "bg-red-50 border-red-200 text-red-700"
                              : "bg-emerald-50 border-emerald-200 text-emerald-700"
                          }`}
                        >
                          {d.feature} ({d.shap_value >= 0 ? "+" : ""}
                          {d.shap_value.toFixed(2)})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Hold Controls + Follow-Up Triggers */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onHoldDecision(assessedTx.tx_id, "PENDING_OTP")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-800 transition"
                    >
                      <Timer className="h-3.5 w-3.5" />
                      <span>OTP Hold</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onHoldDecision(assessedTx.tx_id, "CONFIRMED_FRAUD_FREEZE")
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 px-3 py-2 text-xs font-semibold text-red-700 transition"
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      <span>Freeze</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onHoldDecision(assessedTx.tx_id, "OTP_VERIFIED_RELEASE")
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-700 transition"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Release</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onOpenChat}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1528] hover:bg-[#172642] px-3.5 py-2 text-xs font-semibold text-white transition"
                    >
                      <MessageSquareText className="h-3.5 w-3.5 text-[#00D1B2]" />
                      <span>Ask AI follow-up</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenPipeline}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B66E4] hover:underline px-2 py-2"
                    >
                      <span>Pipeline &amp; Graph</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
