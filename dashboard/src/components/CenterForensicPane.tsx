"use client";

import React, { useMemo, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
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
import { AlertTriangle, CheckCircle2, GitBranch, Scale } from "lucide-react";
import type { ForensicsPayload } from "@/lib/types";

interface CenterForensicPaneProps {
  forensics: ForensicsPayload | null;
  loading: boolean;
}

export function CenterForensicPane({ forensics, loading }: CenterForensicPaneProps) {
  const [hoveredNode, setHoveredNode] = useState<{ id: string; role: string } | null>(
    null
  );

  const { flowNodes, flowEdges } = useMemo(() => {
    if (!forensics) return { flowNodes: [] as Node[], flowEdges: [] as Edge[] };

    const rawNodes = forensics.subgraph.nodes || [];
    const rawEdges = forensics.subgraph.edges || [];

    const nodes: Node[] = rawNodes.map((n, idx) => {
      const isVictim = n.role === "target_origin";
      const isMerchant = n.role === "merchant" || n.id.startsWith("M");
      const isSuspect =
        n.role === "target_destination" ||
        n.role === "paired_transfer_origin" ||
        n.role === "paired_transfer_dest";

      let bg = "#1E293B";
      let border = "#475569";
      if (isVictim) {
        bg = "#0C2340";
        border = "#38BDF8";
      } else if (isMerchant) {
        bg = "#1E293B";
        border = "#64748B";
      } else if (isSuspect && forensics.explanation.calibrated_prob >= 0.25) {
        bg = forensics.explanation.calibrated_prob >= 0.75 ? "#3B0D14" : "#3A2509";
        border = forensics.explanation.calibrated_prob >= 0.75 ? "#EF4444" : "#F59E0B";
      }

      const col = idx % 3;
      const row = Math.floor(idx / 3);
      return {
        id: n.id,
        position: { x: 40 + col * 195, y: 25 + row * 95 },
        data: { label: `${n.id}\n(${n.role.replaceAll("_", " ")})`, role: n.role },
        style: {
          background: bg,
          color: "#F1F5F9",
          border: `1.5px solid ${border}`,
          borderRadius: 8,
          fontSize: 11,
          fontFamily: "var(--font-jetbrains-mono), monospace",
          padding: "6px 10px",
          width: 165,
          textAlign: "center",
          whiteSpace: "pre-line",
        },
      };
    });

    const edges: Edge[] = rawEdges.map((e, idx) => {
      const flagged =
        e.type === "PAIRED_TRANSFER" ||
        (e.is_target && forensics.explanation.calibrated_prob >= 0.25);
      return {
        id: `e-${e.tx_id}-${idx}`,
        source: e.source,
        target: e.target,
        label: `${e.type} $${Number(e.amount).toLocaleString("en-US", {
          maximumFractionDigits: 0,
        })}`,
        animated: flagged,
        style: {
          stroke: flagged ? "#06B6D4" : "#475569",
          strokeWidth: flagged ? 2.2 : 1.4,
          strokeDasharray: flagged ? "6 4" : undefined,
        },
        labelStyle: {
          fill: "#CBD5E1",
          fontSize: 10,
          fontFamily: "var(--font-jetbrains-mono), monospace",
        },
        labelBgStyle: { fill: "#0B0F17", fillOpacity: 0.85 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: flagged ? "#06B6D4" : "#64748B",
        },
      };
    });

    return { flowNodes: nodes, flowEdges: edges };
  }, [forensics]);

  if (!forensics) {
    return (
      <section className="w-[42%] h-full bg-[#0B0F17] flex items-center justify-center text-sm text-slate-500">
        {loading ? "Loading forensic dossier..." : "Select a transaction to inspect forensics."}
      </section>
    );
  }

  const audit = forensics.explanation.balance_audit;
  const orig = audit.origin;
  const dest = audit.destination;
  const prob = forensics.explanation.calibrated_prob;
  const shapData = forensics.explanation.top_shap_features.map((d) => ({
    feature: d.feature,
    shap: d.shap_value,
    value: d.value,
  }));

  const hasAnomalies = audit.anomalies.length > 0;

  return (
    <section className="w-[42%] h-full overflow-y-auto bg-[#0B0F17] p-3.5 space-y-3 border-r border-[#1F2937]">
      {/* Card 1: Balance Shift Forensics */}
      <div className="rounded-xl border border-[#1F2937] bg-[#111827] p-3.5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-cyan-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Balance Shift Forensics — TX #{forensics.tx_id}
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-400">
            step {forensics.transaction.step} • {audit.tx_type}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {/* Origin Ledger */}
          <div className="rounded-lg border border-[#1F2937] bg-[#0B0F17] p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] uppercase tracking-wider text-slate-400">
                Origin Account
              </span>
              {orig.is_full_drain && (
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/30">
                  100% Drained
                </span>
              )}
            </div>
            <div className="font-mono text-xs font-semibold text-cyan-300 mb-2 truncate">
              {orig.account}
            </div>
            <div className="space-y-1 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Old Bal:</span>
                <span className="text-slate-200">${orig.old_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>New Bal:</span>
                <span className={orig.actual_new_balance === 0 ? "text-red-400 font-semibold" : "text-slate-200"}>
                  ${orig.actual_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between text-slate-400 pt-1 border-t border-[#1F2937]">
                <span>Expected:</span>
                <span className="text-slate-300">${orig.expected_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>

          {/* Destination Ledger */}
          <div className="rounded-lg border border-[#1F2937] bg-[#0B0F17] p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] uppercase tracking-wider text-slate-400">
                Destination Account
              </span>
              <span
                className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                  audit.is_merchant_dest
                    ? "bg-slate-800 text-slate-300 border-slate-700"
                    : "bg-cyan-500/10 text-cyan-300 border-cyan-500/30"
                }`}
              >
                {audit.is_merchant_dest ? "Merchant M*" : "Customer C*"}
              </span>
            </div>
            <div className="font-mono text-xs font-semibold text-slate-200 mb-2 truncate">
              {dest.account}
            </div>
            <div className="space-y-1 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Old Bal:</span>
                <span className="text-slate-200">${dest.old_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>New Bal:</span>
                <span className="text-slate-200">${dest.actual_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-slate-400 pt-1 border-t border-[#1F2937]">
                <span>Expected:</span>
                <span className={Math.abs(dest.error_balance_dest ?? 0) > 1 && !audit.is_merchant_dest ? "text-red-400 font-semibold" : "text-slate-300"}>
                  ${dest.expected_new_balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Discrepancy Callout Banner */}
        {hasAnomalies ? (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
              prob >= 0.75
                ? "border-red-500/40 bg-red-500/10 text-red-200"
                : "border-amber-500/40 bg-amber-500/10 text-amber-200"
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
            <div className="space-y-0.5 font-mono text-[11px]">
              {audit.anomalies.map((msg, i) => (
                <div key={i}>{msg}</div>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {audit.is_merchant_dest
                ? "Balanced Origin Debit • Merchant M* destination exempt from balance tracking."
                : "Ledger Integrity Verified • Origin and Destination balances match expected math."}
            </span>
          </div>
        )}
      </div>

      {/* Card 2: 2-Hop Mule Network Graph */}
      <div className="rounded-xl border border-[#1F2937] bg-[#111827] p-3.5">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-cyan-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              2-Hop Mule Network Graph
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {forensics.subgraph.nodes.length} nodes • {forensics.subgraph.edges.length} edges
          </span>
        </div>

        <div className="relative h-56 w-full rounded-lg border border-[#1F2937] bg-[#0B0F17] overflow-hidden">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            fitView
            nodesDraggable
            onNodeMouseEnter={(_, node) =>
              setHoveredNode({ id: node.id, role: String(node.data?.role ?? "account") })
            }
            onNodeMouseLeave={() => setHoveredNode(null)}
          >
            <Background color="#1F2937" gap={18} />
            <Controls showInteractive={false} />
          </ReactFlow>
          {hoveredNode && (
            <div className="pointer-events-none absolute top-2 right-2 rounded-md border border-cyan-500/40 bg-[#111827]/95 px-2.5 py-1.5 text-[11px] font-mono text-slate-200 shadow-lg">
              <div className="text-cyan-300 font-semibold">{hoveredNode.id}</div>
              <div className="text-slate-400">Role: {hoveredNode.role}</div>
            </div>
          )}
        </div>
      </div>

      {/* Card 3: Top ML Risk Drivers (TreeSHAP) */}
      <div className="rounded-xl border border-[#1F2937] bg-[#111827] p-3.5">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Top ML Risk Drivers (TreeSHAP)
          </h2>
          <span className="font-mono text-xs text-cyan-400">
            Calibrated P(fraud): {(prob * 100).toFixed(1)}%
          </span>
        </div>

        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={shapData}
              layout="vertical"
              margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
            >
              <XAxis
                type="number"
                stroke="#64748B"
                tick={{ fill: "#94A3B8", fontSize: 10 }}
              />
              <YAxis
                type="category"
                dataKey="feature"
                width={135}
                stroke="#64748B"
                tick={{ fill: "#E2E8F0", fontSize: 11 }}
              />
              <ReferenceLine x={0} stroke="#334155" />
              <Tooltip
                cursor={{ fill: "#1F2937", opacity: 0.35 }}
                contentStyle={{
                  backgroundColor: "#0B0F17",
                  borderColor: "#1F2937",
                  fontSize: "11px",
                  fontFamily: "var(--font-jetbrains-mono)",
                }}
              />
              <Bar dataKey="shap" radius={[4, 4, 4, 4]}>
                {shapData.map((entry, idx) => (
                  <Cell
                    key={`cell-${idx}`}
                    fill={entry.shap >= 0 ? "#EF4444" : "#10B981"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
