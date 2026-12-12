# SentinelPay // Code601 — Real-Time Mobile Money Fraud Investigation Agent

**Team Netherite (`TEAM04`) — ML Application Development Hackathon**

Two-tier real-time fraud defense system combining a **<10 ms LightGBM Tier-1 classifier** with a **Tier-2 Forensic Investigation Agent** (TreeSHAP + DuckDB account timelines + NetworkX 2-hop mule subgraphs + SOP Policy RAG + n8n orchestration + Next.js War Room).

---

## Architecture

```text
  [Live Stream Replay (Test Steps 621–743) / Mobile Wallet Simulator]
                     │  (POST /score | GET /stream/next | GET /stream/events)
                     ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │ TIER 1: FastAPI Real-Time Scoring Engine (:8000)                 │
  │  1. CausalStreamState (trailing 24h velocity & TRANSFER pairing) │
  │  2. 213-Tree Calibrated LightGBM Classifier (~5.7 ms)            │
  └──────────┬─────────────────────────────────────┬─────────────────┘
             │ P(fraud) < 0.25                     │ P(fraud) >= 0.25
             ▼                                     ▼
     [AUTO_APPROVE]                    [VERIFICATION_HOLD / HARD_HOLD]
     (Zero friction, e.g. M*)                      │
                                                   │ SQLite Hold Ledger + n8n Webhook
                                                   ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │ TIER 2: Investigation Agent (Python / Optional n8n :5678)        │
  │  • TreeSHAP Top-5 Drivers + Balance Accounting Audit             │
  │  • DuckDB Trailing 24-Step History (nameOrig / nameDest)         │
  │  • NetworkX 2-Hop Mule Subgraph + (step, amount) Pairing         │
  │  • SOP Policy RAG + Analyst Chat + OTP / Freeze / Release        │
  └──────────────────────────┬───────────────────────────────────────┘
                             ▼
  [SentinelPay War Room UI (:3000) — Next.js + Recharts + React Flow]
```

---

## Held-Out Test Benchmark (`steps 621–743`, `90,829` tx, `1,366` frauds, `$2.34B` fraud volume)

| Model / Rule | PR-AUC | ROC-AUC | F2-Score | Precision | Recall | Fraud Caught | Fraud \$ Caught |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Legacy `isFlaggedFraud` (`>200k`) | `0.0201` | `0.5026` | `0.0064` | `1.0000` | `0.51%` | `7 / 1,366` | `$40.00M` (`1.71%`) |
| Logistic Regression Baseline | `0.9988` | `1.0000` | `0.9865` | `95.70%` | `99.41%` | `1,358 / 1,366` | `$2.328B` (`99.48%`) |
| **Calibrated LightGBM (Tier 1)** | **`0.9993`** | **`0.9996`** | **`0.9994`** | **`100.00%`** | **`99.93%`** | **`1,365 / 1,366`** | **`$2.340B` (`99.98%`)** |

- **Tier-1 Latency:** `5.735 ms` | **Tier-2 (+ TreeSHAP):** `10.514 ms`

---

## Quick Start

### Option A: One-Command Docker Stack
```bash
docker compose up --build
```
- **War Room UI:** `http://localhost:3000`
- **FastAPI Docs:** `http://localhost:8000/docs`
- **n8n Canvas (optional):** `http://localhost:5678` (import `n8n/fraud_investigation_n8n.json`)

### Option B: Local Development
```powershell
# 1. Backend API (:8000)
uv run uvicorn data_hackathon.api:app --reload --port 8000

# 2. Frontend War Room (:3000)
cd dashboard
npm run dev
```

### Run Verification Tests
```powershell
uv run pytest -v
```
