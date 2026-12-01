# DriftLogg

> **Software Supply Chain Dependency Risk Intelligence & Deployment Preflight Platform**  
> *CS1237 Full Stack Application Development — Semester Project*

DriftLogg is an automated engineering preflight platform built on the MERN stack. Before developers push or deploy to production, DriftLogg analyzes software manifests (`package.json`, `package-lock.json`) and full repository source trees to detect security vulnerabilities (OSV, CISA KEV, FIRST EPSS), abandoned dependencies, and cloud deployment failure traps (hardcoded ports/`localhost`, Linux case-sensitivity mismatches, leaked `.env` secrets, and missing health checks).

---

## Live Deployment & Test Credentials

| Resource | Live URL | Purpose |
| :--- | :--- | :--- |
| **Live Frontend (Vercel)** | [https://driftlogg-gold.vercel.app/](https://driftlogg-gold.vercel.app/) | React 19 + TypeScript SPA Dashboard |
| **Live Backend API (Render)** | [https://driftlogg-e6yc.onrender.com/](https://driftlogg-e6yc.onrender.com/) | Node.js + Express 5 REST API |
| **API Health Check** | [https://driftlogg-e6yc.onrender.com/api/health](https://driftlogg-e6yc.onrender.com/api/health) | Live backend & MongoDB Atlas status probe |
| **Interactive API Docs (Swagger)** | [https://driftlogg-e6yc.onrender.com/api-docs](https://driftlogg-e6yc.onrender.com/api-docs) | OpenAPI 3.0.3 endpoint explorer & tester |

> [!NOTE]
> Render's free tier may take ~30–50 seconds to wake on the first cold request. Visit `/api/health` if the initial login takes a moment to respond.

### Demo Login Credentials (All Roles)

Both evaluation accounts are idempotently seeded on server startup (`server/src/scripts/seedDemoUsers.js`):

| Role | Email | Password | Permissions & Scope |
| :--- | :--- | :--- | :--- |
| **Standard User (`user`)** | `user@driftlogg.dev` | `User@1234` | Workspace project CRUD, 4-stage dependency risk scans, 5-stage deployment checks, personal GitHub PAT vault, `.md` / `.patch` exports |
| **Super Admin (`admin`)** | `admin@driftlogg.dev` | `Admin@1234` | All standard user capabilities plus `/admin` Governance Console, cross-workspace telemetry, user role management, and `PackageCache` purge |

---

## Table of Contents

- [Live Deployment & Test Credentials](#live-deployment--test-credentials)
- [Team Members & Contributions](#team-members--contributions)
- [Problem Statement & Core MERN Design](#problem-statement--core-mern-design)
- [Tech Stack](#tech-stack)
- [Advanced Features](#advanced-features)
- [System Architecture Diagram](#system-architecture-diagram)
- [Database Schema & ER Diagram](#database-schema--er-diagram)
- [Project Directory Structure](#project-directory-structure)
- [Local Setup & Environment Variables](#local-setup--environment-variables)
- [Running Automated Tests](#running-automated-tests)
- [API Endpoints Reference](#api-endpoints-reference)
- [Security Practices](#security-practices)

---

## Team Members & Contributions

| Team Member | Role & Focus Area | Key Tasks Completed | How It Was Implemented |
| :--- | :--- | :--- | :--- |
| **Aditya Modani**<br>([@Aditya4453](https://github.com/Aditya4453)) | **Core Analysis Engines, Full CRUD & Cloud Deployment** | • Hardened the 5-stage AST Deployment Readiness engine and added "Coming Soon" multi-ecosystem detection.<br>• Built full Project CRUD (Create, Edit, Cascade Delete) with search, risk filtering, and pagination.<br>• Resolved the standalone `package.json` deployment check edge case and built the Phase 1 & Phase 2 File Coverage panel.<br>• Managed branch merges and live cloud deployment. | • Used `@babel/parser` with strict `typeof === 'string'` AST guards in `deploy.code.stage.js` and tree manifest inspection (`requirements.txt`, `go.mod`, `pom.xml`, `Cargo.toml`) via `ecosystem.js` across `ingest.stage.js` and `deploy.ingest.stage.js`.<br>• Added `PATCH` and cascading `DELETE` endpoints in `project.routes.js` wired to `ProjectDirectory.tsx` search, verdict filter, pagination, and `ProjectCrudModals.tsx`.<br>• Enforced a `400 SOURCE_CODE_REQUIRED` backend guard when `repositoryUrl` is absent in `deployment.controller.js` and structured `inspectedFiles` metadata in `deploy.report.stage.js`.<br>• Deployed `/client` to Vercel, `/server` to Render, and database to MongoDB Atlas with cross-origin `httpOnly` cookie & CORS configuration. |
| **Samriddhi Gupta**<br>([@justsamridhi](https://github.com/justsamridhi)) | **RBAC Security, Admin Governance & Telemetry UI** | • Implemented two-role Role-Based Access Control (`user` vs. `admin`) and demo evaluation accounts.<br>• Built the Admin Governance API and protected `/admin` dashboard.<br>• Made Caching (`hit` vs. `miss` + invalidation) and Rate Limiting (`HTTP 429`) visibly demonstrable in the UI. | • Enforced `role` enums in `User.js`, added `requireAdmin` middleware (`403 Forbidden`), and created `seedDemoUsers.js`.<br>• Built `/api/admin/*` routes using MongoDB aggregation pipelines (`$group`, `$count`) in `stats.service.js` for workspace analytics, role toggles, and `DELETE /api/admin/cache` invalidation, paired with `AdminDashboard.tsx`.<br>• Added `PackageCache` hit/miss badges + "Force Fresh Scan" controls in `ProjectDetailView.tsx` and intercepted `HTTP 429` responses in `apiClient.ts` to render live rate-limit alert banners. |
| **Dhriti Gupta**<br>([@dhriti-gupta-06](https://github.com/dhriti-gupta-06)) | **Interactive API Docs, GitHub PAT Integration & Exports** | • Built interactive OpenAPI / Swagger API documentation at `/api-docs`.<br>• Added Personal GitHub Access Token (`PAT`) support in User Settings for private repository scans.<br>• Implemented one-click Markdown audit report (`.md`) and Git patch (`.patch`) downloads.<br>• Maintained repository hygiene (`.env.example` templates and `/docs` structure). | • Configured OpenAPI 3.0.3 schemas in `server/src/config/swagger.js` and mounted `swagger-ui-express` at `/api-docs` with Helmet CSP compatibility.<br>• Added encrypted `githubToken` (`select: false`) to `User.js` using `crypto.js`, wired masked save/clear endpoints in `SettingsPage.tsx`, and injected user tokens into `scan.runner.js` and `deployment.runner.js`.<br>• Created `client/src/utils/exportReport.ts` to compile scan metrics into `.md` reports and merge `fixPlan` unified diffs into `git apply`-ready `.patch` bundles. |

---

## Problem Statement & Core MERN Design

Modern applications depend on hundreds of open-source npm packages and cloud configuration files (`render.yaml`, `vercel.json`, `Dockerfile`, `.env`). Existing developer workflows suffer from two major gaps:
1. Raw `package.json` / `npm audit` output lacks context on **active exploitation** (CISA KEV / EPSS) and **maintainer abandonment** or lightweight replacements.
2. Code that passes locally on Windows/macOS frequently crashes during cloud deployment due to **Linux case-sensitivity mismatches**, **hardcoded `localhost` URLs**, **fixed ports (`app.listen(3000)`)**, or **exposed secrets**.

**DriftLogg** solves this end-to-end across all core MERN requirements:
- **React 19 SPA (`/client`):** Protected authenticated views, reusable components (`AppShell`, `DonutChart`, `RiskBadge`, `EvidenceDrawer`, `ProjectCrudModals`), client-side form validation, loading/empty/error states (including `"Repository Source Required"` and `"Coming Soon"` language handling), and responsive desktop/tablet/mobile layouts.
- **Node.js + Express 5 API (`/server`):** Modular `routes → controllers → services → models → middleware → config` architecture with centralized `errorHandler`, Express validation, and strict status codes.
- **MongoDB + Mongoose (`9` related collections):** Full CRUD (`GET`, `POST`, `PATCH`, `DELETE` with cascade cleanup), schema validation, partial/compound/TTL indexes, plus live search, risk-verdict filtering, and pagination in the Projects Directory.
- **Auth & Security:** `bcryptjs` password hashing, `httpOnly` + `Secure` + `SameSite=None` JWT cookies, two-role RBAC (`user` & `admin`), `helmet` security headers, and strict origin-whitelisted CORS.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.7 (strict mode), Vite 8, Tailwind CSS v4, Axios (`withCredentials: true`) |
| **Backend** | Node.js (`>=20.19.0`), Express 5, Mongoose 9, `@babel/parser`, `semver`, `p-limit` |
| **Database** | MongoDB Atlas (`driftlogg` database across 9 Mongoose collections) |
| **Security & Auth** | JWT (`jsonwebtoken`), `bcryptjs`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit`, Node `crypto` (AES-256-GCM) |
| **API Docs & Testing** | Swagger UI (`swagger-ui-express`), Node Test Runner (`node --test`), Supertest, MongoDB Memory Server |
| **Hosting & CI** | Vercel (`client/`), Render (`server/` via `render.yaml`), MongoDB Atlas |

---

## Advanced Features

Beyond standard MERN CRUD, DriftLogg integrates **7 non-MERN / advanced engineering capabilities**, each solving a real operational bottleneck:

### 1. Caching with MongoDB TTL & Cache-Bypass Telemetry (`PackageCache`)
- **What it does:** Caches npm registry, release cadence, and deps.dev metadata per `packageName@version` in MongoDB with an automatic **24-hour TTL index** (`expiresAt`), tracks `cacheStats.hits` vs. `cacheStats.misses` on every scan, and lets engineers force a live re-fetch via **Force Fresh Scan (Bypass Cache)**.
- **Why it was needed:** Dependency trees often contain 50–250+ transitive packages. Without caching, repeated scans waste external API calls, increase scan latency from milliseconds to tens of seconds, and hit upstream rate limits.
- **How it was implemented:** `server/src/models/PackageCache.js` defines `{ cacheKey, data, expiresAt }` with `packageCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })`. `enrich.stage.js` checks cache entries before calling npm/deps.dev (unless `bypassCache: true` is passed) and returns exact hit/miss counts rendered on the UI badge and Admin Console.

### 2. Rate Limiting & Global HTTP 429 UI Alerting
- **What it does:** Throttles sensitive authentication (`/api/auth/login`, `/api/auth/register`) and scan trigger endpoints (`/api/projects/:id/scans`, `/deployment-scan`) per IP, returning standard HTTP `429 Too Many Requests` JSON responses with `Retry-After` headers.
- **Why it was needed:** Prevents credential-stuffing brute-force attacks and protects GitHub/OSV/npm upstreams from scan-flood abuse on a public deployment.
- **How it was implemented:** Configured `express-rate-limit` limiters (`authLimiter`, `scanLimiter`) in `server/src/middleware/security.js` behind `app.set('trust proxy', 1)` for Render. On the frontend, `client/src/services/apiClient.ts` intercepts `429` responses and broadcasts a custom `driftlogg:rate-limit` event that displays a dismissible global alert banner in `App.tsx`.

### 3. Background Jobs & Real-Time Execution Trace Streaming
- **What it does:** Executes both the 4-stage Dependency Risk Analyzer (`scan.runner.js`) and 5-stage AST Deployment Predictor (`deployment.runner.js`) asynchronously in the background while persisting structured stage-by-stage logs (`runner`, `ingest`, `security`, `enrich`, `scoring`, `persist`) to MongoDB.
- **Why it was needed:** Querying GitHub Trees, batch OSV APIs, CISA KEV feeds, EPSS scores, and parsing dozens of files into ASTs can take several seconds. Blocking HTTP requests would cause Render timeouts and frozen UIs.
- **How it was implemented:** Trigger endpoints immediately create a `queued` MongoDB scan record (`HTTP 201`), schedule background work via `setImmediate` with isolated `try/catch` error handling, and stream log batches via `createScanLogger(scanId)` while the frontend polls `GET /api/scans/:id` and `GET /api/deployment-scans/:id` to render a live 4-stage orbital visualizer and execution trace panel.

### 4. Static AST Code Analysis & Deployment Readiness Engine (`@babel/parser`)
- **What it does:** Pins a Git commit SHA, builds an immutable case-preserved `RepoSnapshot`, parses `.js/.jsx/.ts/.tsx` files with `@babel/parser`, detects cross-platform deploy blockers (Linux import case mismatches, `app.listen(3000)` instead of `process.env.PORT`, `localhost` API URLs in frontend bundles, CORS `origin: '*'` with `credentials: true`, committed `.env` files, missing `render.yaml` health routes), generates unified `.patch` diffs, and outputs an **Inspected Files & Coverage (Phase 1 & Phase 2)** audit breakdown.
- **Why it was needed:** Dependency health alone doesn't prevent failed deployments. Static AST verification catches real configuration and runtime bugs *before* pushing to Render or Vercel.
- **How it was implemented:** Modular 5-stage pipeline in `server/src/deploy/` (`ingest → parallel config + code AST → boot → gated scoring + report`). Repositories using unsupported ecosystems (Python, Go, Java, Rust) cleanly return a structured **"Coming Soon"** status via `server/src/utils/ecosystem.js`.

### 5. Interactive API Documentation (Swagger / OpenAPI 3.0.3)
- **What it does:** Serves full interactive REST documentation for all Health, Auth, Project, Scan, Deployment Scan, and Admin endpoints at [`/api-docs`](https://driftlogg-e6yc.onrender.com/api-docs) and raw JSON spec at `/api-docs.json`.
- **Why it was needed:** Enables frontend developers, QA testers, and project evaluators to inspect request/response schemas and execute authenticated cookie-based requests directly from the browser.
- **How it was implemented:** Hand-authored OpenAPI 3.0.3 specification in `server/src/config/swagger.js` mounted via `swagger-ui-express` in `server/src/app.js`.

### 6. Automated Unit & Integration Testing (`node --test` + Supertest + `mongodb-memory-server`)
- **What it does:** Runs **128 automated tests across 53 suites** covering authentication, cookie security, RBAC governance, CORS preflight, database indexes, universal GitHub URL SSRF guards, OSV/KEV/EPSS scoring, AST deployment rules, and end-to-end scan lifecycles.
- **Why it was needed:** Guarantees refactoring safety and verifies security/scoring invariants deterministically without touching production MongoDB Atlas data.
- **How it was implemented:** Isolated ephemeral MongoDB instances (`mongodb-memory-server`) paired with `supertest` HTTP assertions in `server/tests/`.

### 7. Data Visualisation Dashboard & Encrypted Personal GitHub PAT Vault
- **What it does:** Displays real-time MongoDB aggregation metrics (risk distribution charts, Admin Governance analytics, cache hit/miss ratios, scan quotas) in the React dashboard, and allows users to store an **AES-256-GCM encrypted** personal GitHub PAT (`SettingsPage`) to raise GitHub API limits from 60 to 5,000 req/hr.
- **Why it was implemented:** Gives teams executive visibility into supply-chain exposure while securely supporting private repositories and high-frequency scans without exposing plaintext API keys in database records or API responses.
- **How it was implemented:** MongoDB `.aggregate()` pipelines in `server/src/services/stats.service.js`, custom SVG `DonutChart` components on the frontend, and authenticated encryption in `server/src/utils/crypto.js` (`select: false` on `User.githubToken`).

---

## System Architecture Diagram

```mermaid
flowchart TD
    subgraph Client ["Frontend Client on Vercel (driftlogg-gold.vercel.app)"]
        UI["React 19 + TypeScript UI (Directory, Detail View, Scan Workbench, Admin)"]
        ApiClient["Axios Client (withCredentials: true, 429 Event Interceptor)"]
        UI --> ApiClient
    end

    subgraph Server ["Backend API on Render (driftlogg-e6yc.onrender.com)"]
        Middleware["Express 5 Middleware (CORS, Helmet, trust proxy, Rate Limiter, JWT Auth, RBAC)"]
        Swagger["Swagger UI (/api-docs)"]
        DepRunner["Background Dependency Pipeline (Ingest -> OSV/KEV/EPSS -> Enrich -> Score)"]
        DeployRunner["Background AST Deployment Predictor (Snapshot -> Config & Code AST -> Boot -> Report)"]
        Middleware --> DepRunner
        Middleware --> DeployRunner
        Middleware --> Swagger
    end

    subgraph Persistence ["Database & External Intelligence"]
        MongoDB[("MongoDB Atlas (driftlogg — 9 Collections + TTL Cache)")]
        GitHubAPI["GitHub REST & Git Trees API"]
        ThreatFeeds["OSV API, CISA KEV Feed, FIRST EPSS, npm Registry, deps.dev"]
        DepRunner <--> ThreatFeeds
        DepRunner <--> GitHubAPI
        DeployRunner <--> GitHubAPI
        Server <--> MongoDB
    end

    ApiClient <== "HTTPS REST + httpOnly SameSite=None JWT Cookie" ==> Middleware
```

---

## Database Schema & ER Diagram

DriftLogg models **9 MongoDB collections** with Mongoose schema validation, compound unique indexes, `immutable: true` audit protection on `RiskReport`, and automatic TTL expiration on `PackageCache`:

```mermaid
erDiagram
    USERS ||--o{ WORKSPACES : "owns"
    USERS ||--o{ MEMBERSHIPS : "holds"
    WORKSPACES ||--o{ MEMBERSHIPS : "contains"
    WORKSPACES ||--o{ PROJECTS : "scopes"
    USERS ||--o{ PROJECTS : "creates"
    USERS ||--o{ SCANS : "triggers"
    USERS ||--o{ DEPLOYMENT_SCANS : "triggers"

    PROJECTS ||--o{ SCANS : "dependency scan history"
    PROJECTS ||--o{ DEPENDENCIES : "tracks"
    PROJECTS ||--o{ RISK_REPORTS : "aggregates"
    PROJECTS ||--o{ DEPLOYMENT_SCANS : "preflight checks"

    SCANS ||--o{ DEPENDENCIES : "extracts"
    SCANS ||--o{ RISK_REPORTS : "generates"
    DEPENDENCIES ||--|| RISK_REPORTS : "evaluated in"

    USERS {
        ObjectId _id PK
        string name
        string email UK
        string password "bcrypt hash"
        string role "user | admin"
        boolean isActive
        string timezone
        string githubToken "AES-256-GCM encrypted (select:false)"
    }

    WORKSPACES {
        ObjectId _id PK
        string name
        string slug UK
        ObjectId owner FK
        boolean isPersonal
    }

    MEMBERSHIPS {
        ObjectId _id PK
        ObjectId workspace FK
        ObjectId user FK
        string role "team_admin | developer"
        string status "active | removed"
    }

    PROJECTS {
        ObjectId _id PK
        ObjectId user FK
        ObjectId workspace FK
        string name
        string sourceType "github_repo | package_json"
        string repositoryUrl
        string status "pending | analyzing | completed | failed"
        ObjectId latestScan FK
        object summary
        boolean isArchived
    }

    SCANS {
        ObjectId _id PK
        ObjectId project FK
        ObjectId triggeredBy FK
        number scanNumber "unique per project"
        string status "queued | processing | completed | failed"
        string verdict "ready | review | blocked"
        number overallScore
        object cacheStats "hits, misses"
        boolean bypassCache
        array logs
    }

    DEPENDENCIES {
        ObjectId _id PK
        ObjectId project FK
        ObjectId scan FK
        string name
        string version
        string dependencyType
    }

    RISK_REPORTS {
        ObjectId _id PK "IMMUTABLE"
        ObjectId scan FK
        ObjectId dependency FK
        ObjectId project FK
        string packageName
        string riskLevel "low | medium | high"
        number riskScore
        array reasons
        object replacement
    }

    DEPLOYMENT_SCANS {
        ObjectId _id PK
        ObjectId projectId FK
        ObjectId triggeredBy FK
        string target "auto | render | vercel | docker"
        string status "queued | processing | completed | failed"
        string verdict "ready | needs-fixes | will-fail"
        number score
        array findings
        object fixPlan
        object inspectedFiles
        object unsupportedEcosystem
    }

    PACKAGE_CACHE {
        ObjectId _id PK
        string cacheKey UK "pkg@version"
        mixed data
        date expiresAt "TTL index (24h)"
    }
```

---

## Project Directory Structure

```
driftlogg/
├── client/                             # React 19 + TypeScript + Vite Frontend (Vercel rootDir)
│   ├── public/                         # Static assets & favicon
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/                 # DonutChart, Icon, Logo, RiskBadge
│   │   │   ├── layout/                 # AppShell, Sidebar, Topbar, PublicHeader/Footer
│   │   │   └── overlays/               # EvidenceDrawer, ScanModal, ProjectCrudModals
│   │   ├── features/                   # Route views (projects, dashboard, scan, admin, activity, settings, profile)
│   │   ├── services/                   # Typed Axios API clients & 429 event interceptor
│   │   ├── types/                      # Domain TypeScript interfaces
│   │   ├── utils/                      # Audit Markdown & Git .patch exporters
│   │   ├── App.tsx                     # Root state orchestrator & protected views
│   │   └── main.tsx
│   ├── .env.example                    # Frontend env variables template (no secrets)
│   ├── package.json
│   ├── tsconfig.json
│   ├── vercel.json                     # Vercel SPA rewrite rules
│   └── vite.config.ts
├── server/                             # Node.js + Express 5 Backend (Render rootDir)
│   ├── scripts/                        # db-check.js, db-demo.js
│   ├── src/
│   │   ├── config/                     # db.js, env.js, swagger.js (OpenAPI 3.0.3)
│   │   ├── controllers/                # auth.controller.js, deployment.controller.js
│   │   ├── deploy/                     # 5-stage AST Deployment Readiness Predictor & platform rules
│   │   ├── middleware/                 # auth.js, database.js, security.js (SSRF + rate limits)
│   │   ├── models/                     # 9 Mongoose schemas + shared schemas
│   │   ├── routes/                     # REST endpoints (health, auth, projects, scans, deployment, admin)
│   │   ├── scripts/                    # seedDemoUsers.js
│   │   ├── services/                   # Business logic, 4-stage dependency analyzer, runners, stats
│   │   ├── utils/                      # crypto.js, ecosystem.js, errors.js, token.js
│   │   ├── app.js                      # Express factory (trust proxy -> CORS -> Helmet -> Routes)
│   │   └── server.js                   # Entrypoint, DB init, demo user seed, graceful shutdown
│   ├── tests/                          # 53 automated test suites (128 unit & integration tests)
│   ├── .env.example                    # Backend env variables template (no secrets)
│   └── package.json
├── docs/                               # Architecture, Swagger, technical specs & presentation slides
├── .gitignore                          # Excludes node_modules, dist, and all .env files
├── package.json                        # Root helper scripts
└── render.yaml                         # Render web service blueprint
```

---

## Local Setup & Environment Variables

### Prerequisites
- **Node.js:** `>=20.19.0`
- **npm:** `>=10.0.0`
- **Database:** [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster (or local MongoDB `^7.0+`)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Aditya4453/Driftlogg.git
cd Driftlogg

npm --prefix client install
npm --prefix server install
```

### 2. Configure Environment Variables

Never commit real `.env` files to GitHub. Copy the provided `.env.example` templates:

```bash
# Backend environment template -> server/.env
cp server/.env.example server/.env

# Frontend environment template -> client/.env
cp client/.env.example client/.env
```

**Required `server/.env` variables** (see [server/.env.example](file:///d:/_3rd%20Year/DriftLogg%20Dependency%20Risk%20Dashboard/server/.env.example)):
- `MONGO_URI`: MongoDB Atlas or local connection string
- `PORT`: Backend API port (default `5000`)
- `CLIENT_URL`: Allowed CORS origin(s), e.g. `http://localhost:5173`
- `JWT_SECRET`: Cryptographic secret for signing `httpOnly` JWT cookies
- `NODE_ENV`: `development` or `production`
- `GITHUB_TOKEN_ENCRYPTION_KEY`: 32-byte hex key for AES-256-GCM encryption of user PATs
- `GITHUB_TOKEN` *(optional)*: Server fallback GitHub PAT

**Required `client/.env` variable** (see [client/.env.example](file:///d:/_3rd%20Year/DriftLogg%20Dependency%20Risk%20Dashboard/client/.env.example)):
- `VITE_API_URL`: Backend base API URL (defaults to `http://localhost:5000/api`)

### 3. Run Locally
```bash
# Terminal 1: Start Express API (http://localhost:5000) & seed demo accounts
npm --prefix server run dev

# Terminal 2: Start Vite React Client (http://localhost:5173)
npm --prefix client run dev -- --port 5173
```

---

## Running Automated Tests

The backend suite runs **128 tests across 53 suites** against an isolated in-memory MongoDB server (`mongodb-memory-server`), and the frontend verifies strict TypeScript compilation and Vite bundling:

```bash
# Backend unit & API integration tests
npm --prefix server test

# Frontend TypeScript check & production build
npx tsc --project client --noEmit
npm --prefix client run build
```

---

## API Endpoints Reference

Full interactive schemas and request/response payloads are available at **[https://driftlogg-e6yc.onrender.com/api-docs](https://driftlogg-e6yc.onrender.com/api-docs)**.

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server & MongoDB connectivity status |
| `POST` | `/api/auth/register` | Public (rate-limited) | Register account & issue `httpOnly` JWT cookie |
| `POST` | `/api/auth/login` | Public (rate-limited) | Authenticate user & issue `httpOnly` JWT cookie |
| `POST` | `/api/auth/logout` | Authenticated | Clear session cookie |
| `GET` | `/api/auth/me` | Authenticated | Get active authenticated user |
| `GET` | `/api/auth/summary` | Authenticated | Workspace & monthly scan quota summary |
| `PATCH` | `/api/auth/profile` | Authenticated | Update name & timezone |
| `PUT` / `DELETE` | `/api/auth/github-token` | Authenticated | Save or remove AES-256-GCM encrypted GitHub PAT |
| `GET` / `POST` | `/api/projects` | Authenticated | List or create monitored projects |
| `GET` / `PATCH` / `DELETE` | `/api/projects/:id` | Owner / Team Admin | Fetch, rename/re-link repo, or cascade-delete project |
| `POST` | `/api/projects/:id/scans` | Authenticated (rate-limited) | Start 4-stage dependency scan (`bypassCache` supported) |
| `GET` | `/api/scans/:id` | Authenticated | Poll scan progress, `cacheStats`, and logs |
| `GET` | `/api/projects/:id/report` | Authenticated | Retrieve immutable dependency risk reports |
| `POST` | `/api/projects/:id/deployment-scan` | Authenticated (rate-limited) | Start 5-stage AST deployment check (`400 SOURCE_CODE_REQUIRED` if no repo URL) |
| `GET` | `/api/deployment-scans/:id` | Authenticated | Poll deployment findings, `inspectedFiles`, and `.patch` fix plan |
| `GET` / `PATCH` / `DELETE` | `/api/admin/*` | Super Admin (`admin`) | Global stats aggregations, user role governance, & `PackageCache` purge |

---

## Security Practices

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
