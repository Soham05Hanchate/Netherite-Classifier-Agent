"use client";

import React from "react";

export function LedgerWatchLogo({ size = 38 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      {/* Crisp vector shield matching LedgerWatch brand emblem */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="LedgerWatch shield logo"
        className="shrink-0 drop-shadow-sm"
      >
        {/* Outer shield frame */}
        <path
          d="M32 5L55 13V30C55 44.5 45.2 54.6 32 59C18.8 54.6 9 44.5 9 30V13L32 5Z"
          fill="#0B1528"
        />
        {/* Left half ledger background */}
        <path
          d="M32 7.5L11.5 14.7V30C11.5 42.6 19.9 51.8 32 56.2V7.5Z"
          fill="#FFFFFF"
        />
        {/* Ledger bars on left */}
        <rect x="13" y="18" width="16" height="4.2" rx="1.4" fill="#0B1528" />
        <rect x="13" y="24.5" width="14" height="4.2" rx="1.4" fill="#0B66E4" />
        <rect x="13" y="31" width="13" height="4.2" rx="1.4" fill="#0B1528" />
        <rect x="13" y="37.5" width="16" height="4.2" rx="1.4" fill="#00A6E0" />
        <rect x="15" y="44" width="14" height="4.2" rx="1.4" fill="#0B1528" />

        {/* Right half teal inner shield border */}
        <path
          d="M32 9.5L51.5 16.3V30C51.5 41.8 43.4 50.2 32 54.4V9.5Z"
          stroke="#00D1B2"
          strokeWidth="2"
          fill="#0B1528"
        />

        {/* Network nodes on right half */}
        <line x1="34" y1="26" x2="43" y2="18" stroke="#00D1B2" strokeWidth="1.8" />
        <line x1="34" y1="38" x2="43" y2="45" stroke="#00D1B2" strokeWidth="1.8" />
        <circle cx="43.5" cy="17.5" r="2.5" fill="#00D1B2" />
        <circle cx="43.5" cy="45.5" r="2.5" fill="#00D1B2" />

        {/* Coral pulse line */}
        <path
          d="M36 32H41L43.2 27.5L46 36L48.2 32H52"
          stroke="#FF5238"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Center radar eye */}
        <circle cx="32" cy="32" r="9.5" fill="#0B1528" stroke="#00A6E0" strokeWidth="2.2" />
        <circle cx="32" cy="32" r="5.5" fill="#0B66E4" stroke="#00E5C3" strokeWidth="1.6" />
        <circle cx="32" cy="32" r="2.4" fill="#0B1528" />
        <circle cx="30.8" cy="30.6" r="1.1" fill="#FFFFFF" />
      </svg>

      <div className="leading-tight">
        <div className="text-[19px] font-bold tracking-tight">
          <span className="text-[#0B1528]">Ledger</span>
          <span className="text-[#0B66E4]">Watch</span>
        </div>
        <div className="text-[11px] font-medium text-slate-500">
          Real-time payment screening • LightGBM &amp; TreeSHAP
        </div>
      </div>
    </div>
  );
}
