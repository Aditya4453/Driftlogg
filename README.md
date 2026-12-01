# DriftLogg

> **Software Supply Chain Dependency Risk Intelligence & Deployment Preflight Dashboard**

DriftLogg is an engineering preflight intelligence platform that inspects software manifests and full repository source trees to identify dependency drift, security vulnerabilities, unmaintained packages, and deployment misconfigurations before code reaches production.

---

## Live Deployment & Demo Access

| Service | Live URL | Notes |
| :--- | :--- | :--- |
| **Frontend Dashboard (Vercel)** | [https://driftlogg-gold.vercel.app](https://driftlogg-gold.vercel.app) | React 19 + TypeScript + Vite SPA |
| **Backend REST API (Render)** | [https://driftlogg-api.onrender.com](https://driftlogg-api.onrender.com) | Express 5 + Node.js API (`render.yaml` service: `driftlogg-api`) |
| **API Health Check** | [https://driftlogg-api.onrender.com/api/health](https://driftlogg-api.onrender.com/api/health) | Live DB connectivity & readiness probe |
| **Swagger / OpenAPI Docs** | [https://driftlogg-api.onrender.com/api-docs](https://driftlogg-api.onrender.com/api-docs) | Interactive OpenAPI 3.0.3 API Explorer |

### Demo Evaluation Credentials

Seeded idempotently on server startup via `server/src/scripts/seedDemoUsers.js`:

| Role | Email | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Standard User** | `user@driftlogg.dev` | `User@1234` | Workspace project CRUD, 4-stage dependency scans, 5-stage deployment checks, PAT settings, `.md`/`.patch` exports |
| **Super Admin** | `admin@driftlogg.dev` | `Admin@1234` | Full platform telemetry (`/admin`), cross-workspace user & role governance, PackageCache inspection & purge |

---

## Table of Contents

- [Live Deployment & Demo Access](#live-deployment--demo-access)
- [Problem Statement](#problem-statement)
- [What is DriftLogg?](#what-is-driftlogg)
- [Advanced Features & Engineering Justification](#advanced-features--engineering-justification)
- [How It Works](#how-it-works)
  - [1. 4-Stage Dependency Risk Analysis](#1-4-stage-dependency-risk-analysis)
  - [2. 5-Stage Deployment Readiness Pipeline](#2-5-stage-deployment-readiness-pipeline)
- [System Architecture](#system-architecture)
- [Database Entity-Relationship Diagram](#database-entity-relationship-diagram)
- [Technology Stack](#technology-stack)
- [Project Directory Structure](#project-directory-structure)
- [Installation & Local Setup](#installation--local-setup)
- [Environment Variable Configuration](#environment-variable-configuration)
- [Running Automated Tests](#running-automated-tests)
- [API Overview](#api-overview)
- [Security Considerations](#security-considerations)
- [Current Limitations & Roadmap](#current-limitations--roadmap)
- [Team Contributions](#team-contributions)
- [License](#license)

---

## Problem Statement

Modern web applications rely on dozens or hundreds of open-source third-party dependencies. While package managers make installing libraries trivial, they introduce critical blind spots:

1. **Security Vulnerabilities:** Direct and transitive dependencies may contain known CVEs, malicious releases, or actively exploited weaknesses.
2. **Maintenance Drift:** Critical packages become abandoned, unmaintained, or superseded by modern, lightweight alternatives without team awareness.
3. **Deployment Surprises:** Configuration flaws (hardcoded secrets, unignored `.env` files, case-sensitivity discrepancies across Windows/macOS vs. Linux containers, hardcoded `localhost` URLs, or missing health-check endpoints) frequently slip into release branches and cause runtime failures during production deploys.

Engineers need an automated, deterministic preflight mechanism to evaluate both **package supply-chain health** and **platform deployment readiness** before shipping.

---

## What is DriftLogg?

DriftLogg acts as an automated preflight quality gate between development and production deployment:

- **Deterministic Release Verdicts:** `READY`, `REVIEW`, or `BLOCKED` for dependencies; `ready`, `needs-fixes`, or `will-fail` for deployment targets.
- **0–100 Composite Health & Deployment Scores:** Transparent penalty weights backed by explicit file, line, and advisory evidence.
- **Actionable Fix Plans & Exports:** One-click unified Git `.patch` diffs and Markdown `.md` audit reports.
- **Full Project Lifecycle Governance:** Create, search, filter by verdict, paginate, edit/re-link repositories (`PATCH`), and cascade-delete (`DELETE`) projects.

---

## Advanced Features & Engineering Justification

Beyond standard MERN CRUD operations, DriftLogg incorporates specialized engineering pipelines chosen to solve real-world software supply-chain and DevOps failure modes:

1. **4-Stage Deterministic Dependency Risk Pipeline (`server/src/services/analyzer/`)**
   - *Why it exists:* Simple `npm audit` output mixes severity levels without context on active exploitation or maintenance abandonment. DriftLogg cross-references **OSV** advisories with **CISA KEV** (actively exploited vulnerabilities in the wild), **FIRST EPSS** (exploitation probability), npm registry release cadence, and **e18e** lightweight package replacements into a single reproducible 0–100 score.
2. **5-Stage Static AST Deployment Readiness Predictor (`server/src/deploy/`)**
   - *Why it exists:* Passing local tests on Windows/macOS does not guarantee successful deployment on Render, Vercel, or Docker. Using an immutable `RepoSnapshot` and **Babel AST parsing**, DriftLogg catches Linux case-sensitivity import mismatches, hardcoded `localhost` origins or fixed ports (`app.listen(3000)` instead of `process.env.PORT`), CORS wildcard-with-credentials traps, unignored `.env` secrets, and missing `render.yaml` health-check routes—and outputs an **Inspected Files & Coverage (Phase 1 & Phase 2)** audit breakdown alongside unified `.patch` diffs.
3. **MongoDB PackageCache + Cache-Bypass Telemetry & Global 429 Handling**
   - *Why it exists:* External advisory and npm registry lookups can hit rate limits and add latency during repeated scans. Caching enriched package metadata in `PackageCache` slashes re-scan latency while offering a **Force Fresh Scan (Bypass Cache)** control and surfacing cache hit/miss counts plus an HTTP `429` rate-limit alert banner in the UI.
4. **AES-256-GCM Encrypted Personal GitHub PAT Vault & SSRF-Safe Ingestion**
   - *Why it exists:* Unauthenticated GitHub API requests are capped at 60/hour. Storing optional user GitHub tokens encrypted with AES-256-GCM (`server/src/utils/crypto.js`) unlocks 5,000 req/hr per engineer without exposing plaintext tokens, while strict URL parsing (`validateGitHubRepoUrl`) prevents SSRF and path-traversal attacks across root repos, monorepos, `/tree/...`, and `/blob/...` links.
5. **Two-Role RBAC & Multi-Tenant Workspace Isolation**
   - *Why it exists:* Separates project engineers (`user`) from platform operators (`admin`) with workspace membership enforcement, Admin Governance telemetry (`/admin`), and interactive OpenAPI 3.0.3 documentation (`/api-docs`).

---

## How It Works

### 1. 4-Stage Dependency Risk Analysis

```
[ GitHub Repo / Uploaded package.json (+ lockfile) ]
                         │
                         ▼
   Stage 1: INGEST STAGE
   - Universal GitHub discovery (root, monorepo subfolders, /tree/, /blob/)
   - Lockfile-first exact resolution (package-lock.json v1/v2/v3) + semver fallback
   - Structured "Coming Soon" detection for Python, Go, Java, and Rust repos
                         │
                         ▼
   Stage 2: SECURITY SWEEP
   - Batch-query OSV API for CVEs & GHSA advisories
   - Cross-reference CISA Known Exploited Vulnerabilities (KEV)
   - Query FIRST EPSS exploitation probability scores
                         │
                         ▼
   Stage 3: ECOSYSTEM ENRICHMENT
   - Fetch npm registry metadata & release recency (cached via PackageCache)
   - Match deprecated/bloated libraries against e18e drop-in replacements
                         │
                         ▼
   Stage 4: SCORING & VERDICT ENGINE
   - Apply deterministic security & maintenance weights (0–100 score)
   - Assign final Verdict: READY, REVIEW, or BLOCKED
```

### 2. 5-Stage Deployment Readiness Pipeline

1. **Stage 1 — Ingest & Snapshot (`deploy.ingest.stage.js`):** Pins Git commit SHA, builds an immutable case-preserved `RepoSnapshot`, discovers multi-service monorepo folders, and identifies unsupported non-Node ecosystems (`Coming Soon`).
2. **Stage 2 — Config & Secrets (`deploy.config.stage.js`):** Detects committed `.env` files, client-prefixed secret leaks (`VITE_*` secrets), `.env.example` variable drift, and missing `engines.node`.
3. **Stage 3 — Code Traps AST (`deploy.code.stage.js`):** Runs `@babel/parser` AST traversal with guarded type checks (`typeof val === 'string'`) for case-mismatched relative imports, hardcoded ports/hosts, CORS wildcard+credentials, and ephemeral filesystem writes.
4. **Stage 4 — Boot & Health (`deploy.boot.stage.js`):** Validates entrypoints, `render.yaml` `healthCheckPath` route registration, ORM migration hooks, and Postgres SSL usage.
5. **Stage 5 — Gated Scoring & Inspected Files Report (`deploy.scoring.stage.js` & `deploy.report.stage.js`):** Applies hard blocker score caps (`<= 40` / `will-fail`), prepares unified `.patch` diffs, and outputs the structured `inspectedFiles` Phase 1 & Phase 2 coverage manifest.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend Client on Vercel (React 19 + TypeScript + Vite)"]
        UI["UI Layer (Projects Directory, Detail View, Scan Workbench, Admin Console)"]
        ApiClient["Axios Service Client (withCredentials: true, 429 Event Bus)"]
        UI --> ApiClient
    end

    subgraph Server ["Backend API Server on Render (Node.js + Express 5 + Helmet + CORS)"]
        API["Express Routing & Middleware (JWT Cookie Auth, RBAC, Rate Limit, Swagger)"]
        DepPipeline["4-Stage Dependency Risk Analyzer (Ingest, Security, Enrich, Score)"]
        DeployPipeline["5-Stage Deployment Predictor (Snapshot, Config, AST Code, Boot, Report)"]
        API --> DepPipeline
        API --> DeployPipeline
    end

    subgraph DataLayer ["Persistence & External Intelligence"]
        MongoDB[("MongoDB Atlas (driftlogg)")]
        ExternalAPIs["External Feeds (GitHub REST/Trees, OSV, CISA KEV, EPSS, npm)"]
        Server <--> MongoDB
        DepPipeline <--> ExternalAPIs
        DeployPipeline <--> ExternalAPIs
    end

    ApiClient <== "HTTPS REST API / httpOnly SameSite=None JWT Cookie" ==> API
```

---

## Database Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ WORKSPACE : owns
    USER ||--o{ MEMBERSHIP : holds
    WORKSPACE ||--o{ MEMBERSHIP : has
    WORKSPACE ||--o{ PROJECT : contains
    USER ||--o{ PROJECT : creates
    PROJECT ||--o{ SCAN : "dependency scans"
    PROJECT ||--o{ DEPLOYMENT_SCAN : "deployment scans"
    SCAN ||--o{ DEPENDENCY : extracts
    SCAN ||--o{ RISK_REPORT : generates
    DEPENDENCY ||--o{ RISK_REPORT : "evaluated in"

    USER {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash
        string role "user | admin"
        string encryptedGithubToken
        string timezone
    }

    WORKSPACE {
        ObjectId _id PK
        string name
        string slug UK
        ObjectId owner FK
        boolean isPersonal
    }

    PROJECT {
        ObjectId _id PK
        ObjectId workspace FK
        ObjectId user FK
        string name
        string sourceType "github_repo | package_json"
        string repositoryUrl
        object summary
        boolean isArchived
    }

    SCAN {
        ObjectId _id PK
        ObjectId project FK
        number scanNumber
        string status "queued | processing | completed | failed"
        string verdict "ready | review | blocked"
        number overallScore
        object cacheStats
        array logs
    }

    DEPENDENCY {
        ObjectId _id PK
        ObjectId scan FK
        ObjectId project FK
        string name
        string version
        boolean isDirect
    }

    RISK_REPORT {
        ObjectId _id PK
        ObjectId scan FK
        ObjectId dependency FK
        string packageName
        string riskLevel "low | medium | high"
        number riskScore
        array reasons
    }

    DEPLOYMENT_SCAN {
        ObjectId _id PK
        ObjectId projectId FK
        string target "auto | render | vercel | docker"
        string status "queued | processing | completed | failed"
        string verdict "ready | needs-fixes | will-fail"
        number score
        object inspectedFiles
        object unsupportedEcosystem
        array findings
    }

    PACKAGE_CACHE {
        ObjectId _id PK
        string packageName UK
        object metadata
        date expiresAt
    }
```

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.7, Vite 8, Tailwind CSS v4, Axios |
| **Backend** | Node.js (>=20.19.0), Express 5, Mongoose 9, `@babel/parser`, `semver`, `p-limit` |
| **Database** | MongoDB Atlas (Mongoose ODM with automated index management) |
| **Security & Auth** | HTTP-only `SameSite` JWT Cookies, `bcryptjs`, `helmet`, `express-rate-limit`, AES-256-GCM token encryption |
| **API Docs & Testing** | Swagger UI (`swagger-ui-express`), Node.js Test Runner (`node --test`), Supertest, MongoDB Memory Server |

---

## Project Directory Structure

```
driftlogg/
├── client/                             # React 19 + TypeScript + Vite Frontend
│   ├── public/                         # Static assets & favicon
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/                 # DonutChart, Icon, Logo, RiskBadge
│   │   │   ├── layout/                 # AppShell, Topbar, Sidebar
│   │   │   └── overlays/               # EvidenceDrawer, ScanModal, ProjectCrudModals
│   │   ├── features/                   # Route views (projects, dashboard, scan, admin, settings, profile)
│   │   ├── services/                   # Typed API clients (apiClient, auth, project, scan, deployment, admin)
│   │   ├── types/                      # Domain TypeScript interfaces
│   │   ├── utils/                      # Markdown & Git patch exporters
│   │   ├── App.tsx                     # Root state orchestrator & route switcher
│   │   └── main.tsx                    # React DOM entrypoint
│   ├── .env.example                    # Frontend env template (VITE_API_URL)
│   ├── vercel.json                     # Vercel SPA rewrite rules
│   └── vite.config.ts
├── server/                             # Express 5 Backend
│   ├── scripts/                        # db-check.js, db-demo.js
│   ├── src/
│   │   ├── config/                     # db.js, env.js, swagger.js
│   │   ├── controllers/                # auth.controller.js, deployment.controller.js
│   │   ├── deploy/                     # 5-stage deployment predictor & platform rules
│   │   ├── middleware/                 # auth.js, database.js, security.js
│   │   ├── models/                     # Mongoose schemas (9 models)
│   │   ├── routes/                     # REST routes (health, auth, projects, scans, deployment, admin)
│   │   ├── scripts/                    # seedDemoUsers.js
│   │   ├── services/                   # Business logic & 4-stage analyzer
│   │   ├── utils/                      # crypto.js, ecosystem.js, errors.js, token.js
│   │   ├── app.js                      # Express factory (CORS -> Helmet -> Routes)
│   │   └── server.js                   # Server entrypoint & graceful shutdown
│   ├── tests/                          # Automated unit & integration test suites
│   └── .env.example                    # Backend env template
├── docs/                               # Architecture, Swagger, and technical docs
├── render.yaml                         # Render web service deployment blueprint
├── package.json                        # Root monorepo scripts
└── README.md
```

---

## Installation & Local Setup

### Prerequisites
- **Node.js:** `>=20.19.0`
- **npm:** `>=10.0.0`
- **MongoDB:** [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster or local MongoDB `^7.0+`

### Installation
```bash
git clone https://github.com/Aditya4453/Driftlogg.git
cd Driftlogg

# Install frontend & backend dependencies
npm --prefix client install
npm --prefix server install
```

### Environment Variable Configuration

Copy the environment templates and fill in your credentials (`server/.env` is ignored by Git):
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Key `server/.env` variables:
```ini
MONGO_URI=mongodb+srv://<USER>:<PASSWORD>@<CLUSTER>.mongodb.net/driftlogg?retryWrites=true&w=majority
PORT=5000
CLIENT_URL=http://localhost:5173
JWT_SECRET=<generate-64-char-random-hex>
NODE_ENV=development
```

### Run Locally
```bash
# Terminal 1: Backend API (http://localhost:5000/api & /api-docs)
npm --prefix server run dev

# Terminal 2: Frontend Client (http://localhost:5173)
npm --prefix client run dev -- --port 5173
```

---

## Running Automated Tests

Tests run against an isolated `mongodb-memory-server` instance without touching Atlas data:

```bash
npm --prefix server test
npm --prefix client run build
```

---

## API Overview

Interactive documentation is served at `/api-docs` ([Live Swagger UI](https://driftlogg-api.onrender.com/api-docs)).

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server & MongoDB readiness check |
| `POST` | `/api/auth/register` | Public | Register account & issue `httpOnly` JWT cookie |
| `POST` | `/api/auth/login` | Public | Authenticate & issue `httpOnly` JWT cookie |
| `POST` | `/api/auth/logout` | Authenticated | Clear session cookie |
| `GET` | `/api/auth/me` | Authenticated | Get active user profile |
| `GET` | `/api/auth/summary` | Authenticated | Workspace & monthly scan quota stats |
| `PUT` | `/api/auth/github-token` | Authenticated | Save AES-256-GCM encrypted GitHub PAT |
| `GET` | `/api/projects` | Authenticated | List accessible workspace projects |
| `POST` | `/api/projects` | Authenticated | Create project (GitHub URL or `package.json`) |
| `PATCH` | `/api/projects/:id` | Authenticated | Rename project or link GitHub repository URL |
| `DELETE` | `/api/projects/:id` | Authenticated | Cascade delete project & all scan/report records |
| `POST` | `/api/projects/:id/scans` | Authenticated | Trigger 4-stage dependency risk scan |
| `GET` | `/api/scans/:id` | Authenticated | Poll dependency scan status & execution logs |
| `GET` | `/api/projects/:id/report` | Authenticated | Fetch latest dependency risk reports |
| `POST` | `/api/projects/:id/deployment-scan` | Authenticated | Trigger 5-stage deployment readiness scan (`400 SOURCE_CODE_REQUIRED` if no repo URL) |
| `GET` | `/api/deployment-scans/:id` | Authenticated | Poll deployment scan findings, `inspectedFiles`, & fix plan |
| `GET` | `/api/admin/*` | Super Admin | Global stats, user role governance, & cache purge |

---

## Security Considerations

- **Secret Isolation:** `.env` files are excluded via `.gitignore`; user GitHub PATs are encrypted at rest using AES-256-GCM (`server/src/utils/crypto.js`).
- **HTTP-Only Cross-Origin Cookies:** Production JWT cookies enforce `httpOnly: true`, `secure: true`, and `sameSite: "none"` behind Render's reverse proxy (`trust proxy: 1`).
- **Strict CORS & Helmet:** Origin validation restricts credentialed requests to configured Vercel/localhost origins with `helmet` headers enabled.
- **SSRF Protection:** `validateGitHubRepoUrl` blocks non-HTTPS schemes, non-`github.com` hosts, query strings, fragments, and path traversal (`..`).

---

## Current Limitations & Roadmap

- **Current Ecosystem Scope:** Active dependency & AST rules target the Node.js / JavaScript / TypeScript ecosystem (`package.json`). Repositories using Python (`requirements.txt` / `pyproject.toml`), Go (`go.mod`), Java (`pom.xml` / `build.gradle`), or Rust (`Cargo.toml`) return a structured **"Coming Soon"** status.
- **Roadmap:**
  - [ ] Full dependency & deployment rule support for Python, Go, Java, and Rust.
  - [ ] Automated GitHub Pull Request creation from generated `.patch` fix plans.
  - [ ] Webhook notifications for newly disclosed CISA KEV advisories.

---

## Team Contributions

- **Aditya** ([@Aditya4453](https://github.com/Aditya4453)) — Full-stack architecture, 4-stage dependency risk analyzer (OSV, CISA KEV, FIRST EPSS, e18e), 5-stage AST Deployment Readiness Predictor & Inspected Files reporting, Project CRUD + Search/Filter/Pagination, Universal GitHub ingestion, and Render + Vercel production hardening.
- **Samriddhi** ([@justsamridhi](https://github.com/justsamridhi)) — Two-role RBAC governance, Admin Console (`/admin`), idempotent demo user seeding, PackageCache telemetry & Force Fresh Scan controls, and global HTTP 429 rate-limit interception.
- **Dhriti** ([@dhriti-gupta-06](https://github.com/dhriti-gupta-06)) — Project UI workflows, Mongoose database layer & connection hardening, security middleware verification, and end-to-end QA testing.

---

## License

Developed as part of the CS1237 course project. All rights reserved by the contributors.
