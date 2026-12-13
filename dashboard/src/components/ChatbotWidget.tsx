"use client";

import React, { useState } from "react";
import {
  Bot,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Send,
  X,
} from "lucide-react";
import type { ChatMessage, ForensicsPayload } from "@/lib/types";

interface ChatbotWidgetProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  forensics: ForensicsPayload | null;
  messages: ChatMessage[];
  onAsk: (question: string) => Promise<void>;
}

const FOLLOWUP_CHIPS = [
  "Why was this flagged?",
  "Show destination history",
  "Why did >200k rule miss this?",
  "Draft SAR summary",
];

export function ChatbotWidget({
  isOpen,
  onToggleOpen,
  forensics,
  messages,
  onAsk,
}: ChatbotWidgetProps) {
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !forensics || busy) return;
    setBusy(true);
    setInput("");
    try {
      await onAsk(trimmed);
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 rounded-full bg-[#0B1528] hover:bg-[#172642] px-4 py-3 text-sm font-semibold text-white shadow-xl shadow-slate-900/20 ring-1 ring-white/15 transition-transform hover:scale-[1.02]"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#00D1B2] opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#00D1B2]" />
        </span>
        <MessageSquareText className="h-4 w-4 text-[#00D1B2]" />
        <span>LedgerWatch Assistant</span>
      </button>
    );
  }

  return (
    <div
      className={`fixed bottom-5 right-5 z-40 flex flex-col overflow-hidden rounded-2xl bg-white shadow-2xl shadow-slate-900/20 ring-1 ring-slate-200 transition-all duration-200 ${
        expanded
          ? "h-[600px] w-[520px] max-w-[92vw]"
          : "h-[440px] w-[370px] max-w-[92vw]"
      }`}
    >
      {/* Widget Header */}
      <div className="flex items-center justify-between bg-gradient-to-r from-[#0B1528] to-[#0B66E4] px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[#00D1B2]" />
          <div>
            <div className="text-xs font-bold">LedgerWatch AI Assistant</div>
            <div className="font-mono text-[10px] text-blue-100">
              {forensics
                ? `Context: TX #${forensics.tx_id} (${forensics.transaction.type})`
                : "Submit or select a transaction to ask follow-ups"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? "Compact view" : "Expand chat"}
            className="rounded-lg p-1.5 text-blue-100 hover:bg-white/15"
          >
            {expanded ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            title="Minimize assistant"
            className="rounded-lg p-1.5 text-blue-100 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Follow-up Chips */}
      <div className="border-b border-slate-100 bg-slate-50/70 px-3 py-2 flex flex-wrap gap-1.5">
        {FOLLOWUP_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={!forensics || busy}
            onClick={() => handleSend(chip)}
            className="rounded-full bg-white hover:bg-[#EFF6FF] border border-slate-200 hover:border-[#0B66E4]/40 px-2.5 py-1 text-[11px] font-medium text-[#0B66E4] transition disabled:opacity-40"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Conversation History */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F8FAFC]">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 leading-relaxed">
            Ask any follow-up question about the transaction under review—balance shifts,
            destination history, legacy rule misses, or SAR drafting.
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-xl px-3 py-2 text-xs whitespace-pre-wrap leading-relaxed ${
                m.role === "user"
                  ? "ml-8 bg-[#0B66E4] text-white"
                  : "mr-6 bg-white border border-slate-200 text-[#0B1528] font-mono text-[11px]"
              }`}
            >
              {m.text}
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(input);
        }}
        className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!forensics}
          placeholder={
            forensics
              ? "Ask a follow-up about this review..."
              : "Assess a transaction first..."
          }
          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-[#0B1528] placeholder:text-slate-400 focus:border-[#0B66E4] focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!forensics || busy || !input.trim()}
          className="rounded-xl bg-[#0B66E4] hover:bg-[#0953BD] p-2 text-white transition disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
