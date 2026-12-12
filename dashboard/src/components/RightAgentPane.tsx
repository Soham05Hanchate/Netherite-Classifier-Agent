"use client";

import React, { useState } from "react";
import {
  Bot,
  CheckCircle2,
  Send,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Timer,
} from "lucide-react";
import type { ChatMessage, ForensicsPayload, HoldStatus } from "@/lib/types";

interface RightAgentPaneProps {
  forensics: ForensicsPayload | null;
  chatMessages: ChatMessage[];
  onAskAgent: (question: string) => Promise<void>;
  onHoldDecision: (decision: HoldStatus) => Promise<void>;
  onOpenMobilePreview: () => void;
}

const QUICK_CHIPS = [
  "Show destination history",
  "Why did >200k rule miss this?",
  "Draft SAR summary",
];

export function RightAgentPane({
  forensics,
  chatMessages,
  onAskAgent,
  onHoldDecision,
  onOpenMobilePreview,
}: RightAgentPaneProps) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const report = forensics?.report;
  const trace = report?.reasoning_trace ?? [
    "Balance Accounting Checked",
    "24h Account History Queried",
    "2-Hop Mule Subgraph Traced",
    "Hold Policy Evaluated",
  ];

  const handleSend = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || !forensics || busy) return;
    setBusy(true);
    setInput("");
    try {
      await onAskAgent(trimmed);
    } finally {
      setBusy(false);
    }
  };

  const verdictBadge = (() => {
    const v = report?.risk_verdict ?? "PENDING";
    if (v === "CONFIRMED_TAKEOVER_PATTERN" || v === "SUSPICIOUS_MULE_CHAIN") {
      return "bg-red-500/15 text-red-400 border-red-500/40";
    }
    if (v === "NEEDS_OTP") {
      return "bg-amber-500/15 text-amber-400 border-amber-500/40";
    }
    return "bg-emerald-500/15 text-emerald-400 border-emerald-500/40";
  })();

  return (
    <aside className="w-[30%] min-w-[320px] h-full bg-[#0B0F17] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#111827] border-b border-[#1F2937] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Investigation Agent & Hold Controls
          </h2>
        </div>
        {report && (
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
            {report.mode}
          </span>
        )}
      </div>

      {/* Scrollable Agent Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Reasoning Trace */}
        <div className="rounded-xl border border-[#1F2937] bg-[#111827] p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Agent Reasoning Trace
          </div>
          <div className="space-y-1.5">
            {trace.map((step, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-slate-200">
                <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                <span>{step}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Structured Forensic Dossier */}
        <div className="rounded-xl border border-[#1F2937] bg-[#111827] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Structured Forensic Dossier
            </span>
            {report && (
              <span className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded border ${verdictBadge}`}>
                {report.risk_verdict}
              </span>
            )}
          </div>

          {report ? (
            <>
              <p className="text-xs leading-relaxed text-slate-200">
                {report.balance_shift_explanation}
              </p>
              <p className="text-[11px] leading-relaxed text-slate-400 font-mono">
                {report.mule_chain_findings}
              </p>
              {report.policy_citations.length > 0 && (
                <div className="pt-1.5 border-t border-[#1F2937] flex flex-wrap gap-1.5">
                  {report.policy_citations.map((c, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="text-xs text-slate-500">
              Select a transaction to generate forensic dossier.
            </div>
          )}
        </div>

        {/* Interactive Analyst Chat */}
        <div className="rounded-xl border border-[#1F2937] bg-[#111827] p-3 flex flex-col gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Interactive Analyst Chat
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => handleSend(chip)}
                disabled={!forensics || busy}
                className="text-[11px] px-2 py-1 rounded-md border border-[#1F2937] bg-[#0B0F17] text-cyan-300 hover:border-cyan-500/50 transition disabled:opacity-40"
              >
                {chip}
              </button>
            ))}
          </div>

          {chatMessages.length > 0 && (
            <div className="max-h-44 overflow-y-auto space-y-2 rounded-lg bg-[#0B0F17] border border-[#1F2937] p-2.5">
              {chatMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`text-xs whitespace-pre-wrap leading-relaxed ${
                    m.role === "user"
                      ? "text-cyan-300 font-medium"
                      : "text-slate-200 font-mono text-[11px]"
                  }`}
                >
                  <span className="uppercase text-[10px] text-slate-500 mr-1.5">
                    {m.role === "user" ? "Analyst:" : "Agent:"}
                  </span>
                  {m.text}
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(input);
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about balances, mule chain, or SAR..."
              className="flex-1 rounded-lg border border-[#1F2937] bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              disabled={!forensics || busy || !input.trim()}
              className="rounded-lg bg-cyan-500 hover:bg-cyan-400 px-2.5 py-1.5 text-slate-950 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* Pinned Hold Action Bar */}
      <div className="shrink-0 border-t border-[#1F2937] bg-[#111827] p-3 space-y-2">
        <button
          type="button"
          onClick={onOpenMobilePreview}
          disabled={!forensics}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 py-2 text-xs font-semibold text-cyan-300 transition disabled:opacity-40"
        >
          <Smartphone className="h-4 w-4" />
          <span>Preview Customer Hold</span>
        </button>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!forensics}
            onClick={() => onHoldDecision("PENDING_OTP")}
            className="flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 py-2 px-1.5 text-[11px] font-semibold text-amber-300 transition disabled:opacity-40"
          >
            <Timer className="h-3.5 w-3.5 shrink-0" />
            <span>Trigger OTP</span>
          </button>
          <button
            type="button"
            disabled={!forensics}
            onClick={() => onHoldDecision("CONFIRMED_FRAUD_FREEZE")}
            className="flex items-center justify-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 py-2 px-1.5 text-[11px] font-semibold text-red-300 transition disabled:opacity-40"
          >
            <ShieldOff className="h-3.5 w-3.5 shrink-0" />
            <span>Freeze</span>
          </button>
          <button
            type="button"
            disabled={!forensics}
            onClick={() => onHoldDecision("OTP_VERIFIED_RELEASE")}
            className="flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 py-2 px-1.5 text-[11px] font-semibold text-emerald-300 transition disabled:opacity-40"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Verify & Release</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
