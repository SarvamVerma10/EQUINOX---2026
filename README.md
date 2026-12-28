# WasteWise — Know it. Sort it. Save it.

> Evidence-grounded AI waste-sorting web application and API engine built for **EQUINOX 2026**.

WasteWise helps residents, students, and staff identify waste items from a camera photo, uploaded image, or text query, clarify multi-part packaging, and receive disposal instructions strictly grounded in an active local municipal waste guide—with explicit uncertainty handling instead of guessed rules.

---

## Table of Contents

- [Core Architecture & Anti-Hallucination Design](#core-architecture--anti-hallucination-design)
- [Features](#features)
- [Waste Stream Categories](#waste-stream-categories)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [API Reference](#api-reference)
- [Demo Accounts](#demo-accounts)
- [Testing & Verification](#testing--verification)
- [Notes for Reviewers](#notes-for-reviewers)

---

## Core Architecture & Anti-Hallucination Design

WasteWise runs as a full-stack system with a **Next.js 14 frontend** (`wastewise-fullstack/wastewise-fullstack`) and an **Express + TypeScript backend engine** (`src/`):

1. **Multimodal Decomposition**: Google Gemini (`@google/genai`) inspects the photo or description to identify the item, visible materials, individual components (e.g., bottle body, cap, wrapper, liner), and confidence level.
2. **Ambiguity & Completeness Gate**: Low-confidence or multi-part items return a clarification prompt (`clarification_required` / `clarification_needed`) so the user specifies which part they are disposing of before a bin is recommended.
3. **Deterministic Local Rule Retrieval**: Candidate rules are matched deterministically against the active municipal guide using material and alias lookup (never invented by the model).
4. **Grounded Verification**: Every disposal recommendation cites the exact rule excerpt, section heading, and page number from the active guide. When no supported rule exists or rules conflict, the system reports `no_supported_rule` / `unresolved` instead of guessing.
5. **Audit Trail & Non-Destructive Corrections**: Scan history preserves the active guide version and excerpt. User corrections are stored alongside the original identification and queued for review without mutating the official guide.

---

## Features

- **Camera Scanning & Photo Upload**: Live rear-camera WebRTC capture (`getUserMedia`) with front/rear switching, flash/torch support, brightness/blur quality checks, image compression, retake flow, and automatic file-upload fallback if camera access is blocked or unavailable.
- **Text Search & Quick Samples**: Instant lookup by item name plus preset benchmark items for rapid testing.
- **Multi-Part Clarification**: Interactive selector for composite packaging (e.g., outer wrapper vs. inner foil sachet) to evaluate each component accurately.
- **Interactive Learn Deck**: Flip-card waste sorting guide with category summaries, preparation steps, rulebook excerpts, and direct **"Try in Scanner →"** jumps.
- **Scan History & Review Queue**: Filterable, searchable scan history (`All`, `Wet`, `Dry`, `Special`, `Sanitary`, `General`, `Unresolved`) with summary metrics and non-destructive correction submissions.
- **Local Guide Administration**: Parse, preview, validate, and activate custom municipal sorting guides (`.txt`, `.md`, `.json`) with page/section tracking and contradiction detection.
- **Bilingual UI (English & Hindi)**: Instant toggle between English and हिन्दी across navigation, controls, categories, and disposal steps.
- **Dark & Light Themes**: Full dark and light mode support with persistent user preference.
- **Authentication**: Sign in, sign up, and password-reset flows backed by `/api/auth`, accessible on both desktop and mobile.
- **Mobile LAN QR Access & PWA**: Desktop viewport displays a compact, collapsible floating QR badge (hidden automatically on mobile screens) and an **Install PWA** modal. Both dynamically detect the host machine's active LAN IP via `/api/host-info` so phones on the same Wi-Fi network can open the app immediately.
- **Production Service Worker**: Offline fallback and static caching enabled strictly in production builds; automatically bypassed and cleared in local development to prevent stale Next.js chunks.

---

## Waste Stream Categories

| Theme | Category | Handling Guidance |
| :--- | :--- | :--- |
| Green | **Biodegradable / Wet Waste** | Food scraps, fruit peels, organic matter for composting |
| Blue | **Dry Waste / Recyclable** | Clean, dry paper, cardboard, cans, and accepted rigid plastics |
| Red | **Hazardous / Special Handling** | Safety alert (not a generic red bin)—batteries, e-waste, chemicals, sharps require designated drop-off routes |
| Amber | **Sanitary / Medical Waste** | Wrapped sanitary items kept separate from sharps and recyclables |
| Slate | **General / Residual Waste** | Non-recoverable residuals where covered by the active guide |
| Grey | **Unresolved / Needs Clarification** | Shown when evidence is missing, unclear, or conflicting |

---

## Tech Stack

### Backend Engine (`src/`)
- **Runtime**: Node.js (>= 20.x), TypeScript (strict mode)
- **Framework**: Express 4
- **AI Vision**: `@google/genai` (configurable via `GEMINI_MODEL`)
- **Database**: Firebase Cloud Firestore (`firebase-admin`) with automatic in-memory fallback for offline/local runs
- **Validation**: Zod schemas for requests, responses, and structured model output
- **File Parsing**: Multer + `pdf-parse` for document and image uploads
- **Testing**: Vitest + Supertest

### Frontend Application (`wastewise-fullstack/wastewise-fullstack/`)
- **Framework**: Next.js 14 (App Router), React 18, TypeScript
- **Styling**: Tailwind CSS + responsive custom CSS themes & motion
- **AI Integration**: `@google/genai` via server-side API routes (`/api/identify`)
- **Optional Persistence**: `@supabase/supabase-js` (SQL schema in `supabase/migrations/`)
- **Testing**: Node built-in test runner (`node --test`)

---

## Project Structure

```text
EQUINOX---2026/
├── fixtures/
│   └── sample-guide.json                  # Seeded municipal waste-sorting guide fixture
├── src/                                   # Express backend engine (port 8080)
│   ├── config/env.ts                      # Zod-validated environment configuration
│   ├── controllers/                       # analyze, guides, health, history handlers
│   ├── middleware/                        # CORS/error handling, session isolation, uploads
│   ├── routes/index.ts                    # /api/v1 routing table
│   ├── services/                          # docParser, firestore, gemini, ruleEngine
│   ├── types/                             # Domain models & Zod schemas
│   ├── app.ts                             # Express app composition
│   └── server.ts                          # Server entrypoint & auto-seeding
├── tests/                                 # Vitest backend & benchmark tests
├── wastewise-fullstack/
│   └── wastewise-fullstack/               # Next.js 14 web app (port 3000)
│       ├── data/users.json                # Local user store (auth API)
│       ├── public/
│       │   ├── wastewise.html             # Primary responsive WasteWise UI
│       │   ├── manifest.json              # PWA manifest
│       │   └── service-worker.js          # Production-only SW (v6)
│       ├── src/
│       │   ├── app/
│       │   │   ├── api/                   # auth, corrections, disposal, guide, history, host-info, identify
│       │   │   ├── layout.tsx             # Root layout & SW lifecycle control
│       │   │   └── page.tsx               # App shell, postMessage bridge, desktop QR badge
│       │   ├── components/                # CameraUpload, ResultCard, HistoryView, modals
│       │   ├── lib/                       # gemini-service, core-engine, guide-store
│       │   └── services/apiClient.ts      # Unified API client
│       └── tests/                         # Frontend unit & contract tests
├── package.json
└── tsconfig.json
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 20.x`
- **npm** `>= 9.x`
- A **Google Gemini API key** for live vision inference (optional for running automated tests and demo/offline flows)

### 1. Install Dependencies

Install packages for both the root backend and the Next.js frontend:

```bash
npm install
npm --prefix wastewise-fullstack/wastewise-fullstack install
```

### 2. Configure Environment Files

Create `.env` in the repository root:

```ini
PORT=8080
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
FIREBASE_PROJECT_ID=wastewise-hackathon
# Optional: path or inline JSON credentials (in-memory store used if omitted)
FIREBASE_SERVICE_ACCOUNT_KEY=
```

Create `.env.local` in `wastewise-fullstack/wastewise-fullstack/`:

```ini
NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1
NEXT_PUBLIC_DEFAULT_LOCALITY=metro-central
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

*(Optional)* Set `WASTEWISE_ADMIN_TOKEN` to secure guide activation (`POST /api/guide`) in production.

### 3. Run Both Servers

Open two terminals from the repository root:

```bash
# Terminal 1 — Express backend engine (http://localhost:8080)
npm run dev:backend

# Terminal 2 — Next.js frontend (http://localhost:3000)
npm run dev:frontend
```

Then open **http://localhost:3000** in your browser. On desktop, the floating bottom-right QR badge displays your current Wi-Fi LAN URL so you can open the app directly on a phone on the same network.

---

## Environment Variables

### Root Backend (`.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | Express server port |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:5173` | Allowed CORS origins |
| `GEMINI_API_KEY` | — | Google Gemini API key for `@google/genai` |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Default Gemini model (set `gemini-3.5-flash-lite` if desired for lower latency) |
| `FIREBASE_PROJECT_ID` | `wastewise-hackathon` | Firebase project ID |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | *(optional)* | Path or inline JSON credentials; falls back to in-memory store if omitted |

### Next.js Frontend (`wastewise-fullstack/wastewise-fullstack/.env.local`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8080/api/v1` | Backend API base URL |
| `NEXT_PUBLIC_DEFAULT_LOCALITY` | `metro-central` | Default municipal locality ID |
| `GEMINI_API_KEY` | — | Server-side Gemini API key for `/api/identify` |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Vision model used by `/api/identify` |
| `WASTEWISE_ADMIN_TOKEN` | `CHANGE_ME_ADMIN_PASSCODE` | Token required for `POST /api/guide` |

---

## Available Scripts

Run from the repository root:

| Command | Description |
| :--- | :--- |
| `npm run dev:backend` | Start the Express backend with hot reload (`tsx watch`) |
| `npm run dev:frontend` | Start the Next.js frontend dev server on port `3000` |
| `npm run build` | Compile backend TypeScript to `dist/` |
| `npm run build:frontend` | Build the Next.js production bundle |
| `npm run start` | Run the compiled backend (`node dist/server.js`) |
| `npm run test:backend` | Run Vitest backend & benchmark tests |
| `npm run test:frontend` | Run Node frontend test suite |
| `npm run test:all` | Run both backend and frontend test suites |

> **Note:** Avoid running `npm run build:frontend` while `npm run dev:frontend` is actively running, since `next build` overwrites `.next/` development chunks.

---

## API Reference

### Express Backend Engine (`/api/v1` on `:8080`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service health status (`firestore`, `gemini`, `inMemoryStore`) |
| `GET` | `/api/v1/guides/active?localityId=metro-central` | Retrieve the active municipal sorting guide |
| `POST` | `/api/v1/guides` | Upload & activate a municipal guide (PDF/TXT via `multipart/form-data`) |
| `POST` | `/api/v1/analyze` | Analyze waste image or `textDescription` against the active guide |
| `POST` | `/api/v1/analyze/:analysisId/clarify` | Submit clarification answers for multi-part/ambiguous items |
| `POST` | `/api/v1/analyze/:analysisId/correction` | Queue a non-destructive user correction |
| `GET` | `/api/v1/history` | Retrieve session-scoped scan history (`x-session-id` header) |
| `POST` | `/api/v1/history` | Save a scan entry for the current session |

### Next.js App API Routes (`/api` on `:3000`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/identify` | Identify waste item from base64 image or text description |
| `POST` | `/api/disposal` | Deterministic evaluation against the active local guide |
| `GET` / `POST` | `/api/guide` | Read active guide/versions or preview/activate a guide (`x-admin-token`) |
| `GET` / `POST` / `DELETE` | `/api/history` | Manage server-side scan history records |
| `GET` / `POST` | `/api/corrections` | Read or queue user corrections for review |
| `GET` / `POST` | `/api/auth` | Status check, `login`, `signup`, and `forgotPassword` actions |
| `GET` | `/api/host-info` | Dynamically detect active Wi-Fi/Ethernet LAN IP for mobile QR access |

---

## Demo Accounts

Pre-seeded accounts are available for testing authentication flows:

| Role | Email | Password |
| :--- | :--- | :--- |
| Demo User | `demo@wastewise.org` | `wasteWise2026!` |
| Reviewer / Judge | `judge@equinox2026.org` | `judgePass123!` |

---

## Testing & Verification

Run the full automated test suite and TypeScript checks:

```bash
npm run test:all
npx tsc --noEmit
npx --prefix wastewise-fullstack/wastewise-fullstack tsc --noEmit
```

Latest verified test suite results:
- **Backend (Vitest)**: 18/18 tests passing (`tests/api.test.ts`, `tests/benchmark.test.ts`)
- **Frontend (`node --test`)**: 25/25 tests passing (`apiClient`, Gemini fallback & offline classification, end-to-end camera/guide/error/localization contracts)
- **TypeScript**: 0 errors across both backend and frontend

---

## Notes for Reviewers

- **Demo Municipal Guide**: Out of the box, the app ships with a clearly labeled demo fixture (`Demo — Not verified local guidance`) for `metro-central` / GreenValley & Sohna so every workflow can be exercised immediately without external data setup. Replace it via **Guide Admin** or `POST /api/v1/guides` for production municipal deployments.
- **Mobile Camera & HTTPS**: Mobile browsers require a secure context (`https://` or `http://localhost`) for live WebRTC camera streams (`getUserMedia`). When opening on a phone via a plain `http://` LAN IP, WasteWise automatically provides the native camera/gallery file-input fallback.
- **Secrets Handling**: `.env` and `.env.local` are excluded via `.gitignore`. Never commit API keys or service-account credentials to version control.
- **Model Fallback**: When the configured Gemini model is temporarily overloaded or unavailable, the identification service checks the models enabled for the API key and falls back to an available Flash model before reporting an honest error state.
