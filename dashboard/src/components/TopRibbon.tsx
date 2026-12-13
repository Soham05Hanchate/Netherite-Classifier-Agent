"use client";

import React from "react";
import { Activity, ShieldCheck } from "lucide-react";
import { LedgerWatchLogo } from "./LedgerWatchLogo";

export type NavTab = "review" | "pipeline";

interface TopRibbonProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  activeHoldsCount: number;
}

export function TopRibbon({
  activeTab,
  onTabChange,
  activeHoldsCount,
}: TopRibbonProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: Brand Logo & Wordmark */}
        <button
          type="button"
          onClick={() => onTabChange("review")}
          className="text-left focus:outline-none"
        >
          <LedgerWatchLogo size={38} />
        </button>

        {/* Right: Review & Pipeline and execution history */}
        <nav className="flex items-center gap-2" aria-label="Primary">
          <button
            type="button"
            onClick={() => onTabChange("review")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
              activeTab === "review"
                ? "bg-[#EFF6FF] text-[#0B66E4] ring-1 ring-[#0B66E4]/20 shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-[#0B1528]"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Review</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange("pipeline")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
              activeTab === "pipeline"
                ? "bg-[#EFF6FF] text-[#0B66E4] ring-1 ring-[#0B66E4]/20 shadow-xs"
                : "text-slate-600 hover:bg-slate-100 hover:text-[#0B1528]"
            }`}
          >
            <Activity className="h-4 w-4" />
            <span>Pipeline and execution history</span>
            {activeHoldsCount > 0 && (
              <span className="ml-0.5 rounded-full bg-[#FF5238]/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#D9381E]">
                {activeHoldsCount}
              </span>
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}
