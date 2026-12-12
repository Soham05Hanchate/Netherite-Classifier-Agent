"use client";

import React, { useState } from "react";
import {
  AlertOctagon,
  ArrowUpRight,
  CheckCircle2,
  Lock,
  ShieldAlert,
  Smartphone,
  X,
} from "lucide-react";
import type { HoldStatus, StreamTxEvent } from "@/lib/types";

interface MobileSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTx: StreamTxEvent | null;
  onSimulateTakeover: () => Promise<void>;
  onResolveFromPhone: (txId: number, decision: HoldStatus) => Promise<void>;
}

export function MobileSimulatorModal({
  isOpen,
  onClose,
  activeTx,
  onSimulateTakeover,
  onResolveFromPhone,
}: MobileSimulatorModalProps) {
  const [otpCode, setOtpCode] = useState("482910");
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const isHeld =
    activeTx !== null &&
    activeTx.risk_tier !== "AUTO_APPROVE" &&
    activeTx.hold_status !== "OTP_VERIFIED_RELEASE" &&
    activeTx.hold_status !== "RELEASED";

  const isConfirmedFraud = activeTx?.hold_status === "CONFIRMED_FRAUD_FREEZE";

  const handleTakeover = async () => {
    setSubmitting(true);
    try {
      await onSimulateTakeover();
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhoneDecision = async (decision: HoldStatus) => {
    if (!activeTx) return;
    setSubmitting(true);
    try {
      await onResolveFromPhone(activeTx.tx_id, decision);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="relative flex flex-col items-center">
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-3 -right-3 z-10 rounded-full bg-slate-800 border border-slate-700 p-1.5 text-slate-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Sleek Smartphone Bezel */}
        <div className="w-[340px] rounded-[42px] border-[8px] border-slate-800 bg-[#F8FAFC] text-slate-900 shadow-2xl overflow-hidden">
          {/* Phone Notch / Status Bar */}
          <div className="bg-white px-6 pt-3 pb-2 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-700">
            <span>9:41</span>
            <div className="h-4 w-20 rounded-full bg-slate-900" />
            <span>5G • 94%</span>
          </div>

          {/* Consumer Mobile App Header */}
          <div className="bg-white px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-cyan-600 text-white flex items-center justify-center">
                <Smartphone className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">SentinelPay Wallet</div>
                <div className="text-[10px] font-mono text-slate-500">
                  {activeTx ? activeTx.nameOrig : "C1305486145"}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {isHeld ? "Security Lock" : "Protected"}
            </span>
          </div>

          {/* Phone Screen Body */}
          <div className="p-5 space-y-4 min-h-[430px] flex flex-col justify-between bg-[#F8FAFC]">
            {isHeld && activeTx ? (
              /* Live Hold Lockout Mode */
              <div className="space-y-4">
                <div
                  className={`rounded-2xl border p-4 ${
                    activeTx.risk_tier === "HARD_HOLD" || isConfirmedFraud
                      ? "bg-red-50 border-red-200"
                      : "bg-amber-50 border-amber-200"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <ShieldAlert
                      className={`h-5 w-5 ${
                        activeTx.risk_tier === "HARD_HOLD" ? "text-red-600" : "text-amber-600"
                      }`}
                    />
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-900">
                      Transfer Paused for Your Protection
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    We intercepted an unusual{" "}
                    <span className="font-mono font-semibold">{activeTx.type}</span> of{" "}
                    <span className="font-mono font-bold">
                      ${activeTx.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>{" "}
                    to <span className="font-mono">{activeTx.nameDest}</span> that drains your
                    wallet balance.
                  </p>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono bg-white/80 rounded-lg px-2.5 py-1.5 border border-slate-200">
                    <span className="text-slate-500">TX #{activeTx.tx_id}</span>
                    <span className="font-bold text-red-600">
                      Risk {(activeTx.fraud_prob * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>

                {isConfirmedFraud ? (
                  <div className="rounded-xl bg-red-600 text-white p-3.5 text-center space-y-1">
                    <Lock className="h-5 w-5 mx-auto" />
                    <div className="text-xs font-bold">Wallet Frozen & Fraud Confirmed</div>
                    <div className="text-[11px] opacity-90">
                      Funds protected. Our team has secured your account.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      6-Digit Verification OTP
                    </label>
                    <input
                      type="text"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      maxLength={6}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-center font-mono text-sm tracking-[0.35em] text-slate-900 focus:outline-none focus:border-cyan-600"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handlePhoneDecision("OTP_VERIFIED_RELEASE")}
                      className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-semibold text-white transition disabled:opacity-50"
                    >
                      Enter 6-Digit OTP / Approve
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handlePhoneDecision("CONFIRMED_FRAUD_FREEZE")}
                      className="w-full rounded-xl bg-red-600 hover:bg-red-500 py-2.5 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                    >
                      <AlertOctagon className="h-3.5 w-3.5" />
                      <span>Report Fraud (Lock Wallet)</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Simulator Mode */
              <div className="space-y-4">
                <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 p-4 text-white shadow-md">
                  <div className="text-[11px] text-slate-300">Available Wallet Balance</div>
                  <div className="mt-1 font-mono text-2xl font-bold">$181.00</div>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-300 font-mono">
                    <span>Acct: C1305486145</span>
                    <span className="text-emerald-400">Active</span>
                  </div>
                </div>

                {activeTx?.hold_status === "OTP_VERIFIED_RELEASE" && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex items-center gap-2 text-xs text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>TX #{activeTx.tx_id} verified via OTP and released.</span>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Live Attack Simulation
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Simulates an attacker taking over this wallet and draining 100% of funds via
                    an unauthorized transfer to a mule account.
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleTakeover}
                    className="w-full rounded-xl bg-red-600 hover:bg-red-500 py-2.5 px-3 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    <span>Simulate Account Takeover (TRANSFER $181.00)</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleTakeover}
              disabled={submitting}
              className="w-full rounded-xl border border-slate-300 bg-white hover:bg-slate-100 py-2 text-[11px] font-semibold text-slate-700 transition"
            >
              {isHeld ? "Trigger New Takeover Test ($181.00)" : "Close & Return to War Room"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
