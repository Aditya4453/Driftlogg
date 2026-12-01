# DriftLogg

> **Software Supply Chain Dependency Risk Intelligence & Deployment Preflight Dashboard**

DriftLogg is an engineering preflight intelligence platform that inspects software manifests and configurations to identify dependency drift, security vulnerabilities, unmaintained packages, and deployment misconfigurations before code reaches production.

---

## Table of Contents

- [Problem Statement](#problem-statement)
- [What is DriftLogg?](#what-is-driftlogg)
- [Key Features](#key-features)
- [How It Works](#how-it-works)
  - [1. 4-Stage Dependency Risk Analysis](#1-4-stage-dependency-risk-analysis)
  - [2. Deployment Preflight Check Pipeline](#2-deployment-preflight-check-pipeline)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Directory Structure](#project-directory-structure)
- [Installation & Local Setup](#installation--local-setup)
  - [Prerequisites](#prerequisites)
  - [Step-by-Step Installation](#step-by-step-installation)
- [Environment Variable Configuration](#environment-variable-configuration)
- [Running Frontend & Backend](#running-frontend--backend)
- [Running Automated Tests](#running-automated-tests)
- [API Overview](#api-overview)
- [Database Overview](#database-overview)
- [Security Considerations](#security-considerations)
- [Current Limitations & Roadmap](#current-limitations--roadmap)
- [Contributors](#contributors)
- [License](#license)

---

## Problem Statement

Modern web applications rely on dozens or hundreds of open-source third-party dependencies. While package managers make installing libraries trivial, they introduce critical blind spots:

1. **Security Vulnerabilities:** Direct and transitive dependencies may contain known CVEs, malicious releases, or exploitable weaknesses.
2. **Maintenance Drift:** Critical packages become abandoned, unmaintained, or superseded by modern, lightweight alternatives without team awareness.
3. **Deployment Surprises:** Configuration flaws (hardcoded secrets, missing environment declarations, case-sensitivity discrepancies across operating systems, or platform-specific misconfigurations) frequently slip into release branches and trigger runtime failures during production deployments.

Engineers need an automated, deterministic preflight mechanism to evaluate package health and deployment readiness before shipping.

---

## What is DriftLogg?

DriftLogg acts as an automated quality gate between development and deployment. It evaluates project manifests (`package.json`, lockfiles) and platform configuration files to produce:

- A **Deterministic Deployment Readiness Verdict**: `READY`, `REVIEW`, or `BLOCKED`.
- An **Aggregated Health Score (0–100)**: Calculated from explicit security and ecosystem penalty weights.
- **Actionable Evidence Reports**: Detailed signal cards for each dependency, identifying known advisories, CISA KEV exploits, EPSS likelihood scores, and drop-in replacements.
- **Deployment Platform Auditing**: Preflight detection for Docker, Vercel, and Render deployment targets.

---

## Key Features

- **Multi-Source Manifest Ingestion:** Analyzes direct and transitive dependencies from uploaded `package.json` manifests, lockfiles, or linked repository sources.
- **Deterministic Risk Scoring:** Scores packages using transparent penalty rules rather than opaque heuristics.
- **Real-Time Security Sweeps:** Integrates with OSV (Open Source Vulnerabilities), CISA KEV (Known Exploited Vulnerabilities), and FIRST EPSS (Exploit Prediction Scoring System).
- **Ecosystem Optimization Recommendations:** Recommends modern, lightweight drop-in replacements for obsolete or bloated libraries (e.g., e18e cleanup mappings).
- **Deployment Preflight Engine:** Scans repository snapshots for dangerous traps:
  - Unignored `.env` files and exposed API keys/secrets.
  - Case-sensitivity discrepancies in file imports (preventing Windows/macOS vs. Linux build failures).
  - Platform-specific deployment mistakes (e.g., hardcoded localhost bindings on Render or missing Node engine specifications).
- **Historical Scan Tracking & Analytics:** Preserves scan history per project to visualize risk trends across iterations.
- **Role-Based Access Control:** Workspace isolation with role levels (`user`, `developer`, `team_admin`, `super_admin`).
- **Interactive Preflight Dashboard:** Responsive React 19 interface with dependency search, risk-tier filtering, donut charts, and slide-out evidence drawers.

---

## How It Works

### 1. 4-Stage Dependency Risk Analysis

When a scan is triggered, the backend executes a 4-stage deterministic analysis pipeline:

```
[ Manifest Upload / Ingestion ]
               │
               ▼
   Stage 1: INGEST STAGE
   - Parse package.json and lockfile dependencies
   - Distinguish direct vs. transitive dependencies
   - Normalize package names and semantic version ranges
               │
               ▼
   Stage 2: SECURITY SWEEP
   - Batch-query OSV API for known CVE/GHSA advisories
   - Cross-reference with CISA Known Exploited Vulnerabilities (KEV)
   - Retrieve FIRST EPSS probability scores
               │
               ▼
   Stage 3: ECOSYSTEM ENRICHMENT
   - Evaluate package maintenance and release recency
   - Match known bloated/deprecated packages to lightweight alternatives (e18e)
   - Cache package metadata for rapid re-scans
               │
               ▼
   Stage 4: SCORING & VERDICT ENGINE
   - Deduct penalty points based on severity (Critical CVE, Exploit in wild, Deprecated)
   - Calculate 0–100 composite health score
   - Assign final Verdict: READY, REVIEW, or BLOCKED
```

### 2. Deployment Preflight Check Pipeline

The deployment preflight analyzer evaluates configuration integrity across three verification stages:

1. **Ingest & Snapshot Stage:** Validates complete file trees, manifest presence, and lockfile synchronization.
2. **Config & Secret Stage:** Scans for unignored `.env` files, client-prefixed secrets (e.g., `VITE_SECRET`), and missing runtime engine specifications.
3. **Code Trap & Platform Stage:** Evaluates target-specific hosting requirements for Docker, Render, and Vercel (e.g., port binding, host parameters, case-sensitivity in relative imports).

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.7, Vite 8, Tailwind CSS v4, Axios |
| **Backend** | Node.js (>=20.19.0 / v24), Express 5, Mongoose 9, dotenv |
| **Database** | MongoDB Atlas (Mongoose ODM) |
| **Security & Auth** | HTTP-only Cookie JWT, bcryptjs, Express Rate Limit, CORS with credentials |
| **Testing** | Node.js Test Runner (`node --test`), Supertest, MongoDB Memory Server |
| **Build & Tooling** | oxfmt, TypeScript strict mode, Vite client plugins |

---

## System Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend Client (React 19 + TypeScript + Vite)"]
        UI["UI Layer (Dashboard, Workbench, Evidence Drawer)"]
        ApiClient["Axios Service Client (withCredentials: true)"]
        UI --> ApiClient
    end

    subgraph Server ["Backend API Server (Node.js + Express 5)"]
        API["Express Routing & Middleware (Auth, CORS, Rate Limit)"]
        Analyzer["4-Stage Dependency Analyzer (Ingest, Security, Enrich, Score)"]
        DeployEngine["Deployment Preflight Engine (Docker, Render, Vercel Rules)"]
        API --> Analyzer
        API --> DeployEngine
    end

    subgraph DataLayer ["Data & External Services"]
        MongoDB[("MongoDB Atlas (driftlogg)")]
        ExternalAPIs["Security Feeds (OSV, CISA KEV, EPSS)"]
        Server <--> MongoDB
        Analyzer <--> ExternalAPIs
    end

    ApiClient <== "REST API / HTTP-only JWT Cookie" ==> API
```

---

## Project Directory Structure

```
driftlogg/
├── client/                             # React 19 + TypeScript + Vite Frontend
│   ├── public/                         # Static frontend assets & favicon
│   ├── src/                            # Application components, features, services
│   │   ├── components/                 # Reusable UI primitives, AppShell, and overlays
│   │   │   ├── common/                 # DonutChart, Icon, Logo, RiskBadge
│   │   │   ├── layout/                 # AppShell, Topbar, Sidebar
│   │   │   └── overlays/               # EvidenceDrawer, ScanModal
│   │   ├── data/                       # Mock fallback events & packages
│   │   ├── features/                   # Route views (activity, admin, dashboard, projects, etc.)
│   │   ├── services/                   # Typed API client services (auth, project, scan, deploy)
│   │   ├── types/                      # Domain TypeScript interfaces and types
│   │   ├── App.tsx                     # Root router & application state orchestrator
│   │   ├── index.css                   # Tailwind CSS v4 styling & dark theme tokens
│   │   └── main.tsx                    # Application DOM mount
│   ├── .env.example                    # Frontend environment template (VITE_API_URL)
│   ├── index.html                      # Vite HTML shell
│   ├── package.json                    # Frontend dependencies & scripts
│   ├── tsconfig.json                   # TypeScript compiler configuration
│   ├── vercel.json                     # Vercel SPA client rewrite routing
│   └── vite.config.ts                  # Vite build configuration & plugins
├── server/                             # Express 5 Backend
│   ├── scripts/                        # Database verification & demonstration scripts
│   │   ├── db-check.js                 # Read-only Atlas connectivity & collection check
│   │   └── db-demo.js                  # Demo data utilities
│   ├── src/
│   │   ├── config/                     # Environment configuration & MongoDB connector
│   │   │   ├── db.js                   # Mongoose connection & index manager
│   │   │   └── env.js                  # Environment variable loader & JWT secret guard
│   │   ├── controllers/                # Request handlers (auth, etc.)
│   │   ├── deploy/                     # Deployment preflight analysis & rule sets
│   │   ├── middleware/                 # Auth guards, database check, security limiters
│   │   ├── models/                     # Mongoose schemas (User, Project, Scan, RiskReport, etc.)
│   │   ├── routes/                     # Express REST routes (health, auth, projects, scans, admin)
│   │   ├── services/                   # Business logic & 4-stage analyzer engine
│   │   ├── utils/                      # Token signers & error formatters
│   │   ├── app.js                      # Express application factory & middleware setup
│   │   └── server.js                   # Server entrypoint with graceful shutdown
│   ├── tests/                          # 46 automated test suites (112 unit/integration tests)
│   ├── .env.example                    # Sample backend environment template (no credentials)
│   └── package.json                    # Backend dependencies & test scripts
├── docs/                               # Architectural & developer specifications
│   ├── ARCHITECTURE_BLUEPRINT.md       # Component hierarchies & data flow
│   ├── TECHNICAL_DOCUMENTATION.md      # API contracts & schema references
│   └── README.md                       # Documentation index
├── .gitignore                          # Protected exclusions (.env, node_modules, dist)
├── package.json                        # Monorepo orchestration scripts
├── render.yaml                         # Render Web Service blueprint for backend API
└── README.md                           # Project documentation (this file)
```

---

## Installation & Local Setup

### Prerequisites

- **Node.js:** `>=20.19.0` (Verified on Node `v24.19.0`)
- **npm:** `>=10.0.0` (Verified on npm `11.17.0`)
- **Git:** `>=2.40.0`
- **MongoDB:** A free [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster (or local MongoDB `^7.0+`)

### Step-by-Step Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Aditya4453/Driftlogg.git
   cd Driftlogg
   ```

2. **Install client and server dependencies:**
   ```bash
   # Install client dependencies
   npm --prefix client install

   # Install server dependencies
   npm --prefix server install
   ```

---

## Environment Variable Configuration

### 1. Backend (`server/.env`)
The backend loads configuration from `server/.env`. This file is ignored by Git to prevent exposing credentials.

Copy the example configuration:
```bash
# On Windows (PowerShell):
Copy-Item server/.env.example server/.env

# On Linux / macOS:
cp server/.env.example server/.env
```

Configure `server/.env` parameters:
```ini
# MongoDB Atlas Connection String
MONGO_URI=mongodb+srv://<USER>:<PASSWORD>@<CLUSTER>.mongodb.net/driftlogg?retryWrites=true&w=majority

# Port for the Express API
PORT=5000

# Frontend origin allowed by CORS
CLIENT_URL=http://localhost:5173

# Secret key for signing JWT tokens (generate a long random string)
JWT_SECRET=your_locally_generated_secret_key_here

# Environment mode
NODE_ENV=development

# Optional: Custom DNS servers if Atlas SRV lookup requires explicit resolvers
DNS_SERVERS=8.8.8.8,1.1.1.1
```

### 2. Frontend (`client/.env`)
Optional in development (defaults to `http://localhost:5000/api`). For custom API ports or production builds:
```bash
# On Windows (PowerShell):
Copy-Item client/.env.example client/.env

# On Linux / macOS:
cp client/.env.example client/.env
```
```ini
VITE_API_URL=http://localhost:5000/api
```

Verify backend database connectivity:
```bash
npm --prefix server run db:check
```
*Expected output: `Database connection OK`.*

---

## Running Frontend & Backend

You can run both tiers concurrently or in separate terminals:

### Terminal 1: Backend API Server
```bash
npm --prefix server run dev
# or from root: npm run server:dev
```
*The Express API will start on `http://localhost:5000/api` with health checks available at `http://localhost:5000/api/health` and `http://localhost:5000/health`.*

### Terminal 2: Frontend Client
```bash
npm --prefix client run dev
# or from root: npm run dev
```
*The React Vite development server will start on `http://localhost:5173` (or configured port).*

---

## Production Deployment Guide

### 1. Backend on Render (`render.yaml`)
- **Runtime:** Node.js
- **Root Directory:** `server`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  - `NODE_ENV`: `production`
  - `PORT`: `10000`
  - `MONGO_URI`: `mongodb+srv://...`
  - `JWT_SECRET`: `<strong-random-hex-string>`
  - `CLIENT_ORIGIN`: `https://your-driftlogg-client.vercel.app`

### 2. Frontend on Vercel
- **Framework Preset:** Vite
- **Root Directory:** `client`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** `npm install`
- **Environment Variables:**
  - `VITE_API_URL`: `https://your-driftlogg-api.onrender.com/api`
- **SPA Rewrites:** Automatically handled by `client/vercel.json`.

---

## Running Automated Tests

The backend includes a comprehensive automated test suite of **112 tests across 46 suites**. Tests run against an isolated in-memory MongoDB server (`mongodb-memory-server`) and do not alter production or Atlas data.

```bash
cd server
npm test
```

### Test Suite Structure
- `tests/auth.test.js`: Authentication, cookie issuance, profile updates, and role enforcement.
- `tests/connection.test.js`: Connection URI redaction, placeholder detection, and schema initialization.
- `tests/deploy_pipeline.test.js`: Deployment preflight stages, case sensitivity, and rule traps.
- `tests/phase1_routes.test.js`: Core REST endpoint validation.
- `tests/phase2_analyzer_ingest_security.test.js`: Lockfile parser, OSV sweep, and CISA KEV detection.
- `tests/phase3_analyzer_enrich_scoring.test.js`: Metadata enrichment, e18e replacement, and scoring formula.
- `tests/phase4_e2e_scan_pipeline.test.js`: End-to-end scan lifecycle and background worker execution.
- `tests/services.test.js`: User workspaces, team permissions, and scan history.

---

## API Overview

All API endpoints are mounted under `/api`:

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | System status and database connectivity ping |
| `POST` | `/api/auth/register` | Public | Registers a new user and sets HTTP-only session cookie |
| `POST` | `/api/auth/login` | Public | Authenticates credentials and issues session cookie |
| `POST` | `/api/auth/logout` | Authenticated | Clears the session cookie |
| `GET` | `/api/auth/me` | Authenticated | Retrieves current logged-in user details |
| `GET` | `/api/auth/summary` | Authenticated | Retrieves user's workspace project and scan metrics |
| `PATCH`| `/api/auth/profile` | Authenticated | Updates user profile name and timezone |
| `GET` | `/api/projects` | Authenticated | Lists all projects within user's workspace |
| `POST` | `/api/projects` | Authenticated | Creates a new monitored project |
| `GET` | `/api/projects/:id` | Authenticated | Retrieves specific project details and scan summary |
| `DELETE`| `/api/projects/:id`| Authenticated | Archives or removes project data |
| `POST` | `/api/projects/:id/scans` | Authenticated | Starts a background dependency analysis scan |
| `GET` | `/api/scans/:id` | Authenticated | Polls real-time progress and logs of a scan |
| `GET` | `/api/projects/:id/report` | Authenticated | Retrieves detailed dependency risk reports |
| `POST` | `/api/projects/:id/deployment-scan` | Authenticated | Triggers deployment preflight analysis |
| `GET` | `/api/deployment-scans/:id` | Authenticated | Retrieves preflight status and fix plan |
| `GET` | `/api/admin/stats` | Super Admin | Global telemetry and platform-wide statistics |

---

## Database Overview

DriftLogg uses MongoDB with Mongoose ODM schemas:

- **User (`users`):** Stores credentials (bcrypt hashed), roles (`user`, `admin`), profile data.
- **Workspace (`workspaces`):** Multi-tenant organization boundaries for projects.
- **Membership (`memberships`):** User-to-workspace mapping with role controls.
- **Project (`projects`):** Monitored codebases, source metadata (`github_repo` or `package_json`).
- **Scan (`scans`):** Historical record of scan executions, verdicts, overall scores, and execution logs.
- **Dependency (`dependencies`):** Extracted packages with semantic versioning flags and direct/transitive indicators.
- **RiskReport (`riskreports`):** Detailed security findings, CVE identifiers, EPSS probabilities, and replacement suggestions.
- **DeploymentScan (`deploymentscans`):** Deployment preflight findings, targets (Vercel, Render, Docker), and actionable fix instructions.
- **PackageCache (`packagecaches`):** Cached external advisory and ecosystem queries to optimize scan performance.

---

## Security Considerations

- **Credential Isolation:** `.env` files are strictly excluded from source control via `.gitignore`.
- **HTTP-Only Cookies:** Authentication tokens are stored in secure, `httpOnly`, `SameSite` cookies to protect against Cross-Site Scripting (XSS) token extraction.
- **Strict CORS Policy:** The backend restricts origins strictly to the configured frontend URL and explicitly requires credentials.
- **Brute-Force Rate Limiting:** Authentication routes (`/login`, `/register`) are guarded by `express-rate-limit` to prevent credential stuffing.
- **Deterministic Scanning:** Scans run using programmatic rule engines and direct vulnerability feeds rather than unconstrained AI heuristics.

---

## Current Limitations & Roadmap

### Current Limitations
- Package ingestion currently focuses on the JavaScript / Node.js ecosystem (`package.json`, `package-lock.json`).
- GitHub repository cloning relies on public repository accessibility or inline manifest payloads.

### Roadmap
- [ ] Multi-ecosystem expansion (Python `requirements.txt`/`pyproject.toml`, Go `go.mod`, Rust `Cargo.toml`).
- [ ] Automated Pull Request generation with non-breaking dependency upgrades.
- [ ] CI/CD pipeline integration plugins (GitHub Actions, GitLab CI).
- [ ] Webhook alerts for newly disclosed zero-day vulnerabilities in existing project snapshots.

---

## Contributors

DriftLogg is designed and developed by :

- **Aditya** — GitHub: [@Aditya4453](https://github.com/Aditya4453)
- **Dhriti** — GitHub: [@dhriti-gupta-06](https://github.com/dhriti-gupta-06)
- **Samridhi** — GitHub: [@justsamridhi](https://github.com/justsamridhi)

---

## License

This project is currently developed as an internal university project. All rights reserved by the project contributors.
