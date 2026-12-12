"use client";

import React from "react";
import {
  Activity,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Zap,
} from "lucide-react";

interface TopTelemetryBarProps {
  isPlaying: boolean;
  onTogglePlay: () => void;
  speed: 1 | 10 | 50;
  onSpeedChange: (speed: 1 | 10 | 50) => void;
  onReset: () => void;
  demoMode: boolean;
  onToggleDemoMode: () => void;
  apiOnline: boolean;
  txScored: number;
  txPerSec: number;
  fraudPreventedDollars: number;
  activeHoldsCount: number;
  filterHoldsOnly: boolean;
  onToggleFilterHolds: () => void;
  caughtBeyondLegacy: number;
  onOpenMobileSimulator: () => void;
}

export function TopTelemetryBar({
  isPlaying,
  onTogglePlay,
  speed,
  onSpeedChange,
  onReset,
  demoMode,
  onToggleDemoMode,
  apiOnline,
  txScored,
  txPerSec,
  fraudPreventedDollars,
  activeHoldsCount,
  filterHoldsOnly,
  onToggleFilterHolds,
  caughtBeyondLegacy,
  onOpenMobileSimulator,
}: TopTelemetryBarProps) {
  return (
    <header className="h-16 shrink-0 border-b border-[#1F2937] bg-[#111827] px-4 flex items-center justify-between gap-3">
      {/* Left: Brand + Live Badge */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-2">
            <span className="font-semibold tracking-tight text-slate-100 text-sm">
              SentinelPay
            </span>
            <span className="text-xs font-mono text-cyan-400">// Code601</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                isPlaying
                  ? "bg-emerald-400 animate-pulse"
                  : "bg-amber-400"
              }`}
            />
            <span className="font-mono uppercase tracking-wider">
              {isPlaying ? "LIVE STREAM" : "PAUSED"}
            </span>
            <span className="text-slate-600">•</span>
            <span className={apiOnline && !demoMode ? "text-emerald-400" : "text-amber-400"}>
              {demoMode ? "DEMO MODE" : apiOnline ? "API :8000" : "OFFLINE FALLBACK"}
            </span>
          </div>
        </div>
      </div>

      {/* Center: 4 KPI Pills */}
      <div className="hidden xl:flex items-center gap-2.5">
        <div className="rounded-lg border border-[#1F2937] bg-[#0B0F17] px-3 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            Transactions Scored
          </div>
          <div className="flex items-baseline gap-2 font-mono text-sm font-semibold text-slate-100">
            <span>{txScored.toLocaleString()}</span>
            <span className="text-[11px] text-cyan-400 flex items-center gap-0.5">
              <Activity className="h-3 w-3" />
              {txPerSec.toFixed(1)}/s
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-[#1F2937] bg-[#0B0F17] px-3 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            Fraud Prevented ($)
          </div>
          <div className="font-mono text-sm font-semibold text-emerald-400">
            ${fraudPreventedDollars.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleFilterHolds}
          className={`rounded-lg border px-3 py-1.5 text-left transition ${
            filterHoldsOnly
              ? "border-amber-500/60 bg-amber-500/10"
              : "border-[#1F2937] bg-[#0B0F17] hover:border-amber-500/40"
          }`}
          title="Click to filter stream to held items"
        >
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            Active Holds {filterHoldsOnly ? "(Filtered)" : ""}
          </div>
          <div className="font-mono text-sm font-semibold text-amber-400">
            {activeHoldsCount}
          </div>
        </button>

        <div className="rounded-lg border border-[#1F2937] bg-[#0B0F17] px-3 py-1.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            Caught Beyond &gt;200k Rule
          </div>
          <div className="font-mono text-sm font-semibold text-red-400 flex items-center gap-1">
            <Zap className="h-3.5 w-3.5" />
            {caughtBeyondLegacy}
          </div>
        </div>
      </div>

      {/* Right: Stream Controls & Mobile Simulator */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleDemoMode}
          className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
            demoMode
              ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
              : "border-[#1F2937] bg-[#0B0F17] text-slate-300 hover:border-slate-600"
          }`}
        >
          {demoMode ? "Demo: ON" : "Live API"}
        </button>

        <div className="flex items-center rounded-md border border-[#1F2937] bg-[#0B0F17] p-0.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-200 hover:bg-[#1F2937]"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5 text-amber-400" /> : <Play className="h-3.5 w-3.5 text-emerald-400" />}
            <span>{isPlaying ? "Pause" : "Play"}</span>
          </button>
          {([1, 10, 50] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onSpeedChange(s)}
              className={`rounded px-2 py-1 font-mono text-xs transition ${
                speed === s
                  ? "bg-cyan-500/20 text-cyan-300 font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {s}x
            </button>
          ))}
          <button
            type="button"
            onClick={onReset}
            title="Reset stream"
            className="rounded p-1 text-slate-400 hover:bg-[#1F2937] hover:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenMobileSimulator}
          className="flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition shadow-sm"
        >
          <Smartphone className="h-4 w-4" />
          <span>Mobile Simulator</span>
        </button>
      </div>
    </header>
  );
}
