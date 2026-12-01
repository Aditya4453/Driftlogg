# DriftLogg Backend & Database Viva Preparation Guide (`database.md`)

> **Purpose of this document:** A complete, self-contained study and viva-preparation guide for the entire `server/` directory of **DriftLogg**. Every architecture explanation, file breakdown, Mongoose schema, relationship, API endpoint, query example, and viva answer in this guide is verified directly against the actual source code in `server/`.

---

## Documentation vs. Actual Code: Important Note Before Your Viva

If your professor opens [`server/README.md`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/README.md) alongside the codebase, **know this discrepancy immediately** so you are never caught off guard:

| Topic | What `server/README.md` says (older handover snapshot) | What is **actually implemented** in `server/` right now |
|---|---|---|
| **Models** | Mentions 5 handover models + `Workspace` + `Membership` (7 models) | **9 models** in `src/models/`: `User`, `Workspace`, `Membership`, `Project`, `Scan`, `Dependency`, `RiskReport`, **`PackageCache`**, and **`DeploymentScan`** |
| **Routes** | Section 11 & 15 say project, scan, and admin routes are *"Not built yet"* | **6 route files** are built and mounted in `src/app.js`: `health.routes.js`, `auth.routes.js`, `project.routes.js`, `scan.routes.js`, `deployment.routes.js`, and `admin.routes.js` |
| **Auth endpoints** | Lists 4 endpoints (`/register`, `/login`, `/logout`, `/me`) | **6 endpoints** in `auth.routes.js`: also includes `GET /api/auth/summary` and `PATCH /api/auth/profile` |
| **Analysis pipelines** | Only mentions database storage for scans | Two full multi-stage pipelines exist: the **4-stage Dependency Risk Analyzer** (`src/services/analyzer/`) and the **5-stage Deployment Error Pipeline** (`src/deploy/`) |
| **Rate limiting & security** | Not mentioned | `express-rate-limit` (`authLimiter`, `scanLimiter`), GitHub URL SSRF validation (`validateGitHubRepoUrl`), and manifest size validation (`validatePackagePayload`) are implemented in `src/middleware/security.js` |
| **Tests** | States *"50 automated tests"* across 5 files | **11 test files** with **112 tests across 46 suites** (`npm test` verified: 112 passed, 0 failed) |
| **Partially exposed services** | Claims services are ready for future routes | Some service functions (`workspace.service.js` CRUD/member management, `project.service.js`'s `updateProject`/`archiveProject`, `report.service.js`'s `getScanReports`/`getPackageRiskHistory`/`getProjectRiskTrend`, `user.service.js`'s `setUserRole`/`deactivateUser`, `stats.service.js`'s `listAllWorkspaces`) are implemented and unit-tested, **but do not yet have HTTP routes** mounted in `src/routes/`. |

---

# PART 1: Understand the Actual Project Architecture

## 1.1 What the Backend Does in DriftLogg

DriftLogg is a **dependency risk and deployment-readiness analysis platform** for JavaScript/Node.js projects. The backend (`server/`) is responsible for:

1. **User Accounts & Authentication:** Registering users, hashing passwords with `bcryptjs`, verifying logins, and issuing signed **JWTs stored in `httpOnly` cookies**.
2. **Multi-Tenant Workspace & Role Management:** Organizing projects into personal and team workspaces with three permission tiers (**Developer**, **Team Admin**, and **Super Admin**).
3. **Project Management:** Storing target Node.js projects (either an uploaded `package.json`/`package-lock.json` or a validated `https://github.com/owner/repo` URL).
4. **Asynchronous 4-Stage Dependency Risk Analysis (`src/services/analyzer/`):**
   - Stage 1 (`ingest.stage.js`): Parses `package.json` + lockfile (or fetches them from GitHub).
   - Stage 2 (`security.stage.js`): Queries OSV.dev, CISA KEV, and FIRST.org EPSS for CVEs, malware (`MAL-*`), and exploit likelihood.
   - Stage 3 (`enrich.stage.js`): Queries the npm registry, `deps.dev` (OpenSSF Scorecard), and `module-replacements` (e18e), caching results for 6 hours in MongoDB (`PackageCache`).
   - Stage 4 (`scoring.stage.js`): Produces deterministic, evidence-backed risk scores (`0–100`), risk levels (`low`/`medium`/`high`), and an overall release verdict (`ready`/`review`/`blocked`), persisted as immutable `RiskReport` documents.
5. **Asynchronous 5-Stage Deployment Error Pipeline (`src/deploy/`):**
   - Statically inspects a repository's config, secrets, AST code patterns (Render/Vercel/Docker traps), and boot/health setup, storing findings, unified diff fix plans, and streaming logs in `DeploymentScan`.
6. **Admin Analytics:** Computing platform-wide counts and aggregates (`GET /api/admin/stats`, `/users`, `/projects`) for Super Admins.

## 1.2 Role of the Server in the Overall MERN Architecture

DriftLogg uses the **MERN** stack (with Vite + TypeScript on the React frontend):

- **M — MongoDB (Atlas or Local):** Stores all persistent documents (`users`, `workspaces`, `memberships`, `projects`, `scans`, `dependencies`, `riskreports`, `packagecaches`, `deploymentscans`).
- **E — Express.js (v5.3.0):** Handles HTTP routing, middleware (CORS, JSON parsing, cookie parsing, rate limiting, auth, DB health guard, centralized error handling).
- **R — React (Vite + TypeScript in root `src/`):** Renders the UI (`OverviewDashboard`, `ProjectDirectory`, `ScanPage`, `AdminDashboard`, etc.) and calls the backend over HTTP via Axios (`src/services/apiClient.ts`).
- **N — Node.js (>=20.19.0, ES Modules):** Executes the Express server, background `setImmediate` scan runners, AST parsers (`@babel/parser`), and outbound `fetch` calls to external security/package APIs.

**Why the React frontend cannot talk to MongoDB directly:**
1. **Security:** Putting `MONGO_URI` in browser JavaScript would expose your database username and password to anyone opening DevTools.
2. **Authorization:** The browser cannot be trusted to enforce workspace isolation or role checks (`requireAuth`, `requireAdmin`, `access.service.js`).
3. **External API Aggregation & Caching:** The backend acts as a controlled proxy/orchestrator to GitHub, OSV, CISA KEV, EPSS, npm, and `deps.dev` with rate limiting and MongoDB caching.

## 1.3 How the Frontend Communicates with the Backend

In the React frontend ([`src/services/apiClient.ts`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/src/services/apiClient.ts)), all API calls go through a single configured Axios instance:

```ts
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api"

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
  timeout: 10000,
})
```

- **Protocol & Format:** HTTP/HTTPS with JSON request and response bodies (`Content-Type: application/json`).
- **Cookie Transport:** `withCredentials: true` (enforced by a request interceptor too) tells the browser to accept `Set-Cookie` headers from `http://localhost:5000` and automatically attach the `token` cookie on every future request from `http://localhost:5173`.
- **Service Wrappers:** Frontend services (`auth.service.ts`, `project.service.ts`, `scan.service.ts`, `deployment.service.ts`, `admin.service.ts`) call endpoints like `/auth/login`, `/projects`, `/projects/:id/scans`, `/scans/:id`, `/projects/:id/deployment-scan`, `/admin/stats`.
- **Polling Pattern for Long Scans:** Because dependency and deployment scans run asynchronously in the background, `POST /api/projects/:projectId/scans` immediately returns HTTP `201` with `{ status: "queued", _id: ... }`, and the frontend polls `GET /api/scans/:scanId` (or `GET /api/deployment-scans/:scanId`) until `status` becomes `"completed"` or `"failed"`.

## 1.4 How the Backend Communicates with MongoDB

- On startup (`src/server.js` -> `src/config/db.js`), the backend loads `MONGO_URI` from `server/.env` via `dotenv`, optionally overrides DNS servers (`DNS_SERVERS`), and calls `mongoose.connect(uri, { dbName, serverSelectionTimeoutMS, autoIndex: false })`.
- Mongoose maintains a **connection pool** over TCP/TLS to MongoDB Atlas (or local `mongod`).
- Next, `initializeDatabase()` ensures all 9 collections exist (`model.init()`) and creates declared indexes non-destructively (`model.createIndexes()`).
- At runtime, controllers/routes delegate to services (`src/services/*.js`), which invoke Mongoose Model methods (`User.findOne`, `Project.create`, `Scan.findById`, `RiskReport.insertMany`, etc.).

## 1.5 How Requests Travel Through the Backend & How Auth Fits In

Every HTTP request enters the Express pipeline defined in [`src/app.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/app.js):

1. **`cors(...)`:** Checks `Origin` against `env.clientUrl` and sets `Access-Control-Allow-Credentials: true`.
2. **`express.json({ limit: "1mb" })`:** Parses JSON bodies into `req.body` (rejecting malformed JSON with an error caught by `errorHandler`).
3. **`cookieParser()`:** Parses the `Cookie` header into `req.cookies` so `req.cookies.token` is readable.
4. **Auth Rate Limiter (`authLimiter`):** Applied specifically to `/api/auth/login` and `/api/auth/register` (max 20 requests / 15 min per IP, skipped in `NODE_ENV=test` unless `TEST_RATE_LIMIT=true`).
5. **Base Routes:**
   - `/api/health` -> `health.routes.js` (checks `isDatabaseConnected()` and runs `db.admin().ping()`).
   - `/api/auth` -> `auth.routes.js` (per-route `requireDatabase` on all except `/logout`, plus `requireAuth` on `/me`, `/summary`, `/profile`).
6. **Global DB Guard (`app.use("/api", requireDatabase)`):** Any route below this line immediately fails with HTTP `503` if `mongoose.connection.readyState !== 1`.
7. **Protected Feature Routes:**
   - `/api/projects` -> `project.routes.js` (`router.use(requireAuth)`).
   - `/api` -> `scan.routes.js` (`router.use(requireAuth)`), `deployment.routes.js` (`router.use(requireAuth)`).
   - `/api/admin` -> `admin.routes.js` (`router.use(requireAuth, requireAdmin)`).
8. **Route-level Guards:** `validateObjectIds(...)`, `scanLimiter`, `validatePackagePayload`.
9. **Business & Access Layer (`src/services/`):** Services call `access.service.js` (`assertCanViewProject`, `assertCanManageProject`, `assertSuperAdmin`, etc.) before touching data.
10. **404 Fallback & Centralized `errorHandler`:** Unmatched `/api/*` paths return `404 { message: "Route not found" }`. Any error passed to `next(err)` or thrown inside an Express 5 async handler goes to `errorHandler` in `src/middleware/database.js`.

> **Important Note on Controllers vs. Inline Route Handlers:** Only authentication uses a separate controller file (`src/controllers/auth.controller.js`). The newer feature routes (`project.routes.js`, `scan.routes.js`, `deployment.routes.js`, `admin.routes.js`) handle `req`/`res` directly inside the route file and delegate business logic straight to `src/services/`.

## 1.6 Backend Architecture Diagram (Actual Implementation)

```mermaid
flowchart LR
    FE["React Frontend<br/>(Axios apiClient, withCredentials: true)"] -->|HTTP + Cookie 'token'| CORS["1. cors()"]
    CORS --> JSON["2. express.json(1mb)<br/>& cookieParser()"]
    JSON --> RL["3. authLimiter<br/>(/auth/login, /auth/register)"]
    RL --> Health["GET /api/health"]
    RL --> AuthR["/api/auth/*<br/>(auth.routes -> auth.controller)"]
    RL --> DBGuard["4. requireDatabase<br/>(503 if readyState !== 1)"]

    DBGuard --> ProjR["/api/projects<br/>(project.routes.js)"]
    DBGuard --> ScanR["/api/projects/:id/scans<br/>/api/scans/:id<br/>(scan.routes.js)"]
    DBGuard --> DepR["/api/projects/:id/deployment-scan<br/>/api/deployment-scans/:id<br/>(deployment.routes.js)"]
    DBGuard --> AdminR["/api/admin/*<br/>(admin.routes.js)"]

    AuthR -->|requireAuth| MW["Middleware:<br/>requireAuth / requireAdmin<br/>validateObjectIds / scanLimiter"]
    ProjR --> MW
    ScanR --> MW
    DepR --> MW
    AdminR --> MW

    MW --> Services["Services Layer<br/>(user, workspace, project, scan,<br/>report, stats, access.service)"]
    ScanR -->|setImmediate| ScanRunner["scan.runner.js<br/>-> 4-Stage Analyzer<br/>(OSV, KEV, EPSS, npm, deps.dev)"]
    DepR -->|setImmediate| DepRunner["deployment.runner.js<br/>-> 5-Stage Deploy Pipeline<br/>(Babel AST, Render/Vercel/Docker)"]

    Services --> Models["Mongoose Models (9)<br/>User, Workspace, Membership,<br/>Project, Scan, Dependency,<br/>RiskReport, PackageCache, DeploymentScan"]
    ScanRunner --> Models
    DepRunner --> Models
    Models <-->|Mongoose Connection Pool| Mongo[("MongoDB<br/>(Atlas or Local)")]

    Services -.->|Errors| ErrH["errorHandler<br/>(AppError, ValidationError, CastError, 11000, 500)"]
```

## 1.7 Complete Lifecycle of a Real API Request (`POST /api/projects/:projectId/scans`)

Let's trace what happens step-by-step when the frontend clicks **"Run Scan"** and calls `scanService.startAnalysis(projectId, { sourceType: "package_json", packageJson })`:

1. **Frontend (`src/services/scan.service.ts`):** Axios sends `POST http://localhost:5000/api/projects/65e2.../scans` with JSON payload and automatically includes the browser's `token` cookie (`withCredentials: true`).
2. **`cors` (`src/app.js`):** Verifies the `Origin` header matches `CLIENT_URL` (`http://localhost:5173`) and attaches CORS response headers.
3. **`express.json` & `cookieParser` (`src/app.js`):** Parses the JSON body into `req.body` and parses `Cookie: token=eyJ...` into `req.cookies.token`.
4. **`requireDatabase` (`src/middleware/database.js`):** Checks `mongoose.connection.readyState === 1`. If disconnected, immediately stops with `503`.
5. **`requireAuth` (`src/middleware/auth.js`):**
   - Reads `req.cookies.token`.
   - Calls `verifyToken(token)` (`jsonwebtoken.verify` with `getJwtSecret()`).
   - Queries `User.findById(decoded.id).select("-password")`.
   - Confirms `user` exists and `user.isActive !== false`. Attaches `req.user = user`.
6. **Route Matching (`src/routes/scan.routes.js`):** Matches `POST /projects/:projectId/scans`.
   - `validateObjectIds("projectId")` checks `mongoose.isValidObjectId(req.params.projectId)` (returns `400` if malformed).
   - `scanLimiter` checks that this `req.user._id` has made fewer than 15 scan requests in the last 15 minutes.
   - `validatePackagePayload` ensures `packageJson <= 200 KB` and `packageLockJson <= 5 MB`.
7. **Route Handler `triggerScan` (`src/routes/scan.routes.js`):**
   - Normalizes `sourceType` (`"upload"` -> `"package_json"`).
   - Calls `getProjectForUser(req.user, req.params.projectId)` -> loads `Project` from MongoDB and calls `assertCanViewProject(req.user, project)` (checks Super Admin, project owner, or active `Membership` in `project.workspace`).
   - Calls `startScan(req.user, req.params.projectId, ...)`:
     - Extracts dependency rows via `extractDependencies(packageJson)`.
     - Finds the highest existing `scanNumber` for this project, creates a new `Scan` document (`status: "queued"`, `scanNumber: last + 1`) with a 5-attempt retry loop against parallel `11000` duplicate-key collisions.
     - Updates `Project.status` to `"analyzing"`.
     - Calls `saveDependencies(scan._id, dependencyRows)` using `Dependency.bulkWrite(..., { ordered: false })` with `$setOnInsert` upserts.
   - Fires `executeScanInBackground(scan._id, project, req.body)` (non-blocking via `setImmediate`).
   - Immediately sends HTTP **`201 Created`** with the queued `Scan` JSON to the frontend.
8. **Background Execution (`src/services/scan.runner.js`):**
   - Transitions `Scan` to `"processing"` (`markScanProcessing`).
   - Logs progress via `scan.logger.js` (`Scan.findByIdAndUpdate(scanId, { $push: { logs: { $each: batch } } })`).
   - Runs the 4-stage `runDependencyAnalysis(input, logger)` (checking/updating `PackageCache` in Stage 3).
   - Calls `completeScan(scanId, results)` -> inserts immutable `RiskReport` documents (`RiskReport.insertMany`), computes `summary`, `verdict`, `overallScore`, saves `Scan` as `"completed"`, and updates `Project.latestScan`, `lastScannedAt`, `summary`, and `status` (`refreshProjectSnapshot`).
   - Meanwhile, the frontend polls `GET /api/scans/:scanId` and displays the finished scan and `GET /api/projects/:projectId/report`.

---

# PART 2: Every File Inside the `server/` Folder

> **Excluded files note:**
> - `server/node_modules/`: Third-party npm dependencies (excluded because it is generated package code, not project source).
> - `server/package-lock.json`: Auto-generated npm dependency lockfile (89 KB, not hand-written logic).
> - `server/.env`: Intentionally **never read or printed** in this guide to protect private credentials (`MONGO_URI`, `JWT_SECRET`, etc.). Its schema is documented via `.env.example` and `src/config/env.js`.

---

## 2.1 Root-Level Server Files

### 1. `server/package.json`
- **What it does:** Defines project metadata (`"type": "module"` for ES Modules), Node engine requirement (`>=20.19.0`), npm scripts (`start`, `dev`, `test`, `db:check`, `db:demo`, `db:demo:remove`), runtime dependencies, and dev dependencies.
- **Why we need it:** Tells Node.js to treat `.js` files as ESM (`import`/`export`), declares all packages (`express` v5, `mongoose` v9, `jsonwebtoken`, `bcryptjs`, `cors`, `cookie-parser`, `dotenv`, `express-rate-limit`, `@babel/parser`, `p-limit`, `semver`, `module-replacements`), and wires test/DB CLI commands.
- **Important scripts:**
  - `"start": "node src/server.js"`
  - `"dev": "nodemon src/server.js"`
  - `"test": "node --test --test-concurrency=1 tests/*.test.js"` (sequential concurrency `1` avoids spinning up 11 MongoDB Memory Server instances simultaneously).
  - `"db:check"`, `"db:demo"`, `"db:demo:remove"`
- **If missing:** `npm install`, `npm start`, `npm test`, and ES module `import` syntax would all fail immediately.

### 2. `server/.env.example`
- **What it does:** A safe-to-commit template listing required and optional environment variables (`MONGO_URI`, `PORT`, `CLIENT_URL`, `JWT_SECRET`, `NODE_ENV`) with placeholder values (`USERNAME:PASSWORD@CLUSTER`).
- **Why we need it:** Lets developers create `server/.env` without committing real credentials to Git.
- **Interaction:** `src/config/db.js` explicitly checks for placeholder strings copied verbatim from `.env.example` (`PLACEHOLDER_PATTERN`) and gives an error if the developer forgot to replace them.
- **If missing:** Developers wouldn't know which environment variables the server expects (though runtime still works if `.env` is configured).

### 3. `server/README.md`
- **What it does:** Developer documentation written during the Auth & Database handover phase.
- **Why we need it:** Documents setup instructions, handover contracts, and design rationale.
- **Important note:** As noted at the top of this guide, `server/README.md` has not been updated since Phases 1–4 and the Deployment Pipeline were added, so it under-reports the number of models, routes, and tests.

---

## 2.2 Entry Point & Express App (`server/src/`)

### 4. `server/src/server.js`
- **What it does:** The **bootstrapping entry point** that validates production secrets, connects to MongoDB, attaches Mongoose connection event listeners, starts the HTTP server, and handles graceful shutdown on `SIGINT`/`SIGTERM`.
- **Why we need it:** Separates *process startup & network binding* (`server.js`) from *Express app construction* (`app.js`), so Supertest can test `createApp()` in isolation without binding a real TCP port or running `process.exit(1)`.
- **Imports:** `mongoose`, `{ env, getJwtSecret }` from `./config/env.js`, `{ connectDatabase, connectionHint, disconnectDatabase }` from `./config/db.js`, `{ createApp }` from `./app.js`.
- **Exports:** Nothing (executes `start()` directly when run).
- **Important functions & variables:**
  - `start()`:
    1. Calls `getJwtSecret()` — exits with code `1` if `NODE_ENV=production` and `JWT_SECRET` is empty.
    2. Calls `await connectDatabase()` — logs DB name/host or prints `connectionHint(error)` and exits with `1`.
    3. Registers `mongoose.connection.on("disconnected", ...)` and `on("reconnected", ...)`.
    4. Calls `createApp().listen(env.port, ...)`.
    5. Defines `shutdown(signal)`: closes HTTP server (`server.close()`), removes the `"disconnected"` listener (so graceful shutdown doesn't log a false "retrying..." warning), calls `await disconnectDatabase()`, and exits with `0`.
  - `process.on("SIGINT", shutdown)` and `process.on("SIGTERM", shutdown)`.
- **If missing:** There would be no `npm start` entry point; the API would never connect to MongoDB or listen on `PORT`.

### 5. `server/src/app.js`
- **What it does:** Builds and returns the configured Express application instance via `createApp()`.
- **Why we need it:** Centralizes global middleware order, route mounting, 404 handling, and error handling in one testable factory function.
- **Imports:** `express`, `cors`, `cookieParser`, `env`, all 6 route modules (`healthRoutes`, `authRoutes`, `projectRoutes`, `scanRoutes`, `deploymentRoutes`, `adminRoutes`), `{ errorHandler, requireDatabase }`, `{ authLimiter }`.
- **Exports:** `export function createApp()`
- **Key middleware & mount order:**
  1. `cors({ origin: env.clientUrl.split(",").map(o => o.trim()), credentials: true, methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], allowedHeaders: ["Content-Type", "Authorization"] })`
  2. `express.json({ limit: "1mb" })`
  3. `cookieParser()`
  4. `app.use("/api/auth/login", authLimiter)` and `app.use("/api/auth/register", authLimiter)`
  5. `app.use("/api/health", healthRoutes)` and `app.use("/api/auth", authRoutes)`
  6. `app.use("/api", requireDatabase)` — **DB guard before feature routes**
  7. `app.use("/api/projects", projectRoutes)`, `app.use("/api", scanRoutes)`, `app.use("/api", deploymentRoutes)`, `app.use("/api/admin", adminRoutes)`
  8. `app.use("/api", (_req, res) => res.status(404).json({ message: "Route not found" }))`
  9. `app.use(errorHandler)`
- **If missing:** Express would have no routes, no CORS, no JSON/cookie parsing, and no error handling.

---

## 2.3 Configuration (`server/src/config/`)

### 6. `server/src/config/env.js`
- **What it does:** Loads `server/.env` reliably regardless of current working directory, normalizes environment variables into `env`, defines defaults, and enforces production `JWT_SECRET` rules.
- **Why we need it:** Prevents common bugs where running `node server/src/server.js` from the repo root fails to find `server/.env`, and prevents production deployments from silently using a public fallback JWT secret.
- **Imports:** `node:path`, `node:url` (`fileURLToPath`), `dotenv`.
- **Exports:** `DEFAULT_DB_NAME` (`"driftlogg"`), `DEV_JWT_SECRET` (`"driftlogg_secret_key_123"`), `env`, `isProduction`, `getJwtSecret`.
- **Important code logic:**
  - Resolves `serverRoot` relative to `import.meta.url` (`"../.."` from `src/config/env.js`), then calls `dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true })`.
  - `env` object exposes `nodeEnv`, `port` (default `5000`), `mongoUri`, `mongoDbName`, `dnsServers` (comma-split array), and `clientUrl` (checks `CLIENT_URL`, then `CLIENT_ORIGIN`, else `"http://localhost:5173"`).
  - `getJwtSecret()`: returns trimmed `process.env.JWT_SECRET`; throws `"JWT_SECRET must be set in production"` if empty when `NODE_ENV === "production"`; otherwise returns `DEV_JWT_SECRET`.
- **If missing:** `.env` would never load, `PORT`/`MONGO_URI`/`CLIENT_URL` would be `undefined`, and JWT signing/verification would fail.

### 7. `server/src/config/db.js`
- **What it does:** Manages the Mongoose connection lifecycle (`connectDatabase`, `disconnectDatabase`, `isDatabaseConnected`), DNS server override, database initialization (`initializeDatabase`), URI parsing/redaction (`getDbNameFromUri`, `redactUri`), and Atlas error translation (`connectionHint`).
- **Why we need it:** Centralizes all MongoDB connection safety checks, non-destructive collection/index creation, and developer-friendly diagnostics.
- **Imports:** `mongoose`, `{ DEFAULT_DB_NAME, env }` from `./env.js`, `{ models }` from `../models/index.js`, `node:dns`.
- **Exports:** `getDbNameFromUri`, `redactUri`, `connectionHint`, `initializeDatabase`, `connectDatabase`, `disconnectDatabase`, `isDatabaseConnected`.
- **Important functions & variables:**
  - `mongoose.set("strictQuery", true)` — ignores query filter fields not defined in schemas.
  - `if (env.dnsServers?.length) dns.setServers(env.dnsServers)` — fixes `querySrv ENOTFOUND` issues on restricted local networks/ISPs when using `mongodb+srv://` Atlas URIs.
  - `PLACEHOLDER_PATTERN` — detects unedited `.env.example` placeholders.
  - `INDEX_CONFLICT_CODES = new Set([85, 86])` — MongoDB codes for index option/name conflicts.
  - `initializeDatabase()`: loops over all 9 `models`, calls `await model.init()` (creates collection) and `await model.createIndexes()` (creates missing indexes without dropping existing ones, catching codes `85`/`86` as warnings).
  - `connectDatabase(uri = env.mongoUri, options = {})`: validates `uri`, determines `dbName` (`options.dbName || env.mongoDbName || getDbNameFromUri(uri) || DEFAULT_DB_NAME`), calls `mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 10000, autoIndex: false })`, calls `await initializeDatabase()`, and returns `mongoose.connection`.
  - `isDatabaseConnected()`: returns `mongoose.connection.readyState === 1`.
- **If missing:** The backend could not connect to MongoDB, create indexes, or detect database availability.

---

## 2.4 Controllers (`server/src/controllers/`)

### 8. `server/src/controllers/auth.controller.js`
- **What it does:** HTTP controller functions for all 6 `/api/auth/*` endpoints: `register`, `login`, `logout`, `me`, `summary`, and `updateProfile`.
- **Why we need it:** Keeps HTTP request/response handling (reading `req.body`, validating presence, setting/clearing cookies, returning HTTP status codes) separate from database/password business logic in `user.service.js`.
- **Imports:** `{ getUserSummary, registerUser, updateUserProfile, verifyCredentials }` from `../services/user.service.js`, `{ clearTokenCookie, sendTokenCookie }` from `../utils/token.js`.
- **Exports:** `register`, `login`, `logout`, `me`, `summary`, `updateProfile`.
- **Important functions:**
  - `register`: checks `name`, `email`, `password` -> `400` if missing; calls `registerUser(...)`; calls `sendTokenCookie(res, user)`; returns `201` with `user` (serialized without `password`).
  - `login`: calls `verifyCredentials(email, password)`; returns `401` `"Invalid email or password"` if null; sets cookie via `sendTokenCookie`; returns `200` with `user`.
  - `logout`: calls `clearTokenCookie(res)`; returns `200` `{ message: "Logged out successfully" }`.
  - `me`: returns `200` with `req.user` (already loaded by `requireAuth`).
  - `summary`: calls `getUserSummary(req.user)` and returns `200` with live stats.
  - `updateProfile`: calls `updateUserProfile(req.user._id, req.body || {})` and returns `200` with updated user.
- **If missing:** `auth.routes.js` would have no handlers for registration, login, logout, session restore, profile updates, or dashboard summary.

---

## 2.5 Middleware (`server/src/middleware/`)

### 9. `server/src/middleware/auth.js`
- **What it does:** Authentication (`requireAuth`) and Super Admin authorization (`requireAdmin`) Express middleware.
- **Why we need it:** Protects private routes so unauthenticated requests receive `401` and non-admin users attempting admin routes receive `403`.
- **Imports:** `{ User }` from `../models/index.js`, `{ verifyToken }` from `../utils/token.js`.
- **Exports:** `requireAuth`, `requireAdmin`.
- **How it works:**
  - `requireAuth`: reads `req.cookies?.token` -> if missing returns `401`; calls `verifyToken(token)`; queries `User.findById(decoded.id).select("-password")`; if `!user || user.isActive === false` returns `401`; sets `req.user = user`; calls `next()`. Any JWT error in `try/catch` returns `401 "Invalid or expired token."`.
  - `requireAdmin`: checks `!req.user || req.user.role !== "admin"` -> returns `403`, else `next()`.
- **If missing:** Every protected endpoint (projects, scans, deployments, admin) would be publicly exposed with `req.user === undefined`.

### 10. `server/src/middleware/database.js`
- **What it does:** Provides `requireDatabase` (503 guard), `validateObjectIds` (400 guard for `:projectId` / `:scanId`), and `errorHandler` (global Express error-to-HTTP mapper).
- **Why we need it:** Prevents Mongoose queries from buffering/hanging when MongoDB is down, rejects malformed IDs before hitting MongoDB, and ensures internal database errors or stack traces never leak to clients.
- **Imports:** `mongoose`, `{ isDatabaseConnected }` from `../config/db.js`, `{ AppError }` from `../utils/errors.js`.
- **Exports:** `requireDatabase`, `validateObjectIds`, `errorHandler`.
- **How `errorHandler` maps errors:**
  - `AppError` -> `error.status` + `{ message: error.message }`
  - `mongoose.Error.ValidationError` -> `400` + `{ message: "Validation failed", errors: [...] }`
  - `mongoose.Error.CastError` -> `400` + `{ message: "Invalid value for <path>" }`
  - `error.code === 11000` (Mongo duplicate key) -> `409` + `{ message: "A record with these values already exists" }`
  - `error.type === "entity.parse.failed"` (bad JSON) -> `400` + `{ message: "Request body is not valid JSON" }`
  - Anything else -> logs to server `console.error` and returns `500` `{ message: "Internal server error" }`.
- **If missing:** Requests during DB outages would hang/crash, invalid ObjectIds would trigger `CastError` 500s, and unhandled errors would expose stack traces.

### 11. `server/src/middleware/security.js`
- **What it does:** Implements API rate limiting (`authLimiter`, `scanLimiter`), strict GitHub URL validation/SSRF prevention (`validateGitHubRepoUrl`), and manifest upload size limits (`validatePackagePayload`).
- **Why we need it:** Protects against brute-force login/registration attacks, scan quota/API abuse, SSRF attacks via crafted repository URLs, and oversized JSON payloads.
- **Imports:** `{ rateLimit }` from `express-rate-limit`, `{ AppError }` from `../utils/errors.js`.
- **Exports:** `MAX_PACKAGE_JSON_BYTES` (`200 * 1024`), `MAX_PACKAGE_LOCK_BYTES` (`5 * 1024 * 1024`), `authLimiter`, `scanLimiter`, `validateGitHubRepoUrl`, `validatePackagePayload`.
- **Important details:**
  - `authLimiter`: 20 requests per 15 min per IP. Skipped when `NODE_ENV === "test"` unless `TEST_RATE_LIMIT === "true"`.
  - `scanLimiter`: 15 scans per 15 min keyed by `req.user._id` (or `req.ip` fallback).
  - `validateGitHubRepoUrl(url)`: allows ONLY `https:`, hostname `github.com`, no query/hash (`?`, `#`), no credentials, no path traversal (`..`, `.`), valid `owner/repo` plus optional `/tree/<branch>/<subpath>` or `/blob/<branch>/<subpath>/package.json`. Returns `{ owner, repo, branch, subpath }` or `false`.
  - `validatePackagePayload`: checks byte length of `packageJson` (<= 200 KB) and `packageLockJson` (<= 5 MB).
- **If missing:** Attackers could brute-force logins, spam expensive external API scans, inject non-GitHub URLs (SSRF), or upload multi-megabyte lockfiles.

---

## 2.6 Routes (`server/src/routes/`)

### 12. `server/src/routes/health.routes.js`
- **What it does:** Exposes `GET /api/health` to report server and MongoDB connectivity without leaking hostnames, credentials, or DB names.
- **Imports:** `Router`, `mongoose`, `isDatabaseConnected`.
- **Exports:** Default Express `router`.
- **Behavior:** If `isDatabaseConnected()` is true, runs `await mongoose.connection.db.admin().ping()`. Returns `200 { status: "ok", database: "connected" }` on success, or `503 { status: "degraded", database: "disconnected" | "unreachable" }`.
- **If missing:** Load balancers, monitoring tools, and `health.test.js` could not verify live DB health.

### 13. `server/src/routes/auth.routes.js`
- **What it does:** Maps `/api/auth/*` routes to `auth.controller.js` with `requireDatabase` and `requireAuth` middleware.
- **Routes:** `POST /register`, `POST /login`, `POST /logout` (works even if DB is down), `GET /me`, `GET /summary`, `PATCH /profile`.
- **If missing:** Users could not register, log in, log out, or manage their profile.

### 14. `server/src/routes/project.routes.js`
- **What it does:** Maps `/api/projects/*` routes for listing, creating, retrieving, and deleting projects. All routes require `requireAuth`.
- **Imports:** `Router`, `requireAuth`, `validateObjectIds`, `validateGitHubRepoUrl`, `{ createProject, deleteProject, getProjectForUser, listProjectsForUser }` from `project.service.js`, `AppError`.
- **Important behavior:** Normalizes `sourceType` aliases (`"github"` -> `"github_repo"`, `"upload"` -> `"package_json"`), validates `repositoryUrl` via `validateGitHubRepoUrl` for GitHub projects, and calls `validateObjectIds("projectId")` on `:projectId` routes.
- **If missing:** Users could not create, view, or delete projects via HTTP.

### 15. `server/src/routes/scan.routes.js`
- **What it does:** Maps dependency scan endpoints mounted at `/api`: `POST /projects/:projectId/analyze`, `POST /projects/:projectId/scans`, `GET /projects/:projectId/scans`, `GET /scans/:scanId`, and `GET /projects/:projectId/report`.
- **Imports:** `Router`, `requireAuth`, `validateObjectIds`, `scanLimiter`, `validatePackagePayload`, `scan.service.js`, `project.service.js`, `report.service.js`, `executeScanInBackground`.
- **Important behavior:** `triggerScan` creates the `Scan` synchronously (`startScan`), triggers `executeScanInBackground(scan._id, project, req.body)` asynchronously, and immediately returns `201` with the queued `Scan`.
- **If missing:** Dependency scanning, scan polling, and risk report retrieval would be unavailable via HTTP.

### 16. `server/src/routes/deployment.routes.js`
- **What it does:** Maps deployment readiness scan endpoints mounted at `/api`: `POST /projects/:projectId/deployment-scan`, `GET /deployment-scans/:scanId`, and `GET /projects/:projectId/deployment-report`.
- **Imports:** `Router`, `requireAuth`, `validateObjectIds`, `scanLimiter`, `getProjectForUser`, `DeploymentScan`, `executeDeploymentScanInBackground`, `notFound`.
- **Important behavior:** Note that unlike `scan.routes.js` (which calls `scan.service.js`), `deployment.routes.js` queries `DeploymentScan` directly (`.create`, `.findById`, `.findOne`) while using `getProjectForUser()` for authorization!
- **If missing:** The 5-stage deployment error predictor could not be triggered or polled from the frontend.

### 17. `server/src/routes/admin.routes.js`
- **What it does:** Maps Super Admin endpoints mounted at `/api/admin`: `GET /stats`, `GET /users`, `GET /projects`.
- **Middleware:** `router.use(requireAuth, requireAdmin)` enforces both valid JWT authentication and `role === "admin"`.
- **Imports:** `stats.service.js` (`getSystemStats`, `listAllProjects`), `user.service.js` (`listUsers`).
- **If missing:** The Admin Dashboard in React (`admin.service.ts`) would receive 404s.

---

## 2.7 Models (`server/src/models/`)

*(Detailed field-by-field breakdown is in **PART 4**; here is the file-level summary.)*

| File | What it does & exports | Why it exists |
|---|---|---|
| [`src/models/index.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/index.js) | Re-exports all 9 models + `models` array | Central barrel file; `db.js` loops over `models` to initialize collections & indexes |
| [`src/models/shared.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/shared.js) | Exports `RISK_LEVELS`, `SOURCE_TYPES`, `riskSummarySchema` (`_id: false`) | Avoids duplicating risk-summary subdocument schema between `Project` and `Scan` |
| [`src/models/User.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/User.js) | Exports `User`, `USER_ROLES`, `BCRYPT_ROUNDS` | Stores user credentials (bcrypt), global role, profile (`timezone`), JSON password redaction |
| [`src/models/Workspace.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Workspace.js) | Exports `Workspace` | Represents personal or team containers for projects |
| [`src/models/Membership.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Membership.js) | Exports `Membership`, `MEMBERSHIP_ROLES`, `MEMBERSHIP_STATUSES` | Join collection linking Users <-> Workspaces with per-team roles (`team_admin`/`developer`) |
| [`src/models/Project.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Project.js) | Exports `Project`, `PROJECT_STATUSES` | Stores monitored repos/manifests, virtual UI fields (`source`, `detail`, `deps`, `high`, `medium`, `low`), and latest snapshot |
| [`src/models/Scan.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Scan.js) | Exports `Scan`, `SCAN_STATUSES` | Tracks every dependency scan execution, sequential `scanNumber`, `summary`, `verdict`, `logs[]` |
| [`src/models/Dependency.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Dependency.js) | Exports `Dependency`, `DEPENDENCY_TYPES` | Stores per-scan package snapshot (`name`, `version`, `dependencyType`, `rawData`) |
| [`src/models/RiskReport.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/RiskReport.js) | Exports `RiskReport` | Immutable historical risk evaluation per dependency per scan (`immutable: true` + pre-update hooks) |
| [`src/models/PackageCache.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/PackageCache.js) | Exports `PackageCache` | 6-hour MongoDB TTL cache (`expiresAt` with `expireAfterSeconds: 0`) for npm & `deps.dev` enrichment |
| [`src/models/DeploymentScan.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/DeploymentScan.js) | Exports `DeploymentScan`, `DEPLOYMENT_STATUSES`, `DEPLOYMENT_VERDICTS` | Stores 5-stage deployment readiness scan state, `findings`, `fixPlan`, and `logs[]` |

---

## 2.8 Services (`server/src/services/`)

### 18. `server/src/services/index.js`
- **What it does:** Re-exports everything from `access.service.js`, `user.service.js`, `workspace.service.js`, `project.service.js`, `scan.service.js`, `scan.runner.js`, `scan.logger.js`, `report.service.js`, `stats.service.js`, and `analyzer/index.js`. (Note: `deployment.runner.js` is imported directly by `deployment.routes.js`, not re-exported here.)
- **If missing:** `scripts/db-demo.js` and `tests/services.test.js` (which do `import * as db from "../src/services/index.js"`) would break.

### 19. `server/src/services/access.service.js`
- **What it does:** Centralizes Role-Based Access Control (RBAC) and workspace isolation checks across Developer, Team Admin, and Super Admin.
- **Exports:** `isSuperAdmin`, `getActiveMembership`, `isTeamAdmin`, `canViewWorkspace`, `canManageWorkspace`, `canViewProject`, `canManageProject`, `assertCanViewWorkspace`, `assertCanManageWorkspace`, `assertCanViewProject`, `assertCanManageProject`, `assertSuperAdmin`.
- **How permissions work:**
  - `isSuperAdmin(user)`: `user?.role === "admin"`.
  - `getActiveMembership(userId, workspaceId)`: queries `Membership.findOne({ user, workspace, status: "active" })`.
  - `canViewProject`: true if Super Admin OR `project.user` matches `user` OR active member of `project.workspace`.
  - `canManageProject`: true if Super Admin OR `project.user` matches `user` OR `team_admin` of `project.workspace`.
  - All `assert*` helpers throw `403 Forbidden` via `forbidden(...)`.
- **If missing:** Any logged-in user could view, scan, or delete any other user's projects.

### 20. `server/src/services/user.service.js`
- **What it does:** Handles user registration (`registerUser` — creates `User` + personal `Workspace` with rollback cleanup if workspace creation fails), credential verification (`verifyCredentials` — checks `isActive: true`, compares bcrypt hash, updates `lastLoginAt`), profile updates (`updateUserProfile`), user account summary (`getUserSummary` — counts projects, scans, monthly scans vs limit `25`, and `risksResolved` across consecutive completed scans), and admin user helpers (`listUsers`, `setUserRole`, `deactivateUser`).
- **If missing:** Auth, registration, personal workspace auto-provisioning, and user dashboard summary would not exist.

### 21. `server/src/services/workspace.service.js`
- **What it does:** Workspace lifecycle and team membership management: `createWorkspace` (generates unique slug with 5-attempt race retry, creates owner's `team_admin` `Membership`, rolls back workspace if membership fails), `getPersonalWorkspace`, `listUserWorkspaces`, `listMembers`, `addMember` (upserts/reactivates membership, blocks adding to personal workspaces), `updateMemberRole`, and `removeMember` (soft-deletes by setting `status = "removed"`, prevents removing workspace owner or the last `team_admin`).
- **If missing:** Users wouldn't get personal workspaces on registration, and team/membership functionality wouldn't work.

### 22. `server/src/services/project.service.js`
- **What it does:** Project CRUD and isolation: `createProject` (defaults to personal workspace if `workspaceId` omitted, maps duplicate name `11000` to `409`), `listProjectsForUser` (Super Admin sees all non-archived; others see own projects + projects in workspaces where they have an active `Membership`), `getProjectForUser`, `updateProject`, `archiveProject` (soft delete `isArchived: true`), and `deleteProject` (cascading manual delete across `RiskReport`, `Dependency`, `Scan`, and `Project`).
- **If missing:** Projects could not be created, scoped to workspaces, or cleanly deleted.

### 23. `server/src/services/scan.service.js`
- **What it does:** Full database lifecycle of dependency scans: `extractDependencies` (parses `package.json` dependency groups), `startScan` (assigns sequential `scanNumber` with 5-attempt duplicate retry, sets project status `"analyzing"`, saves initial dependencies), `markScanProcessing`, `saveDependencies` (validates every row then executes `Dependency.bulkWrite` with `$setOnInsert` upsert), `completeScan` (creates missing `Dependency` rows, inserts `RiskReport` documents with partial-failure rollback, calculates `summary`, `verdict`, `overallScore`, calls `refreshProjectSnapshot`), `failScan` (preserves prior completed snapshot if one exists), `getScanForUser`, `listProjectScans`.
- **If missing:** Scans could not be queued, numbered safely under concurrency, persisted, or summarized on `Project`.

### 24. `server/src/services/scan.runner.js`
- **What it does:** Exports `executeScanInBackground(scanId, project, payload = {})` which defers execution via `setImmediate`, verifies `mongoose.connection.readyState === 1`, transitions the scan to `"processing"`, invokes the 4-stage `runDependencyAnalysis(input, logger)`, and calls `completeScan` (or `failScan` on error), flushing logs in `finally`.
- **Why `setImmediate` + `readyState` checks:** Returns `201` immediately to the client without blocking the HTTP response, and safely aborts if a test disconnects MongoDB while a background task is finishing.
- **If missing:** `POST /api/projects/:projectId/scans` would queue scans that never execute.

### 25. `server/src/services/scan.logger.js`
- **What it does:** Exports `createScanLogger(scanId)` which formats `[Scan:<shortId>][<stage>]` console logs, redacts sensitive metadata keys (`token`, `authorization`, `auth`, `secret`, `password`, `cookie`, `key`, `github_token`), and buffers/flushes log entries into `Scan.logs` via `Scan.findByIdAndUpdate(..., { $push: { logs: { $each: batch } } }, { timestamps: false })`.
- **If missing:** Live execution logs would not be streamed into MongoDB for frontend polling.

### 26. `server/src/services/report.service.js`
- **What it does:** Read-only reporting queries with project/scan authorization: `getScanReports` (sorted by `riskScore: -1, packageName: 1`), `getLatestProjectReport` (finds newest completed scan and returns its `RiskReport`s), `getPackageRiskHistory` (tracks one package across scans with `.populate("scan", "scanNumber completedAt")`), `getProjectRiskTrend` (returns `scanNumber`, `completedAt`, `summary` for trend charts).
- **If missing:** Dashboard risk tables and historical trend queries would not work.

### 27. `server/src/services/stats.service.js`
- **What it does:** Super Admin analytics (`assertSuperAdmin`): `getSystemStats` (runs 4 `countDocuments()` queries + `Project.aggregate` summing `$summary.high` in `Promise.all`), `listAllProjects` (with `.populate("workspace")` and `.populate("user")`), and `listAllWorkspaces` (with `.populate("owner")`).
- **If missing:** `/api/admin/stats` and `/api/admin/projects` could not compute global platform metrics.

### 28. `server/src/services/deployment.runner.js`
- **What it does:** Exports `executeDeploymentScanInBackground(deploymentScanId, project, options = {})` which executes the 5-stage deployment pipeline via `setImmediate`, batches trace logs (every 5 lines) into `DeploymentScan.logs`, prepares input from `options.files`, `project.repositoryUrl` (validated via `validateGitHubRepoUrl`), or `project.packageJson`, runs `runDeploymentErrorPipeline`, and saves `score`, `verdict`, `coverage`, `findings`, `fixPlan`, or `errorMessage` back to `DeploymentScan`.
- **If missing:** Deployment readiness scans would stay `"queued"` forever.

---

## 2.9 Dependency Analyzer Pipeline (`server/src/services/analyzer/`)

| File | Exports | What it does & DB interaction |
|---|---|---|
| [`analyzer/index.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/analyzer/index.js) | `runDependencyAnalysis` + stage re-exports | Orchestrates Stages 1 -> 2 -> 3 -> 4 sequentially and merges `sourcesUnavailable`. |
| [`analyzer/ingest.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/analyzer/ingest.stage.js) | `ingestManifest` | Parses uploaded `package.json` + `package-lock.json` (v1/v2/v3) or fetches them from GitHub REST API (uses optional `GITHUB_TOKEN`), capping transitive packages at `250`. Pure compute/HTTP (no DB). |
| [`analyzer/security.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/analyzer/security.stage.js) | `analyzeSecurity`, `_resetCisaCacheForTesting` | Queries `api.osv.dev` batch/vuln endpoints, CISA KEV catalog (12h in-memory cache), and `api.first.org` EPSS scores. Pure HTTP/compute (no DB). |
| [`analyzer/enrich.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/analyzer/enrich.stage.js) | `enrichDependencies` | **Uses `PackageCache` model!** Checks `PackageCache.findOne({ cacheKey })` (`npm:<name>@<version>`); on cache miss, fetches npm registry + `deps.dev` (`pLimit(10)`) + e18e `module-replacements`, calculates `libyears`, and upserts `PackageCache.updateOne` with a **6-hour TTL**. |
| [`analyzer/scoring.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/analyzer/scoring.stage.js) | `scoreDependencies`, `RULE_VERSION` (`"2026.11.1"`) | Pure deterministic scoring engine (+95 malware, +75 KEV, +50/+30 CVEs, +45 deprecated/archived, +20 libyears >= 2, +15 scorecard < 4, +20 unpinned, +15 install script; capped at 100) and generates `verdict` + `suggestion`. |

---

## 2.10 Deployment Error Pipeline (`server/src/deploy/`)

*(Note: None of the files in `src/deploy/` import Mongoose directly; `deployment.runner.js` passes inputs into this pure Node.js pipeline and persists results to `DeploymentScan`.)*

| File | Exports / Purpose |
|---|---|
| [`src/deploy/index.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/index.js) | Exports `runDeploymentErrorPipeline(input, options)` and re-exports stages/helpers. Runs Stage 1 -> Stages 2 & 3 in `Promise.all` -> Stage 4 -> Stage 5. |
| [`src/deploy/deploy.pipeline.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/deploy.pipeline.js) | Thin barrel re-export (`export * from "./index.js"`). |
| [`src/deploy/findings.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/findings.js) | Defines frozen constants (`SEVERITIES`, `CONFIDENCES`, `STAGES`, `PLATFORMS`) and helpers `createFinding`, `createUnifiedDiff`, `formatTraceLine`, `sortFindings`. |
| [`src/deploy/repo-snapshot.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/repo-snapshot.js) | Defines immutable `RepoSnapshot` class with exact case-preserved tree lookup (`hasFile`, `findCaseMismatch`), shared `@babel/parser` AST cache (`getAST`), and JSON cache (`getJSON`). |
| [`src/deploy/deploy.ingest.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/deploy.ingest.stage.js) | Stage 1: `runIngestStage`, `discoverServices`. Fetches GitHub tree/files (skipping binaries/`node_modules`, max 300 KB/file, `pLimit(8)`), detects `appShape` & `packageManager`, builds `RepoSnapshot`. |
| [`src/deploy/deploy.config.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/deploy.config.stage.js) | Stage 2: `runConfigStage`. Checks committed `.env`, secret leaks, client-prefix env exposure (`VITE_`, `NEXT_PUBLIC_`, `REACT_APP_`), `.env.example` parity, `engines.node`, and calls `runPlatformRules`. |
| [`src/deploy/deploy.code.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/deploy.code.stage.js) | Stage 3: `runCodeStage`. AST-based checks for case-sensitive relative imports, hardcoded ports / `localhost` binding in `listen()`, `http://localhost` in production, CORS `*` + `credentials: true`, ephemeral disk writes. |
| [`src/deploy/deploy.boot.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/deploy.boot.stage.js) | Stage 4: `runBootStage`. Traces entry files, verifies health check routes vs `render.yaml` `healthCheckPath`, ORM migrations, and managed DB SSL/pooling checks. |
| [`src/deploy/deploy.scoring.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/deploy.scoring.stage.js) | Stage 5: `runScoringStage`. Applies gated scoring (confirmed blocker caps score at 40 & forces `will-fail`) and generates grouped `fixPlan` with unified diffs. |
| [`src/deploy/rules/index.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/rules/index.js) | Exports `runPlatformRules(snapshot)` which dispatches to Render, Vercel, and Docker rules. |
| `src/deploy/rules/render.rules.js` & `render.js` | Exports `checkRenderRules(snapshot)` (e.g., `healthCheckPath` leading slash, `render.yaml` checks); `render.js` re-exports `render.rules.js`. |
| `src/deploy/rules/vercel.rules.js` & `vercel.js` | Exports `checkVercelRules(snapshot)` (e.g., SPA rewrite rules in `vercel.json`); `vercel.js` re-exports `vercel.rules.js`. |
| `src/deploy/rules/docker.rules.js` & `docker.js` | Exports `checkDockerRules(snapshot)` (Dockerfile, `.dockerignore` excluding `node_modules`); `docker.js` re-exports `docker.rules.js`. |
| [`src/deploy/README.md`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/deploy/README.md) | Documentation for the 5-stage Deployment Error Pipeline, `RepoSnapshot`, `Finding` schema, and gated scoring rules. |

---

## 2.11 Utilities (`server/src/utils/`)

### 29. `server/src/utils/errors.js`
- **What it does:** Custom error class `AppError` (attaching HTTP `status` to `Error`), factory helpers (`notFound`, `forbidden`), ObjectId validator (`assertObjectId`), and URL-safe slug generator (`slugify`).
- **Exports:** `AppError`, `notFound`, `forbidden`, `assertObjectId`, `slugify`.
- **If missing:** Services could not throw semantic HTTP status errors (400/403/404/409) or generate clean workspace slugs.

### 30. `server/src/utils/token.js`
- **What it does:** Signs and verifies JWTs (`signToken`, `verifyToken`) and sets/clears the `httpOnly` cookie named `"token"` (`sendTokenCookie`, `clearTokenCookie`) with environment-aware `cookieOptions()`.
- **Imports:** `jsonwebtoken`, `{ getJwtSecret, isProduction }` from `../config/env.js`.
- **Exports:** `TOKEN_COOKIE` (`"token"`), `signToken`, `verifyToken`, `sendTokenCookie`, `clearTokenCookie`.
- **If missing:** Auth controller and `requireAuth` middleware could neither issue nor verify login cookies.

---

## 2.12 Database Scripts & Tests (`server/scripts/` & `server/tests/`)

- [`scripts/db-check.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/scripts/db-check.js): Read-only diagnostic CLI (`npm run db:check`) that pings MongoDB, prints document counts for all 9 models, and prints the 5 most recent scans.
- [`scripts/db-demo.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/scripts/db-demo.js): Development seeder/cleaner (`npm run db:demo` and `npm run db:demo:remove`) using the real service layer to create clearly labelled `@driftlogg.local` demo data.
- `tests/helpers/testDb.js` + 11 `*.test.js` files: Automated test suite using Node's built-in `node:test`, `mongodb-memory-server`, and `supertest`. (Covered in full detail in **PART 9**.)

---

# PART 3: MongoDB and Mongoose: Extreme Detail

## 3.1 Core Definitions (Beginner to Technical)

1. **What is MongoDB?**
   MongoDB is a **NoSQL document database**. Instead of storing data in rigid SQL tables with rows and columns, MongoDB stores data as **BSON** (Binary JSON) documents inside **collections**. It is schema-flexible at the database engine level and scales horizontally.
2. **What is MongoDB Atlas?**
   MongoDB Atlas is the **managed cloud database service** provided by MongoDB (hosted on AWS/GCP/Azure). Instead of installing and maintaining `mongod` on your own server, Atlas gives you a cloud cluster with automated backups, TLS encryption, authentication, and IP Network Access rules, accessed via a `mongodb+srv://...` connection string.
3. **What is Mongoose?**
   Mongoose (`v9.12.1` in `package.json`) is the standard **Object Data Modeling (ODM)** library for MongoDB and Node.js. It sits between our Express services and the MongoDB driver, giving us strict schemas, data type casting, validation, custom methods, middleware hooks, indexes, and `.populate()` reference resolution.
4. **What is an ODM?**
   **Object Data Modeling (ODM)** is the NoSQL equivalent of an ORM (Object-Relational Mapping like Prisma or Sequelize). An ODM maps JavaScript objects in application code to BSON documents in a document database (MongoDB), enforcing application-level schemas and validation on top of a schema-less database.
5. **Difference between MongoDB and Mongoose:**
   - **MongoDB** is the *database server* that actually stores and indexes BSON data on disk/memory.
   - **Mongoose** is a *Node.js library* (npm package) running inside our Express process that talks to MongoDB (built on top of the official MongoDB Node.js driver) and adds schemas, validation, hooks, and model APIs.
6. **What is a MongoDB Connection URI?**
   A standardized URL string containing protocol (`mongodb://` for direct/local or `mongodb+srv://` for DNS SRV seedlist on Atlas), credentials (`username:password`), cluster host(s), optional default database name (`/driftlogg`), and query options (`?retryWrites=true&w=majority`).
7. **What `MONGO_URI` Represents:**
   `MONGO_URI` is the environment variable in `server/.env` holding the exact connection string for the database instance our server should connect to (either an Atlas cluster or local `mongodb://127.0.0.1:27017/driftlogg`).
8. **How Environment Variables Are Loaded & What `dotenv` Does:**
   When `src/server.js` imports `./config/env.js`, `env.js` runs at module load time:
   ```js
   const serverRoot = path.resolve(
     path.dirname(fileURLToPath(import.meta.url)),
     "../..",
   )
   dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true })
   ```
   **`dotenv`** reads key-value pairs from `server/.env` and injects them into Node's global `process.env` object (without overwriting variables already set in the OS/hosting environment). Computing `serverRoot` via `import.meta.url` guarantees `server/.env` is loaded even if someone runs `node server/src/server.js` from the parent folder.

## 3.2 Complete Database Connection Flow in Our Actual Code

Let's trace [`src/server.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/server.js) -> [`src/config/db.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/config/db.js):

1. **Module-level Setup (`db.js`):**
   - `mongoose.set("strictQuery", true)`: Ensures unknown fields passed inside query filters are stripped instead of matching everything or querying unintended fields.
   - `if (env.dnsServers?.length) { dns.setServers(env.dnsServers) }`: If `DNS_SERVERS` (e.g. `8.8.8.8,1.1.1.1`) is set in `.env`, Node overrides the OS DNS resolver before connecting. *(Why? Some college/ISP Wi-Fi routers block or fail SRV DNS lookups required by `mongodb+srv://` Atlas URIs.)*
2. **Guard Checks in `connectDatabase(uri = env.mongoUri, options = {})`:**
   - Rejects empty `uri` immediately with an actionable message.
   - Rejects `.env.example` placeholder strings (`USERNAME:PASSWORD@CLUSTER`, `<username>`, `<password>`, `<db_password>`).
3. **Database Name Resolution:**
   ```js
   const dbName =
     options.dbName ||
     env.mongoDbName ||
     getDbNameFromUri(uri) ||
     DEFAULT_DB_NAME // "driftlogg"
   ```
   **Why this matters:** If an Atlas URI omits `/driftlogg` (e.g., `mongodb+srv://...mongodb.net/?retryWrites=true`), MongoDB's driver defaults to a database named `"test"`. Our fallback guarantees data always lands in `"driftlogg"` unless explicitly overridden by `MONGO_DB_NAME` or `options.dbName`.
4. **Establishing the Connection (`mongoose.connect`):**
   ```js
   await mongoose.connect(uri, {
     dbName,
     serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 10000,
     autoIndex: false,
   })
   ```
   - `serverSelectionTimeoutMS: 10000` (10 seconds): Instead of waiting the driver's default 30 seconds before failing when Atlas is unreachable, startup fails fast in 10 seconds with a clear `connectionHint`.
   - `autoIndex: false`: Prevents Mongoose from silently building indexes asynchronously in the background at unpredictable times. Instead, we run `await initializeDatabase()` deterministically right after connecting!
5. **Collection & Index Initialization (`initializeDatabase()`):**
   ```js
   for (const model of models) {
     await model.init()
     try {
       await model.createIndexes()
     } catch (error) {
       if (!INDEX_CONFLICT_CODES.has(error?.code)) throw error
       console.warn(...)
     }
   }
   ```
   - `model.init()` creates the collection in MongoDB if it does not exist yet (even before any document is inserted).
   - `model.createIndexes()` creates any missing schema indexes **non-destructively** (unlike `syncIndexes()`, which drops indexes not present in code). If MongoDB returns error code `85` (`IndexOptionsConflict`) or `86` (`IndexKeySpecsConflict`), it logs a warning instead of crashing or deleting data.
6. **Checking Connection Health at Runtime:**
   - `isDatabaseConnected()` checks `mongoose.connection.readyState === 1`.
   - `GET /api/health` goes one step further: if `readyState === 1`, it calls `await mongoose.connection.db.admin().ping()` to verify the MongoDB server actively responds to a round-trip command.
7. **Closing the Connection:**
   - `disconnectDatabase()` calls `await mongoose.disconnect()`.
   - In `server.js`, `SIGINT` (Ctrl+C) and `SIGTERM` (container stop) trigger `shutdown()`: closes the Express HTTP server (`server.close()`), removes the `"disconnected"` event listener so no false retry warning prints, awaits `disconnectDatabase()`, and exits with `0`.

## 3.3 Key Mongoose Connection Properties & Methods Explained

| Symbol | Role in Our Project |
|---|---|
| **`mongoose.connect()`** | **Used in `db.js` and `testDb.js`.** Opens Mongoose's default singleton connection, which all models created via `mongoose.model(...)` automatically share. |
| **`mongoose.createConnection()`** | **NOT used in our project.** Creates a separate, independent `Connection` instance (used when an app must connect to multiple distinct MongoDB clusters/databases simultaneously, requiring `conn.model(...)` instead of `mongoose.model(...)`). |
| **`mongoose.connection`** | The default singleton `Connection` object used in `server.js` (event listeners `.on("disconnected")`, `.on("reconnected")`), `db.js`, `health.routes.js`, `scan.runner.js`, `scan.logger.js`, `deployment.runner.js`, `db-check.js`, and `db-demo.js`. |
| **`readyState`** | Numeric state of `mongoose.connection`: `0` = disconnected, `1` = connected, `2` = connecting, `3` = disconnecting. Checked via `isDatabaseConnected()` (`=== 1`) in `requireDatabase`, `health.routes.js`, and background runners (`scan.runner.js`, `scan.logger.js`, `deployment.runner.js`). |
| **`connection.db`** | The underlying native MongoDB driver `Db` object exposed once connected. Used in `health.routes.js` (`mongoose.connection.db.admin().ping()`), `db-check.js`, `testDb.js` (`dropDatabase()`, `collections()`), and `connection.test.js` (`listCollections()`, `.collection(...).indexes()`). |
| **`connection.name`** | String name of the connected database (e.g., `"driftlogg"` or `"driftlogg_test"`). Logged in `server.js`, `db-check.js`, `db-demo.js`, and checked in `testDb.js` safety guard (`endsWith("_test")`). |
| **`connection.host`** | Hostname of the connected MongoDB server/primary. Logged on startup in `server.js` and `db-check.js`. |
| **`ping()`** | `connection.db.admin().ping()` sends a lightweight `{ ping: 1 }` command over the wire to confirm MongoDB is actually reachable and responsive (not just locally marked connected). Used in `GET /api/health` and `scripts/db-check.js`. |
| **`disconnect()`** | `mongoose.disconnect()` (wrapped by `disconnectDatabase()` in `db.js`) cleanly closes all sockets in Mongoose's connection pool so the Node.js process can exit gracefully. |

## 3.4 Alternative: Connecting Without Mongoose (Native MongoDB Driver)

Instead of Mongoose, Node.js can connect using the official **`mongodb`** package (`MongoClient`):
```js
import { MongoClient } from "mongodb"
const client = new MongoClient(process.env.MONGO_URI)
await client.connect()
const db = client.db("driftlogg")
const users = await db.collection("users").find({}).toArray()
```
- **Why we chose Mongoose instead:** With the native driver, there is no schema enforcement, no automatic type casting/validation (`enum`, `min`/`max`, regex `match`), no `timestamps: true`, no `toJSON` transform to strip `password`, no `.populate()`, and no `pre` update hooks to enforce immutability on `RiskReport`. We would have had to write all of that manually.

## 3.5 What Would Happen If...? (Connection Failure Scenarios)

| Scenario | What Actually Happens in DriftLogg |
|---|---|
| **`MONGO_URI` is missing** | `connectDatabase()` throws `"MONGO_URI is not set..."` before calling Mongoose; `server.js` logs the error + `connectionHint()` and exits (`process.exit(1)`). |
| **URI is malformed / wrong scheme** | `mongoose.connect()` throws a parse/scheme error; `connectionHint()` prints: *"MONGO_URI is malformed. It must start with mongodb:// or mongodb+srv:// and special password characters must be URL-encoded."* Server exits with `1`. |
| **MongoDB Atlas is unavailable / DNS fails** | Driver fails with `querySrv` / `ENOTFOUND` / `EAI_AGAIN` / `ServerSelectionTimeoutError` after 10s (`serverSelectionTimeoutMS: 10000`). `connectionHint()` suggests checking cluster address, DNS (`DNS_SERVERS`), or Atlas Network Access. Server exits with `1`. |
| **Database credentials are incorrect** | Atlas rejects authentication (`bad auth` / `Authentication failed`). `connectionHint()` advises checking the Atlas DB user and URL-encoding special password characters (`@`, `:`, `#`, `%`). Server exits with `1`. |
| **IP / Network Access is blocked in Atlas** | TCP handshake times out or Atlas returns an IP whitelist/replica-set error (`ServerSelection` / `timed out` / `ReplicaSetNoPrimary`). `connectionHint()` instructs allowing your IP in **Atlas > Network Access**. Server exits with `1`. |
| **Database disconnects *after* startup** | Mongoose emits `"disconnected"` (logged as warning in `server.js`). `requireDatabase` middleware immediately returns **`503 { message: "Database is temporarily unavailable" }`** for all `/api/*` feature routes (and `GET/POST` auth routes except `/logout`), `GET /api/health` returns **`503 { status: "degraded", database: "disconnected" }`**, and background runners (`scan.runner.js`, `deployment.runner.js`) check `readyState !== 1` and exit safely without crashing. |
| **Backend started without a DB connection (hypothetical if `start()` didn't exit)** | Express would listen on port `5000`, `POST /api/auth/logout` and `GET /api/health` (returning `503`) would work, and every DB-backed endpoint would return `503` via `requireDatabase` instead of hanging for 10 seconds per request waiting for Mongoose buffering. |

---

# PART 4: Mongoose Models and Schemas (Most Important Section)

## A. Model Fundamentals

- **Database Schema:** A formal blueprint defining the structure, field names, data types, validation rules, defaults, and constraints for records in a database.
- **Mongoose Schema (`new mongoose.Schema(...)`):** A JavaScript configuration object in Mongoose that defines the shape of documents inside a collection, plus indexes, virtuals, instance methods, middleware hooks, and serialization rules (`toJSON`).
- **Mongoose Model (`mongoose.model("Name", schema)`):** A compiled constructor class built from a Schema. You use the Model to query (`User.findOne(...)`), create (`Project.create(...)`), update, and delete documents in a specific MongoDB collection.
- **Difference between Schema and Model:**
  - A **Schema** is the *blueprint/definition* (it cannot read or write to MongoDB by itself).
  - A **Model** is the *compiled class/interface* created from that blueprint that actually executes database operations against MongoDB.
- **MongoDB Collection:** A named group of MongoDB documents (analogous to a SQL table, e.g., `users`, `projects`, `riskreports`). Mongoose automatically lowercases and pluralizes the model name (`"User"` -> `users`, `"RiskReport"` -> `riskreports`, `"PackageCache"` -> `packagecaches`, `"DeploymentScan"` -> `deploymentscans`).
- **Document:** A single JSON-like BSON object stored inside a collection (analogous to a SQL row).
- **Field:** A key-value pair inside a document (analogous to a SQL column).
- **ObjectId (`mongoose.Schema.Types.ObjectId`):** MongoDB's default 12-byte (24 hex characters, e.g. `65e23910f1a2b3c4d5e6f7a8`) globally unique primary key type (`_id`), containing a 4-byte timestamp, 5-byte random value, and 3-byte incrementing counter.
- **How `mongoose.model()` converts a Schema into a Collection:**
  1. Compiles the schema fields, validators, hooks, methods, and index definitions into a Model constructor.
  2. Derives the plural lowercase collection name (e.g., `"Membership"` -> `memberships`).
  3. Registers it on `mongoose.models[name]` (that's why our models use `mongoose.models.User || mongoose.model("User", userSchema)` — preventing `OverwriteModelError` during hot-reloads or test imports).
  4. When `model.init()` and `model.createIndexes()` run (or on first insert), MongoDB creates the physical collection and its B-tree indexes.

---

## B. Every Actual Model in `server/src/models/`

First, note [`src/models/shared.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/shared.js):
- Exports `RISK_LEVELS = ["low", "medium", "high"]` and `SOURCE_TYPES = ["package_json", "github_repo"]`.
- Exports `riskSummarySchema` (`{ _id: false }`): an embedded subdocument schema reused by both `Project.summary` and `Scan.summary` with fields:
  - `totalDependencies`: `Number`, default `0`, `min: 0`
  - `high`: `Number`, default `0`, `min: 0`
  - `medium`: `Number`, default `0`, `min: 0`
  - `low`: `Number`, default `0`, `min: 0`
  - `averageRiskScore`: `Number`, default `0`, `min: 0`, `max: 100`
  *(Using `{ _id: false }` avoids generating unnecessary ObjectIds on embedded summary objects.)*

---

### Model 1: `User` ([`src/models/User.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/User.js) -> collection `users`)

- **Why it exists & real-world entity:** Represents a registered human user account (Developer or Platform Super Admin) who logs into DriftLogg.
- **Constants exported:** `USER_ROLES = ["user", "admin"]`, `BCRYPT_ROUNDS = 10`, `EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/`.

| Field | Type | Required / Optional | Default | Validation / Options |
|---|---|---|---|---|
| `name` | `String` | Required (`"Name is required"`) | — | `trim: true` |
| `email` | `String` | Required (`"Email is required"`) | — | `unique: true`, `lowercase: true`, `trim: true`, `match: EMAIL_PATTERN` |
| `password` | `String` | Required (`"Password is required"`) | — | Stores bcrypt hash only (`$2b$10$...`) |
| `role` | `String` | Optional | `"user"` | `enum: ["user", "admin"]` |
| `isActive` | `Boolean` | Optional | `true` | Used for soft deactivation (`deactivateUser`) |
| `lastLoginAt` | `Date` | Optional | `undefined` | Updated on successful `verifyCredentials` |
| `timezone` | `String` | Optional | `"UTC"` | User profile preference (`PATCH /api/auth/profile`) |
| `twoFactorEnabled` | `Boolean` | Optional | `false` | Profile flag exposed in `/summary` |

- **Timestamps:** `timestamps: true` (adds `createdAt`, `updatedAt`).
- **Serialization (`toJSON`):** `versionKey: false` (hides `__v`) and a `transform` function that executes `delete ret.password` so password hashes are **never** serialized in HTTP responses.
- **Indexes:**
  - `{ email: 1 }` (`unique: true` via field option) — fast login lookup & prevents duplicate accounts.
  - `{ role: 1, createdAt: -1 }` — fast admin filtering/sorting of users.
- **Instance Methods:**
  - `setPassword(plainPassword)`: validates non-empty string (throws Mongoose `ValidationError` if empty), hashes with `bcrypt.hash(plainPassword, 10)`, assigns `this.password`.
  - `comparePassword(plainPassword)`: returns `bcrypt.compare(plainPassword, this.password)` (or `false` if no password stored).
- **Used by:** `auth.js`, `user.service.js`, `workspace.service.js`, `stats.service.js`, `db-demo.js`.

---

### Model 2: `Workspace` ([`src/models/Workspace.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Workspace.js) -> collection `workspaces`)

- **Why it exists & real-world entity:** Represents a logical container/team grouping projects and collaborators. Every user automatically gets one personal workspace on signup, and can also create/join shared team workspaces.

| Field | Type | Required / Optional | Default | Validation / Ref / Options |
|---|---|---|---|---|
| `name` | `String` | Required (`"Workspace name is required"`) | — | `trim: true`, `minlength: 2`, `maxlength: 80` |
| `slug` | `String` | Required | — | `trim: true`, `lowercase: true`, `match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/` |
| `description` | `String` | Optional | `undefined` | `trim: true`, `maxlength: 500` |
| `owner` | `ObjectId` | Required | — | `ref: "User"` |
| `isPersonal` | `Boolean` | Optional | `false` | `true` for auto-created personal workspaces |

- **Timestamps & JSON:** `timestamps: true`, `toJSON: { versionKey: false }`.
- **Indexes:**
  - `{ slug: 1 }` (`unique: true`) — ensures globally unique URL-friendly workspace identifiers.
  - `{ owner: 1 }` — fast lookup of a user's personal or owned workspaces (`getPersonalWorkspace`).
- **Used by:** `workspace.service.js`, `project.service.js`, `stats.service.js`, `db-demo.js`.

---

### Model 3: `Membership` ([`src/models/Membership.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Membership.js) -> collection `memberships`)

- **Why it exists & real-world entity:** Join/junction collection connecting `User` and `Workspace` (Many-to-Many) while storing each user's **per-workspace role** and **active/removed status**.
- **Constants exported:** `MEMBERSHIP_ROLES = ["team_admin", "developer"]`, `MEMBERSHIP_STATUSES = ["active", "removed"]`.

| Field | Type | Required / Optional | Default | Ref / Validation |
|---|---|---|---|---|
| `workspace` | `ObjectId` | Required | — | `ref: "Workspace"` |
| `user` | `ObjectId` | Required | — | `ref: "User"` |
| `role` | `String` | Optional | `"developer"` | `enum: ["team_admin", "developer"]` |
| `status` | `String` | Optional | `"active"` | `enum: ["active", "removed"]` (soft removal) |
| `addedBy` | `ObjectId` | Optional | `undefined` | `ref: "User"` (who invited/added this member) |

- **Timestamps & JSON:** `timestamps: true`, `toJSON: { versionKey: false }`.
- **Indexes:**
  - `{ workspace: 1, user: 1 }` (`unique: true`) — guarantees at most one membership document per `(workspace, user)` pair.
  - `{ user: 1, status: 1 }` — answers *"Which active workspaces does this user belong to?"*
  - `{ workspace: 1, status: 1, role: 1 }` — answers *"Who are the active members or team admins of this workspace?"*
- **Used by:** `access.service.js`, `workspace.service.js`, `project.service.js`, `db-demo.js`.

---

### Model 4: `Project` ([`src/models/Project.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Project.js) -> collection `projects`)

- **Why it exists & real-world entity:** Represents a monitored software repository or uploaded `package.json` project belonging to a user and workspace, along with a cached snapshot of its latest dependency scan.
- **Constants exported:** `PROJECT_STATUSES = ["pending", "analyzing", "completed", "failed"]`.

| Field | Type | Required / Optional | Default | Ref / Validation / Options |
|---|---|---|---|---|
| `name` | `String` | Required (`"Project name is required"`) | — | `trim: true` |
| `description` | `String` | Optional | `""` | — |
| `user` | `ObjectId` | Required | — | `ref: "User"`, `index: true` (project owner) |
| `sourceType` | `String` | Required | — | `enum: ["package_json", "github_repo"]` |
| `repositoryUrl` | `String` | Optional | `""` | GitHub URL when `sourceType === "github_repo"` |
| `packageJson` | `Mixed` | Optional | `undefined` | Raw uploaded/inline `package.json` object |
| `packageLockJson` | `Mixed` | Optional | `undefined` | Raw uploaded/inline `package-lock.json` object |
| `status` | `String` | Optional | `"pending"` | `enum: ["pending", "analyzing", "completed", "failed"]` |
| `workspace` | `ObjectId` | Optional | `undefined` | `ref: "Workspace"` |
| `latestScan` | `ObjectId` | Optional | `undefined` | `ref: "Scan"` (points to newest completed scan) |
| `lastScannedAt` | `Date` | Optional | `undefined` | Completion timestamp of `latestScan` |
| `summary` | `riskSummarySchema` | Optional | `() => ({})` | Embedded snapshot `{ totalDependencies, high, medium, low, averageRiskScore }` |
| `isArchived` | `Boolean` | Optional | `false` | Soft-delete flag |

- **Timestamps & JSON:** `timestamps: true`, `toJSON: { versionKey: false, virtuals: true, transform: delete ret.id }` (exposes virtuals for the React UI while hiding Mongoose's duplicate `id` alias).
- **Virtuals (computed fields not stored in MongoDB):**
  - `source`: returns `"GitHub"` if `sourceType === "github_repo"`, else `"package.json"`.
  - `detail`: returns `"owner/repo"` (stripping `https://github.com/` and trailing `/`) or `"package.json upload"`.
  - `deps`, `high`, `medium`, `low`: read directly from `this.summary?.totalDependencies`, `.high`, `.medium`, `.low` (defaulting to `0`).
- **Indexes:**
  - `{ workspace: 1, name: 1 }` with `unique: true`, `collation: { locale: "en", strength: 2 }` (case-insensitive uniqueness!), `partialFilterExpression: { workspace: { $exists: true } }`.
  - `{ workspace: 1, isArchived: 1, updatedAt: -1 }` — active workspace project list sorted by recent updates.
  - `{ user: 1, updatedAt: -1 }` — owner's project list sorted by recent updates.
- **Used by:** `project.routes.js`, `project.service.js`, `scan.service.js`, `scan.runner.js`, `report.service.js`, `stats.service.js`, `deployment.routes.js`, `deployment.runner.js`.

---

### Model 5: `Scan` ([`src/models/Scan.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Scan.js) -> collection `scans`)

- **Why it exists & real-world entity:** Represents a single execution/run of the 4-stage dependency analyzer on a project. Keeping each run as a separate document preserves complete historical scan tracking.
- **Constants exported:** `SCAN_STATUSES = ["queued", "processing", "completed", "failed"]`.

| Field | Type | Required / Optional | Default | Ref / Validation / Options |
|---|---|---|---|---|
| `project` | `ObjectId` | Required | — | `ref: "Project"`, `index: true` |
| `status` | `String` | Optional | `"queued"` | `enum: ["queued", "processing", "completed", "failed"]` |
| `startedAt` | `Date` | Optional | `Date.now` | — |
| `completedAt` | `Date` | Optional | `undefined` | Set when scan completes or fails |
| `errorMessage` | `String` | Optional | `undefined` | Failure reason (truncated to 1000 chars in `failScan`) |
| `workspace` | `ObjectId` | Optional | `undefined` | `ref: "Workspace"` (denormalized for team queries) |
| `triggeredBy` | `ObjectId` | Optional | `undefined` | `ref: "User"` |
| `scanNumber` | `Number` | Optional | `undefined` | `min: 1` (sequential per project: 1, 2, 3...) |
| `sourceType` | `String` | Optional | `undefined` | `enum: ["package_json", "github_repo"]` |
| `repositoryUrl` | `String` | Optional | `""` | Snapshot of URL scanned |
| `durationMs` | `Number` | Optional | `undefined` | `min: 0` |
| `summary` | `riskSummarySchema` | Optional | `() => ({})` | Risk breakdown for this scan |
| `verdict` | `String` | Optional | `undefined` | `enum: ["ready", "review", "blocked"]` |
| `overallScore` | `Number` | Optional | `undefined` | `min: 0, max: 100` |
| `sourcesUnavailable` | `[String]` | Optional | `[]` | Upstream APIs that failed during this scan (e.g. `"epss"`) |
| `ruleVersion` | `String` | Optional | `undefined` | Scoring engine version (e.g. `"2026.11.1"`) |
| `logs` | `Array<Subdoc>` | Optional | `[]` | Each entry: `{ timestamp (Date), stage (String, req), level (enum info/warn/error), message (String, req), meta (Mixed) }` |

- **Timestamps & JSON:** `timestamps: true`, `toJSON: { versionKey: false }`.
- **Indexes:**
  - `{ project: 1, scanNumber: -1 }` (`unique: true`, `partialFilterExpression: { scanNumber: { $exists: true } }`) — prevents duplicate scan numbers during parallel scan triggers.
  - `{ project: 1, createdAt: -1 }` — project scan history.
  - `{ project: 1, status: 1, completedAt: -1 }` — latest completed scan queries.
  - `{ workspace: 1, createdAt: -1 }` and `{ triggeredBy: 1, createdAt: -1 }` — workspace & user audit history.

---

### Model 6: `Dependency` ([`src/models/Dependency.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/Dependency.js) -> collection `dependencies`)

- **Why it exists & real-world entity:** Captures an immutable snapshot of one npm package (`name`, `version`, `dependencyType`) found during a specific scan of a project.
- **Constants exported:** `DEPENDENCY_TYPES = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]`.

| Field | Type | Required / Optional | Default | Ref / Validation / Options |
|---|---|---|---|---|
| `project` | `ObjectId` | Required | — | `ref: "Project"`, `index: true` |
| `name` | `String` | Required (`"Package name is required"`) | — | Package name (e.g. `"lodash"`) |
| `version` | `String` | Required (`"Version is required"`) | — | Declared or resolved version string |
| `rawData` | `Object` | Optional | `{}` | Full parsed metadata from ingest stage |
| `scan` | `ObjectId` | Optional | `undefined` | `ref: "Scan"` (links row to the scan that captured it) |
| `dependencyType` | `String` | Optional | `"dependencies"` | `enum: DEPENDENCY_TYPES` |

- **Timestamps & JSON:** `timestamps: true`, `toJSON: { versionKey: false }`.
- **Indexes:**
  - `{ scan: 1, name: 1, dependencyType: 1 }` (`unique: true`, `partialFilterExpression: { scan: { $exists: true } }`) — guarantees one row per `(scan, name, dependencyType)` while still allowing handover calls without `scan`.
  - `{ project: 1, name: 1, createdAt: -1 }` — tracks a package's version history in a project.

---

### Model 7: `RiskReport` ([`src/models/RiskReport.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/RiskReport.js) -> collection `riskreports`)

- **Why it exists & real-world entity:** Stores the **immutable historical risk audit** of a single dependency in a single scan (why it is risky, its evidence breakdown, signals, and recommended replacement).
- **Special Design Property:** Almost **every field has `immutable: true`**, AND Mongoose pre-query middleware blocks update queries!

| Field | Type | Required / Optional | Default | Ref / Validation / Options |
|---|---|---|---|---|
| `scan` | `ObjectId` | Required | — | `ref: "Scan"`, `index: true`, `immutable: true` |
| `dependency` | `ObjectId` | Required | — | `ref: "Dependency"`, `index: true`, `immutable: true` |
| `packageName` | `String` | Required | — | `immutable: true` |
| `version` | `String` | Required | — | `immutable: true` |
| `riskLevel` | `String` | Required | — | `enum: ["low", "medium", "high"]`, `immutable: true` |
| `riskScore` | `Number` | Required | — | `min: 0, max: 100`, `immutable: true` |
| `reasons` | `[String]` | Optional | — | `immutable: true` |
| `signals` | Nested Obj | Optional | — | All `immutable: true`: `lastCommit` (String), `openIssues` (Number), `lastRelease` (String), `weeklyDownloads` (Number), `deprecated` (Boolean, default `false`), `libyears` (Number), `scorecard` (Number), `hasInstallScript` (Boolean), `isUnpinned` (Boolean) |
| `suggestion` | `String` | Optional | `""` | `immutable: true` |
| `evidence` | `[Mixed]` | Optional | `[]` | Array of `{ rule, points, detail }`, `immutable: true` |
| `replacement` | Nested Obj | Optional | — | `{ name (String), reason (String), source (String) }` *(Note: nested fields here don't have `immutable: true` individually, though query updates are blocked)* |
| `ruleVersion` | `String` | Optional | — | `immutable: true` |
| `verdict` | `String` | Optional | — | `enum: ["ready", "review", "blocked"]`, `immutable: true` |
| `isDirect` | `Boolean` | Optional | `true` | `immutable: true` |
| `dependencyType` | `String` | Optional | `"dependencies"` | `immutable: true` |
| `project` | `ObjectId` | Optional | — | `ref: "Project"`, `immutable: true` (denormalized) |
| `workspace` | `ObjectId` | Optional | — | `ref: "Workspace"`, `immutable: true` (denormalized) |

- **Timestamps & JSON:** `timestamps: true`, `toJSON: { versionKey: false }`.
- **Indexes:**
  - `{ scan: 1, dependency: 1 }` (`unique: true`) — one risk report per dependency per scan.
  - `{ scan: 1, riskScore: -1 }` — fetches a scan's reports ordered highest risk first.
  - `{ project: 1, packageName: 1, createdAt: -1 }` — single-package risk history across scans.
  - `{ workspace: 1, riskLevel: 1 }` — team-wide risk count queries.
- **Middleware Hooks:**
  ```js
  function rejectUpdate() {
    throw new Error("Risk reports are historical records and cannot be modified")
  }
  riskReportSchema.pre(
    ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace"],
    rejectUpdate,
  )
  ```
  *(Combined with `immutable: true` on fields—which makes Mongoose silently ignore changes on `.save()`—historical reports are protected from both document-level and query-level mutations!)*

---

### Model 8: `PackageCache` ([`src/models/PackageCache.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/PackageCache.js) -> collection `packagecaches`)

- **Why it exists & real-world entity:** Caches npm registry + `deps.dev` + e18e enrichment responses for 6 hours so repeated scans of popular packages like `express` or `lodash` don't hammer external APIs.

| Field | Type | Required / Optional | Validation / Options |
|---|---|---|---|
| `cacheKey` | `String` | Required | `unique: true`, `index: true` (format: `"npm:<name>@<version>"`) |
| `data` | `Mixed` | Required | Cached enrichment object `{ name, latestVersion, deprecated, hasInstallScript, libyears, scorecard, openIssues, isArchived, replacement, lastRelease }` |
| `expiresAt` | `Date` | Required | Expiration timestamp (`Date.now() + 6h`) |

- **Timestamps & JSON:** `timestamps: true`, `toJSON: { versionKey: false }`.
- **Indexes:**
  - `{ cacheKey: 1 }` (`unique: true`)
  - `{ expiresAt: 1 }` with **`{ expireAfterSeconds: 0 }`** — **MongoDB TTL (Time-To-Live) index!** MongoDB's background thread automatically deletes documents once the current wall-clock time passes `expiresAt`.

---

### Model 9: `DeploymentScan` ([`src/models/DeploymentScan.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/DeploymentScan.js) -> collection `deploymentscans`)

- **Why it exists & real-world entity:** Stores the execution state, findings, unified-diff fix plan, and streaming logs for a project's **5-stage Deployment Error Pipeline** scan (Render, Vercel, Docker).
- **Constants exported:** `DEPLOYMENT_STATUSES = ["queued", "processing", "completed", "failed"]`, `DEPLOYMENT_VERDICTS = ["ready", "needs-fixes", "will-fail"]`.

| Field | Type | Required / Optional | Default | Ref / Validation / Options |
|---|---|---|---|---|
| `projectId` | `ObjectId` | Required | — | `ref: "Project"`, `index: true` *(Note: named `projectId` here, whereas `Scan` uses `project`)* |
| `triggeredBy` | `ObjectId` | Required | — | `ref: "User"` |
| `status` | `String` | Optional | `"queued"` | `enum: DEPLOYMENT_STATUSES`, `index: true` |
| `target` | `String` | Optional | `"auto"` | Cloud platform (`"auto"`, `"render"`, `"vercel"`, `"docker"`, etc.) |
| `commitSha` | `String` | Optional | `""` | Pinned 40-char commit SHA from Stage 1 |
| `appShape` | `String` | Optional | `""` | Detected topology (`frontend-spa`, `backend-api`, etc.) |
| `packageManager` | `String` | Optional | `"npm"` | Detected package manager |
| `score` | `Number` | Optional | `null` | `min: 0, max: 100` |
| `verdict` | `String` | Optional | `null` | `enum: DEPLOYMENT_VERDICTS` |
| `coverage` | `Number` | Optional | `100` | `min: 0, max: 100` |
| `findings` | `[Mixed]` | Optional | `[]` | Array of frozen `Finding` objects |
| `fixPlan` | `Mixed` | Optional | `null` | Grouped unified-diff remediation plan |
| `logs` | `[deploymentLogSchema]` | Optional | `[]` | Subdocument array (`{ _id: false }`): `{ timestamp, stage, level, message, meta }` |
| `errorMessage` | `String` | Optional | `null` | Error message if failed |
| `startedAt` | `Date` | Optional | `null` | Set when processing starts |
| `completedAt` | `Date` | Optional | `null` | Set when completed or failed |

- **Timestamps:** `timestamps: true` *(note: `toJSON` does not explicitly set `versionKey: false` in `DeploymentScan.js`, unlike the other 8 models)*.
- **Indexes:** Single-field indexes on `projectId` and `status` (plus `_id`).

---

## C. Model Relationships (ER Diagram, References & Deletion Behavior)

### 1. Complete Mermaid ER Diagram (Verified from Schemas)

```mermaid
erDiagram
    User ||--o{ Workspace : "owns (Workspace.owner)"
    User ||--o{ Membership : "has (Membership.user)"
    User ||--o{ Membership : "invites (Membership.addedBy)"
    Workspace ||--o{ Membership : "contains (Membership.workspace)"
    User ||--o{ Project : "owns (Project.user)"
    Workspace ||--o{ Project : "scopes (Project.workspace)"
    Project ||--o{ Scan : "has runs (Scan.project)"
    Project ||--o| Scan : "snapshot (Project.latestScan)"
    Workspace ||--o{ Scan : "denormalized (Scan.workspace)"
    User ||--o{ Scan : "triggers (Scan.triggeredBy)"
    Project ||--o{ Dependency : "has (Dependency.project)"
    Scan ||--o{ Dependency : "captures (Dependency.scan)"
    Scan ||--o{ RiskReport : "produces (RiskReport.scan)"
    Dependency ||--o| RiskReport : "evaluated by (RiskReport.dependency)"
    Project ||--o{ RiskReport : "denormalized (RiskReport.project)"
    Workspace ||--o{ RiskReport : "denormalized (RiskReport.workspace)"
    Project ||--o{ DeploymentScan : "checked by (DeploymentScan.projectId)"
    User ||--o{ DeploymentScan : "triggers (DeploymentScan.triggeredBy)"
    PackageCache }o..o{ Dependency : "logical cache key (npm:name@version, no ObjectId ref)"
```

### 2. Complete Relationship Table

| Parent Model | Child Model | Reference Field | Cardinality | How Used in Queries |
|---|---|---|---|---|
| `User` | `Workspace` | `Workspace.owner` | 1 : N | `getPersonalWorkspace(userId)`, `listAllWorkspaces` |
| `User` | `Membership` | `Membership.user` | 1 : N (part of M:N) | `listUserWorkspaces`, `listProjectsForUser` |
| `User` | `Membership` | `Membership.addedBy` | 1 : N | Audit trail of who added a member |
| `Workspace` | `Membership` | `Membership.workspace` | 1 : N (part of M:N) | `listMembers`, `getActiveMembership`, `assertNotLastTeamAdmin` |
| `User` <-> `Workspace` | *(via `Membership`)* | `user` + `workspace` | **M : N** | Many users belong to many workspaces with per-workspace `role` |
| `User` | `Project` | `Project.user` | 1 : N | Project owner checks (`canManageProject`), `listProjectsForUser` |
| `Workspace` | `Project` | `Project.workspace` | 1 : N | Team isolation & unique project name per workspace |
| `Project` | `Scan` | `Scan.project` | 1 : N | Full scan history (`listProjectScans`) |
| `Scan` | `Project` | `Project.latestScan` | 1 : 1 (pointer) | Fast dashboard access to newest completed scan |
| `Workspace` | `Scan` | `Scan.workspace` | 1 : N | Denormalized team reference |
| `User` | `Scan` | `Scan.triggeredBy` | 1 : N | Tracks who initiated each scan |
| `Project` | `Dependency` | `Dependency.project` | 1 : N | Fast cleanup in `deleteProject` & project history |
| `Scan` | `Dependency` | `Dependency.scan` | 1 : N | Exact package snapshot for a specific scan |
| `Scan` | `RiskReport` | `RiskReport.scan` | 1 : N | `getScanReports`, `getLatestProjectReport` |
| `Dependency` | `RiskReport` | `RiskReport.dependency` | 1 : 1 (per scan) | Links evaluation to exact captured dependency snapshot |
| `Project` | `RiskReport` | `RiskReport.project` | 1 : N | Denormalized for `getPackageRiskHistory` & `deleteProject` |
| `Workspace` | `RiskReport` | `RiskReport.workspace` | 1 : N | Denormalized for team risk statistics |
| `Project` | `DeploymentScan` | `DeploymentScan.projectId` | 1 : N | Deployment scan history & `GET /deployment-report` |
| `User` | `DeploymentScan` | `DeploymentScan.triggeredBy` | 1 : N | Audit of who triggered deployment scan |

*(Note: `PackageCache` has **no** ObjectId `ref` to any model; it is linked logically by `cacheKey` = `"npm:<name>@<version>"`.)*

### 3. How References Are Stored & How `populate()` Works vs. SQL `JOIN`

- **Storage in MongoDB:** When a schema field is `{ type: Schema.Types.ObjectId, ref: "Workspace" }`, MongoDB stores ONLY the 12-byte `ObjectId` (e.g., `ObjectId("65e2...")`), NOT the target document and NOT a database-enforced foreign key constraint.
- **How `populate()` Works in Mongoose:**
  For example, in `workspace.service.js`:
  ```js
  Membership.find({ user: userId, status: "active" })
    .populate("workspace")
  ```
  Mongoose runs **two separate queries** under the hood:
  1. `db.memberships.find({ user: userId, status: "active" })`
  2. Collects all distinct `workspace` ObjectIds, then executes `db.workspaces.find({ _id: { $in: [...] } })` and stitches the matching `Workspace` objects back onto each `Membership` document in Node.js memory!
- **Difference between `populate()` and SQL `JOIN`:**
  - **SQL `JOIN`:** Executed **inside the database engine** in a single query plan, enforcing strict foreign-key referential integrity.
  - **Mongoose `populate()`:** Executed at the **application layer (ORM/ODM)** via multiple round-trip queries (`find` + `find({ _id: { $in } })`), with no database-level foreign-key constraint (if a referenced doc is missing, `populate()` simply sets that field to `null`).

### 4. Deletion Behavior (Manual Cascade vs. Soft Delete vs. Orphan Risk)

MongoDB has **no automatic cascading `ON DELETE CASCADE`**. Our codebase handles deletion deliberately in three ways:
1. **Manual Cascading Delete (`deleteProject` in `project.service.js`):** Explicitly deletes child records in reverse dependency order before deleting the project:
   ```js
   await RiskReport.deleteMany({ project: project._id })
   await Dependency.deleteMany({ project: project._id })
   await Scan.deleteMany({ project: project._id })
   await Project.deleteOne({ _id: project._id })
   ```
   *(Note: `DeploymentScan` is **not** currently deleted inside `deleteProject()`—if a project has deployment scans and is deleted, those `DeploymentScan` records remain orphaned! That is a great technical detail to be aware of if asked.)*
2. **Soft Delete (`Membership.status = "removed"`, `Project.isArchived = true`, `User.isActive = false`):** Preferred over hard deletion so historical `Scan` and `RiskReport` references (`triggeredBy`, `project`) never break or become dangling pointers.
3. **Demo Cleanup (`scripts/db-demo.js`):** `removeDemoData()` manually cascades deletions across `RiskReport`, `Dependency`, `Scan`, `Project`, `Membership`, `Workspace`, and `User`.

---

## D. Deep Dive into Workspace, Membership & Database Design

1. **Why do we have a `Workspace` model?**
   DriftLogg supports both individual developers and collaborative teams. A `Workspace` acts as the tenancy boundary (team or personal container) that owns projects and groups members.
2. **Why do we have a separate `Membership` model instead of embedding members in `User` or `Workspace`?**
   - **Per-workspace role:** A user can be a `team_admin` in Team A and a `developer` in Team B. Putting a single role on `User` cannot express per-team roles.
   - **Scalability & Indexing:** Storing a `members[]` array inside `Workspace` or `teams[]` inside `User` creates unbounded array growth (risking MongoDB's 16 MB document limit) and makes queries like *"find all active workspaces for user X"* or *"count active team_admins in workspace Y"* harder. With a dedicated `Membership` collection and compound indexes (`{ workspace: 1, user: 1 }`, `{ user: 1, status: 1 }`, `{ workspace: 1, status: 1, role: 1 }`), lookups in both directions are `O(log N)` index hits.
3. **What is a personal workspace & how does a user get one?**
   A workspace with `isPersonal: true`. Inside `registerUser()` (`src/services/user.service.js`), right after saving the `User`, the server automatically calls `createWorkspace({ name: `${user.name}'s workspace`, ownerId: user._id, isPersonal: true })`, which also creates a `Membership` making the user `team_admin` of their own personal workspace. If `createWorkspace` throws, `registerUser` deletes the newly saved `User` to prevent half-registered accounts. Also, `addMember()` blocks adding collaborators to any workspace where `isPersonal === true`.
4. **Roles: `developer` vs. `team_admin` vs. global `admin` (Super Admin):**
   - **Developer (`User.role = "user"`, `Membership.role = "developer"`):** Can create/manage their own projects, view projects inside workspaces where they are an active member, and trigger/view scans on accessible projects. Cannot manage workspace members or other team members' projects.
   - **Team Admin (`Membership.role = "team_admin"`):** Scoped to a specific `Workspace`. Can view and manage *all* projects inside that workspace (`canManageProject`), plus add/remove members and change member roles in that workspace (`canManageWorkspace`).
   - **Super Admin (`User.role = "admin"`):** Global platform-level role stored on `User`. Bypasses workspace checks (`isSuperAdmin(user)` returns `true` across `access.service.js`) and unlocks `/api/admin/*` (`requireAdmin`) for global user lists and platform statistics.
5. **How workspace permissions & isolation are enforced:**
   - Every project query passes through `project.service.js` + `access.service.js`.
   - `listProjectsForUser` builds `filter.$or = [{ user: actor._id }, { workspace: { $in: workspaceIds } }]` using active `Membership`s, so a user never even sees another workspace's projects.
   - `getProjectForUser` calls `assertCanViewProject(actor, project)` -> `canViewWorkspace(actor, project.workspace)`.
   - Unauthorized requests throw `forbidden(...)` (`AppError(..., 403)`).
6. **Preventing removal of the last Team Admin:**
   Implemented in `workspace.service.js` via `assertNotLastTeamAdmin(workspaceId, userId)`:
   ```js
   const admins = await Membership.countDocuments({
     workspace: workspaceId,
     status: "active",
     role: "team_admin",
     user: { $ne: userId },
   })
   if (admins === 0)
     throw new AppError("A workspace must keep at least one team admin", 409)
   ```
   Called both when demoting a `team_admin` in `updateMemberRole()` and when removing a `team_admin` in `removeMember()` (plus `removeMember` explicitly forbids removing `workspace.owner`).
7. **What is a workspace `slug` and why is it useful?**
   A lowercase, URL-safe, hyphenated identifier (e.g., `"platform-team"`, `"platform-team-2"`) generated by `slugify()` + `uniqueSlug()` in `workspace.service.js`. It gives teams clean, human-readable URL identifiers instead of exposing raw 24-character ObjectIds, and its `{ slug: 1 }` unique index prevents URL collisions.
8. **Why use `ObjectId` references instead of embedding entire related documents?**
   If `Project` embedded the full `User` object, changing a user's `name` or `email` would require hunting down and updating every `Project`, `Scan`, `Membership`, and `Workspace` document! With `ObjectId` references, user data lives in one single source of truth (`users` collection), documents stay well below MongoDB's 16 MB cap, and `RiskReport` stays small while selectively denormalizing only immutable/fast-query fields (`packageName`, `project`, `workspace`).

---

# PART 5: Authentication, JWT, and Authorization

## 5.1 Fundamentals (Beginner to Technical)

1. **Authentication (AuthN):** Verifying *who* a user is (e.g., checking email + password at login, or verifying a signed JWT cookie). Answers: *"Are you really Alex?"*
2. **Authorization (AuthZ):** Verifying *what* an authenticated user is allowed to do (e.g., checking `role === "admin"`, `project.user === req.user._id`, or `Membership.role === "team_admin"`). Answers: *"Can Alex delete this project?"*
3. **Difference:** Authentication runs **first** (`requireAuth` -> HTTP `401 Unauthorized` if missing/invalid). Authorization runs **after** (`requireAdmin` or `access.service.js` -> HTTP `403 Forbidden` if lacking permission).
4. **What is JWT (JSON Web Token)?**
   An open standard (**RFC 7519**) compact, URL-safe string used to securely transmit claims (like `{ id, role }`) between server and client, digitally signed so tampering is detectable.
5. **Why is JWT used?**
   It is stateless to verify (cryptographic signature check) and carries the user ID and role directly in the token without needing a server-side Redis/memory session store.
6. **Three Parts of a JWT (`header.payload.signature`):**
   - **Header:** Base64URL-encoded JSON describing the signing algorithm and token type, e.g. `{"alg":"HS256","typ":"JWT"}`.
   - **Payload (Claims):** Base64URL-encoded JSON containing our custom claims (`id`, `role`) plus standard JWT timestamps added by `jsonwebtoken`: `iat` (issued-at Unix timestamp) and `exp` (expiration timestamp). **Note:** Base64URL is *encoding*, NOT encryption—anyone who holds the token can decode and read the payload!
   - **Signature:** Cryptographic HMAC-SHA256 hash of `base64Url(header) + "." + base64Url(payload)` using `JWT_SECRET`. Proves the token was issued by our server and was not altered in transit.
7. **Secret Key (`JWT_SECRET`):** The private server-only key used both to sign new tokens (`jwt.sign`) and verify incoming tokens (`jwt.verify`).
8. **Token Expiry (`expiresIn: "7d"`):** Limits how long a stolen or forgotten token remains valid (7 days = `604,800` seconds).
9. **What is `bcrypt` (`bcryptjs`)?**
   A deliberately slow, salted adaptive password-hashing function (based on Blowfish). Unlike fast hashes like SHA-256 (which GPUs can brute-force at billions of hashes/sec), bcrypt uses a configurable work factor (`BCRYPT_ROUNDS = 10`, i.e. $2^{10} = 1024$ key-expansion rounds) and embeds a unique random **128-bit salt** per password inside the output string (`$2b$10$<22-char-salt><31-char-hash>`).
10. **Why passwords must NEVER be stored as plain text:**
    If an attacker steals a database backup or exploits a read vulnerability, plain-text passwords immediately expose every user's account—and any other websites where those users reused that password.
11. **What are HTTP-Only Cookies?**
    Cookies sent with the `HttpOnly` flag (`httpOnly: true`). The browser stores them and sends them automatically on matching HTTP requests, **but client-side JavaScript (`document.cookie`) cannot read or modify them**.
12. **`localStorage` vs. `httpOnly` Cookies:**
    - `localStorage`: Accessible to any JavaScript running on the page. If an attacker injects an XSS (Cross-Site Scripting) script, `localStorage.getItem("token")` can be stolen immediately.
    - `httpOnly` Cookie: Completely invisible to `document.cookie` / JavaScript, protecting the JWT from XSS token exfiltration (though you must configure CORS `credentials: true` and `SameSite` properly).

## 5.2 Actual Authentication Trace in DriftLogg

### Step 1: Registration (`POST /api/auth/register`)
- Route: [`src/routes/auth.routes.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/routes/auth.routes.js) (`authLimiter` -> `requireDatabase` -> `register`)
- Controller ([`auth.controller.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/controllers/auth.controller.js)): validates `name`, `email`, `password` are present (`400` if missing).
- Service ([`user.service.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/user.service.js)):
  1. Normalizes email (`trim().toLowerCase()`).
  2. Checks `User.exists({ email: normalizedEmail })` (`400` if taken).
  3. Instantiates `new User({ name, email: normalizedEmail, role: "user" })` — notice new registrations are **always** `"user"`, never `"admin"`, preventing privilege escalation!
  4. Calls `await user.setPassword(String(password))` -> `bcrypt.hash(plainPassword, 10)`.
  5. Saves `user` (catching `11000` race condition as `400`).
  6. Calls `createWorkspace({ name: `${user.name}'s workspace`, ownerId: user._id, isPersonal: true })`. If that fails, deletes the user to avoid partial state.
- Cookie issuance ([`token.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/utils/token.js)):
  - `sendTokenCookie(res, user)` calls `signToken(user)`:
    ```js
    jwt.sign({ id: String(user._id), role: user.role }, getJwtSecret(), {
      expiresIn: "7d",
    })
    ```
  - Sets cookie `"token"` with `maxAge: 7 * 24 * 60 * 60 * 1000` and `cookieOptions()`.
- Response: `201` + `user` JSON (the `User` schema's `toJSON` transform executes `delete ret.password`).

### Step 2: Login (`POST /api/auth/login`)
- Rate-limited by `authLimiter` (20 attempts / 15 min per IP).
- `verifyCredentials(email, password)` finds `{ email: normalizedEmail, isActive: true }`.
- Calls `await user.comparePassword(String(password))` (`bcrypt.compare`).
- If invalid or deactivated (`isActive: false`), returns `null` -> controller returns `401 { message: "Invalid email or password" }` (same generic message for unknown email or wrong password to prevent user enumeration).
- Updates `lastLoginAt: new Date()`, reloads user with `.select("-password")`, calls `sendTokenCookie(res, user)`, returns `200`.

### Step 3: Subsequent Authenticated Requests & Middleware (`requireAuth`)
- Browser automatically attaches `Cookie: token=<jwt>` because `apiClient.ts` sets `withCredentials: true`.
- `cookieParser()` in `src/app.js` populates `req.cookies.token`.
- [`requireAuth`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/middleware/auth.js):
  1. Checks `req.cookies?.token` -> `401 "Authentication required. No token found."` if absent.
  2. Calls `verifyToken(token)` -> `jwt.verify(token, getJwtSecret())`.
  3. Queries `User.findById(decoded.id).select("-password")`.
  4. Checks `!user || user.isActive === false` -> `401 "User belonging to this token no longer exists."` (this ensures deleted or deactivated users lose access immediately instead of staying logged in for up to 7 days!).
  5. Attaches `req.user = user` and calls `next()`.

### Step 4: Logout (`POST /api/auth/logout`)
- Notice `auth.routes.js` does **not** require `requireDatabase` on `/logout`, so users can log out even during a DB outage!
- `clearTokenCookie(res)` calls `res.clearCookie("token", cookieOptions())`.
- **Crucial detail:** Passing the exact same `cookieOptions()` (`httpOnly`, `secure`, `sameSite`, `path: "/"`) is mandatory in Express/browsers; otherwise, the browser will refuse to clear the cookie!

## 5.3 Cookie Security, CORS & JWT Security Questions

- **Purpose of Cookie Flags (`src/utils/token.js`):**
  - `httpOnly: true`: Blocks JavaScript (`document.cookie`) from reading the JWT (mitigates XSS token theft).
  - `secure: isProduction()`: `false` on `http://localhost`, `true` in production (`NODE_ENV=production`) so the browser transmits the cookie **only over HTTPS**.
  - `sameSite: isProduction() ? "none" : "lax"`:
    - In **development** (`localhost:5173` -> `localhost:5000`), different ports on `localhost` count as the same site, so `SameSite=Lax` allows cookies while providing baseline CSRF protection.
    - In **production** (frontend and backend hosted on different domains, e.g., Vercel + Render), cross-site cookie delivery requires `SameSite=None` **and** `Secure=true`.
  - `path: "/"`: Sends the cookie on all API endpoints.
- **What is CORS and why is `credentials: true` required?**
  Cross-Origin Resource Sharing (`cors` in `src/app.js`) controls which browser origins (e.g. `http://localhost:5173`) may read responses from our API (`http://localhost:5000`). When cookies are used, browsers **forbid** `Access-Control-Allow-Origin: *` and require BOTH `Access-Control-Allow-Credentials: true` (`credentials: true` in `cors()`) AND an explicit origin list (`env.clientUrl`) plus `withCredentials: true` on the client.
  - **Code observation on `app.js` CORS `methods`:** In `src/app.js` line 22, `methods` is `["GET", "POST", "PUT", "DELETE", "OPTIONS"]` — `"PATCH"` is omitted from that list even though `auth.routes.js` exposes `PATCH /api/auth/profile`! (Supertest in `auth.test.js` doesn't enforce browser preflight headers, whereas a real cross-origin browser `OPTIONS` preflight for `PATCH /api/auth/profile` checks `Access-Control-Allow-Methods`.)
- **What happens if:**
  - **`JWT_SECRET` is missing?** In development, `getJwtSecret()` falls back to `DEV_JWT_SECRET` (`"driftlogg_secret_key_123"`). In production (`NODE_ENV=production`), `getJwtSecret()` throws an Error and `server.js` exits with code `1` before starting the server (because a public fallback secret would allow anyone to forge an `admin` token!).
  - **JWT is modified/tampered with?** The HMAC-SHA256 signature check in `jwt.verify()` fails, throwing `JsonWebTokenError`, which `requireAuth` catches and returns `401 "Invalid or expired token."`.
  - **JWT expires (after 7 days)?** `jwt.verify()` throws `TokenExpiredError`, caught by `requireAuth` -> returns `401 "Invalid or expired token."`.
  - **Someone steals the token?** Until the token expires (or the user is deactivated/deleted in MongoDB), the thief can impersonate the user. That is why `httpOnly`, `Secure`, HTTPS, and 7-day expiry are used.
- **JWT Authentication vs. Session-Based Authentication:**
  - *Session-based:* Server stores a session record in DB/Redis and sends an opaque `sessionId` cookie. Easy to revoke per-device, but requires a session store lookup on every request.
  - *JWT-based (DriftLogg):* Token is self-contained and signed; however, note that DriftLogg's `requireAuth` **does** still query `User.findById(decoded.id)` on every protected request so `req.user` has fresh data and `isActive === false` / deleted users are caught immediately.
- **Can we implement auth without JWT?** Yes—using `express-session` + `connect-mongo` (storing opaque random session IDs in a MongoDB `sessions` collection).
- **Security limitations of JWT:**
  1. Cannot easily invalidate an individual active token on logout before its 7-day expiry without maintaining a token blacklist/version counter in the DB (clearing the cookie removes it from the browser, but if someone copied the token string earlier, it remains valid until `exp` unless user is deactivated).
  2. Payload is only Base64URL-encoded (readable by anyone holding the token), which is why DriftLogg stores only `{ id, role }` and **never** passwords or PII in the JWT payload.
  3. Express does not include a separate CSRF token middleware—relies on `SameSite=Lax` in dev (note: in production `SameSite=None` does not block cross-site CSRF by itself unless additional CSRF headers/checks are added).

---

# PART 6: Express.js and Backend Concepts

## 6.1 Key Concepts Grounded in Our Codebase

- **Node.js:** JavaScript runtime built on Chrome's V8 engine that executes our backend asynchronously using an event loop (`src/server.js`, ES Modules via `"type": "module"`).
- **Express.js (`v5.3.0`):** Minimalist web framework for Node.js that handles HTTP routing, middleware pipelines, request parsing, and response formatting (`src/app.js`). *Note:* Express v5 automatically forwards rejected promises from `async` route handlers to `errorHandler`, though our route handlers also wrap calls in `try { ... } catch (err) { next(err) }`.
- **API & REST API:** An Application Programming Interface; a **REST API** exposes resources (`/projects`, `/scans`, `/deployment-scans`, `/admin/users`) over HTTP using standard verbs (`GET`, `POST`, `PATCH`, `DELETE`), stateless requests, and JSON payloads with meaningful HTTP status codes.
- **Middleware:** Functions with signature `(req, res, next)` (or `(err, req, res, next)` for error handlers) that execute sequentially before or after route handlers (`cors`, `express.json`, `cookieParser`, `authLimiter`, `requireDatabase`, `requireAuth`, `requireAdmin`, `validateObjectIds`, `scanLimiter`, `validatePackagePayload`, `errorHandler`).
- **Routing:** Mapping HTTP method + URL path patterns to handler functions using `express.Router()` (`src/routes/*.routes.js`).
- **Controller:** Layer focused strictly on HTTP transport (extracting `req.body`/`req.params`, setting cookies, picking status codes). In DriftLogg, `src/controllers/auth.controller.js` is a dedicated controller, while newer feature routes keep thin inline handlers in `src/routes/*.routes.js`.
- **Service Layer:** Framework-agnostic business logic and database operations (`src/services/*.js`). Services accept `(actor, ...)` rather than `(req, res)` so they can be reused by both HTTP routes and CLI scripts (`scripts/db-demo.js`) and tested directly (`tests/services.test.js`).
- **Utility Functions:** Small reusable helpers with no DB model state (`src/utils/errors.js` for `AppError`/`slugify`/`assertObjectId`, and `src/utils/token.js` for JWT/cookies).
- **`req` and `res`:** Express wrappers around Node's incoming HTTP request (`req.body`, `req.params`, `req.query`, `req.cookies`, plus `req.user` attached by `requireAuth`) and outgoing HTTP response (`res.status(code).json(data)`, `res.cookie(...)`, `res.clearCookie(...)`).
- **`req.body` vs. Route Parameters (`req.params`) vs. Query Parameters (`req.query`):**
  - `req.body`: Parsed JSON payload sent in `POST`/`PATCH` requests (e.g. `{ name, email, password }` in `/api/auth/register`).
  - `req.params`: Dynamic URL path segments (e.g. `:projectId` in `/api/projects/:projectId`, `:scanId` in `/api/scans/:scanId`, validated by `validateObjectIds`).
  - `req.query`: Optional URL query string key-values (e.g. `?limit=50&skip=0` in `GET /api/projects/:projectId/scans` and `GET /api/admin/users`).
- **`next()`:** Passes control to the next middleware/route in the stack; calling `next(err)` skips all normal routes and jumps directly to the 4-argument `errorHandler(error, req, res, next)`.
- **HTTP Status Codes Used in DriftLogg:**
  - `200 OK`: Successful read, login, logout, profile update, or delete.
  - `201 Created`: User registered, project created, scan/deployment-scan queued.
  - `400 Bad Request`: Missing fields, invalid ObjectId, invalid GitHub URL, oversized package JSON, Mongoose `ValidationError`/`CastError`, malformed JSON body.
  - `401 Unauthorized`: Missing/invalid/expired JWT cookie, wrong login credentials, deactivated/deleted user.
  - `403 Forbidden`: Authenticated user lacks role/workspace/project permission (`requireAdmin`, `access.service.js`).
  - `404 Not Found`: Unknown `/api/*` route, or target Project/Scan/User/Workspace/Membership doesn't exist.
  - `409 Conflict`: Duplicate project name in workspace, duplicate slug retry exhausted, removing last `team_admin`, completing an already completed/failed scan, or generic MongoDB `11000` duplicate key.
  - `500 Internal Server Error`: Unexpected unhandled exception (sanitized in `errorHandler`).
  - `503 Service Unavailable`: MongoDB disconnected (`requireDatabase` or `/api/health` degraded).
- **HTTP Methods Used:** `GET` (read), `POST` (create/login/logout/trigger scan), `PATCH` (partial update: `PATCH /api/auth/profile`), `DELETE` (remove: `DELETE /api/projects/:projectId`). *(Note: `PUT` is listed in `app.js` CORS `methods`, though no `PUT` routes are defined.)*

## 6.2 Architecture Comparisons

| Comparison | Distinction in DriftLogg |
|---|---|
| **Routes vs. Controllers** | Routes define URL paths & attach middleware (`auth.routes.js`); controllers parse HTTP input & format responses (`auth.controller.js`). |
| **Controllers vs. Services** | Controllers know HTTP (`req`, `res`, cookies, status codes); services know domain rules & MongoDB (`registerUser`, `createProject`, `startScan`) and never touch `res`. |
| **Middleware vs. Controllers** | Middleware runs *cross-cutting* checks across many routes (`requireAuth`, `requireDatabase`, `validateObjectIds`); controllers/route handlers execute the *endpoint-specific* action. |
| **AuthN vs. AuthZ Middleware** | `requireAuth` authenticates the JWT cookie and loads `req.user`; `requireAdmin` (and `access.service.js`) authorizes whether `req.user` has permission. |
| **Sync vs. Async Code** | Synchronous functions (`slugify`, `scoreDependencies`, `isSuperAdmin`) block momentarily on CPU; asynchronous functions (`connectDatabase`, `User.findById`, `fetch`) return Promises and yield to Node's event loop so other requests aren't blocked. |
| **Promises vs. `async/await`** | `async/await` is syntactic sugar over Promises used across all DB services. Raw Promises (`Promise.all`, `Promise.allSettled`, `setImmediate` Promise wrapper in `scan.runner.js`) are used when running operations concurrently or flushing logs (`flushChain` in `scan.logger.js`). |
| **Local `try/catch` vs. Centralized `errorHandler`** | Route handlers catch errors and forward them via `next(err)` (or throw `AppError` directly) so **one** `errorHandler` in `middleware/database.js` formats all HTTP error JSON consistently. Local `try/catch` inside services (`user.service.js`, `project.service.js`, `scan.service.js`) is only used to translate specific DB errors (like `11000` -> `409`) or roll back partial writes. |

---

# PART 7: API Flow and Actual Endpoints

## 7.1 Complete Endpoint Inventory (Every Route in `server/src/routes/`)

| HTTP Method | Full Endpoint | Purpose | Auth Required? | Middleware / Handler | Database Models Used |
|---|---|---|---|---|---|
| `GET` | `/api/health` | Check API & MongoDB connectivity (`ping()`) | No | `health.routes.js` | *(uses `mongoose.connection.db`)* |
| `POST` | `/api/auth/register` | Register user + auto-create personal workspace + set JWT cookie | No | `authLimiter`, `requireDatabase` -> `auth.controller.register` -> `registerUser` | `User`, `Workspace`, `Membership` |
| `POST` | `/api/auth/login` | Authenticate email/password + set JWT cookie | No | `authLimiter`, `requireDatabase` -> `auth.controller.login` -> `verifyCredentials` | `User` |
| `POST` | `/api/auth/logout` | Clear JWT `"token"` cookie (works even if DB is down) | No | `auth.controller.logout` | None |
| `GET` | `/api/auth/me` | Return current logged-in user (no password) | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth` -> `auth.controller.me` | `User` (via `requireAuth`) |
| `GET` | `/api/auth/summary` | Return user's project/scan counts, monthly quota (`25`), `risksResolved` | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth` -> `auth.controller.summary` -> `getUserSummary` | `User`, `Project`, `Membership`, `Scan`, `RiskReport` |
| `PATCH` | `/api/auth/profile` | Update `name` and/or `timezone` of current user | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth` -> `auth.controller.updateProfile` -> `updateUserProfile` | `User` |
| `GET` | `/api/projects` | List non-archived projects user owns or belongs to (or all for Super Admin) | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth` -> `listProjectsForUser` | `Project`, `Membership` |
| `POST` | `/api/projects` | Create a new project in a workspace (defaults to personal workspace) | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth` -> `validateGitHubRepoUrl` -> `createProject` | `Workspace`, `Membership`, `Project` |
| `GET` | `/api/projects/:projectId` | Get a single project (with access check) | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds("projectId")` -> `getProjectForUser` | `Project`, `Membership` |
| `DELETE` | `/api/projects/:projectId` | Permanently delete project + its scans, dependencies & risk reports | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds("projectId")` -> `deleteProject` | `Project`, `Membership`, `RiskReport`, `Dependency`, `Scan` |
| `POST` | `/api/projects/:projectId/analyze` | Trigger 4-stage dependency risk scan in background | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds`, `scanLimiter`, `validatePackagePayload` -> `triggerScan` | `Project`, `Membership`, `Scan`, `Dependency` (+ `PackageCache`, `RiskReport` async) |
| `POST` | `/api/projects/:projectId/scans` | Alias for `/analyze` matching frontend contract | **Yes** (`requireAuth`) | Same as `/analyze` | Same as `/analyze` |
| `GET` | `/api/projects/:projectId/scans` | List scan history for a project (`?limit=&skip=`) | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds` -> `listProjectScans` | `Project`, `Membership`, `Scan` |
| `GET` | `/api/scans/:scanId` | Poll single dependency scan status, summary, and logs | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds("scanId")` -> `getScanForUser` | `Scan`, `Project`, `Membership` |
| `GET` | `/api/projects/:projectId/report` | Get `RiskReport[]` for project's latest completed scan | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds` -> `getLatestProjectReport` | `Project`, `Membership`, `Scan`, `RiskReport` |
| `POST` | `/api/projects/:projectId/deployment-scan` | Trigger 5-stage deployment error pipeline scan in background | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds`, `scanLimiter` -> `deployment.routes` | `Project`, `Membership`, `DeploymentScan` |
| `GET` | `/api/deployment-scans/:scanId` | Poll deployment scan status, findings, fixPlan, and logs | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds("scanId")` -> `deployment.routes` | `DeploymentScan`, `Project`, `Membership` |
| `GET` | `/api/projects/:projectId/deployment-report` | Get latest completed `DeploymentScan` for project | **Yes** (`requireAuth`) | `requireDatabase`, `requireAuth`, `validateObjectIds` -> `deployment.routes` | `Project`, `Membership`, `DeploymentScan` |
| `GET` | `/api/admin/stats` | Platform-wide totals (`totalUsers`, `totalTeams`, `totalProjects`, `totalScans`, `highRiskCount`) | **Yes** (`requireAuth` + `requireAdmin`) | `requireDatabase`, `requireAuth`, `requireAdmin` -> `getSystemStats` | `User`, `Workspace`, `Project`, `Scan` |
| `GET` | `/api/admin/users` | Paginated list of all users (`?limit=&skip=`, no passwords) | **Yes** (`requireAuth` + `requireAdmin`) | `requireDatabase`, `requireAuth`, `requireAdmin` -> `listUsers` | `User` |
| `GET` | `/api/admin/projects` | List all projects across all workspaces (with populated `workspace` & `user`) | **Yes** (`requireAuth` + `requireAdmin`) | `requireDatabase`, `requireAuth`, `requireAdmin` -> `listAllProjects` | `Project`, `Workspace`, `User` |

*(Note: Remember from our earlier observation that service functions in `workspace.service.js`, `project.service.js` (`updateProject`, `archiveProject`), `report.service.js` (`getScanReports`, `getPackageRiskHistory`, `getProjectRiskTrend`), `user.service.js` (`setUserRole`, `deactivateUser`), and `stats.service.js` (`listAllWorkspaces`) exist and are tested in `tests/services.test.js`, even though HTTP routes for them are not yet mounted.)*

## 7.2 Detailed End-to-End Execution Flows with Real Examples

### Example A: `POST /api/auth/register`
- **Request:**
  ```json
  { "name": "Alex Mercer", "email": "alex@example.com", "password": "Password123" }
  ```
- **Flow:**
  1. `cors` -> `express.json` -> `cookieParser` -> `authLimiter` -> `requireDatabase`.
  2. `auth.controller.register` validates fields -> calls `registerUser`.
  3. `registerUser` checks `User.exists({ email: "alex@example.com" })`, hashes password with `bcrypt` (10 rounds), saves `User`, then calls `createWorkspace` (`"Alex Mercer's workspace"`, `isPersonal: true`) + creates `Membership` (`role: "team_admin"`).
  4. `sendTokenCookie(res, user)` sets `Set-Cookie: token=<jwt>; HttpOnly; Path=/; SameSite=Lax` (in dev).
- **Response (`201 Created`):**
  ```json
  {
    "_id": "65e23910f1a2b3c4d5e6f7a8",
    "name": "Alex Mercer",
    "email": "alex@example.com",
    "role": "user",
    "isActive": true,
    "timezone": "UTC",
    "twoFactorEnabled": false,
    "createdAt": "2026-11-29T10:00:00.000Z",
    "updatedAt": "2026-11-29T10:00:00.000Z"
  }
  ```

### Example B: `POST /api/projects`
- **Request (with `Cookie: token=...`):**
  ```json
  {
    "name": "checkout-api",
    "sourceType": "github",
    "repositoryUrl": "https://github.com/acme/checkout-api"
  }
  ```
- **Flow:**
  1. `requireDatabase` -> `requireAuth` (sets `req.user`).
  2. `project.routes.js` normalizes `"github"` -> `"github_repo"`, validates URL with `validateGitHubRepoUrl(repositoryUrl)`.
  3. `createProject` fetches `getPersonalWorkspace(req.user._id)` (since `workspaceId` wasn't passed), checks `assertCanViewWorkspace`, inserts `Project` (`status: "pending"`).
- **Response (`201 Created`):** Returns the `Project` document JSON including virtuals (`"source": "GitHub"`, `"detail": "acme/checkout-api"`, `"deps": 0`, `"high": 0`, `"medium": 0`, `"low": 0`).

### Example C: `GET /api/projects/:projectId/report`
- **Flow:**
  1. `requireDatabase` -> `requireAuth` -> `validateObjectIds("projectId")`.
  2. `getLatestProjectReport(req.user, projectId)` authorizes access via `getProjectForUser`, queries `Scan.findOne({ project: project._id, status: "completed" }).sort({ scanNumber: -1 })`.
  3. If no completed scan exists, returns `[]`. Otherwise returns `RiskReport.find({ scan: latest._id }).sort({ riskScore: -1, packageName: 1 })`.

---

# PART 8: Database Indexes, Validation, and Data Integrity

## 8.1 What Is an Index & Why Do We Need Them?

Without an index, MongoDB must perform a **Collection Scan (`COLLSCAN`)**—reading every single document in the collection one by one (`O(N)`). An **index** is a separate, compact **B-tree** data structure storing sorted field values and pointers to the actual documents, turning lookups into fast **`O(log N)`** tree traversals (`IXSCAN`) and enforcing uniqueness at the database level.

## 8.2 Complete Inventory of Actual Indexes in Our 9 Models

| Model (Collection) | Index Key(s) & Direction | Index Type Used | Purpose in Our Code |
|---|---|---|---|
| `User` (`users`) | `{ email: 1 }` | **Unique single-field** | Fast login lookup (`findOne({ email })`) & blocks duplicate emails |
| `User` (`users`) | `{ role: 1, createdAt: -1 }` | **Compound** | Admin user queries sorted newest first |
| `Workspace` (`workspaces`) | `{ slug: 1 }` | **Unique single-field** | Fast slug lookup & global slug uniqueness |
| `Workspace` (`workspaces`) | `{ owner: 1 }` | **Single-field** | `getPersonalWorkspace(userId)` |
| `Membership` (`memberships`) | `{ workspace: 1, user: 1 }` | **Compound Unique** | At most one membership per user per workspace |
| `Membership` (`memberships`) | `{ user: 1, status: 1 }` | **Compound** | *"Which active workspaces does this user belong to?"* |
| `Membership` (`memberships`) | `{ workspace: 1, status: 1, role: 1 }` | **Compound** | *"Count/list active team_admins in workspace"* |
| `Project` (`projects`) | `{ user: 1 }` | **Single-field** | Owner lookup |
| `Project` (`projects`) | `{ workspace: 1, name: 1 }` | **Compound Unique + Collation + Partial** | Case-insensitive unique names (`collation: { locale: "en", strength: 2 }`) ONLY when `workspace` exists (`partialFilterExpression: { workspace: { $exists: true } }`) |
| `Project` (`projects`) | `{ workspace: 1, isArchived: 1, updatedAt: -1 }` | **Compound** | Active workspace projects sorted by `updatedAt` |
| `Project` (`projects`) | `{ user: 1, updatedAt: -1 }` | **Compound** | User's projects sorted by `updatedAt` |
| `Scan` (`scans`) | `{ project: 1 }` | **Single-field** | Project scan lookup |
| `Scan` (`scans`) | `{ project: 1, scanNumber: -1 }` | **Compound Unique + Partial** | Unique sequential scan numbers when `scanNumber` exists (`partialFilterExpression: { scanNumber: { $exists: true } }`) |
| `Scan` (`scans`) | `{ project: 1, createdAt: -1 }` | **Compound** | Scan history newest first |
| `Scan` (`scans`) | `{ project: 1, status: 1, completedAt: -1 }` | **Compound** | Finding latest completed scan |
| `Scan` (`scans`) | `{ workspace: 1, createdAt: -1 }` | **Compound** | Team scan history |
| `Scan` (`scans`) | `{ triggeredBy: 1, createdAt: -1 }` | **Compound** | Scans started by a user |
| `Dependency` (`dependencies`) | `{ project: 1 }` | **Single-field** | Fast cleanup in `deleteProject` |
| `Dependency` (`dependencies`) | `{ scan: 1, name: 1, dependencyType: 1 }` | **Compound Unique + Partial** | One row per package & section per scan, only when `scan` exists |
| `Dependency` (`dependencies`) | `{ project: 1, name: 1, createdAt: -1 }` | **Compound** | Package version timeline inside a project |
| `RiskReport` (`riskreports`) | `{ scan: 1 }` & `{ dependency: 1 }` | **Single-field** | Fast lookup by scan or dependency |
| `RiskReport` (`riskreports`) | `{ scan: 1, dependency: 1 }` | **Compound Unique** | Guarantees one report per dependency per scan |
| `RiskReport` (`riskreports`) | `{ scan: 1, riskScore: -1 }` | **Compound** | `getScanReports` / `getLatestProjectReport` highest risk first |
| `RiskReport` (`riskreports`) | `{ project: 1, packageName: 1, createdAt: -1 }` | **Compound** | `getPackageRiskHistory` |
| `RiskReport` (`riskreports`) | `{ workspace: 1, riskLevel: 1 }` | **Compound** | Team-wide high-risk filtering |
| `PackageCache` (`packagecaches`) | `{ cacheKey: 1 }` | **Unique single-field** | `O(log N)` cache lookup by `"npm:pkg@ver"` |
| `PackageCache` (`packagecaches`) | `{ expiresAt: 1 }` | **TTL Index** (`expireAfterSeconds: 0`) | MongoDB automatically deletes expired cache docs |
| `DeploymentScan` (`deploymentscans`) | `{ projectId: 1 }` & `{ status: 1 }` | **Single-field** | Fetching deployment scans/reports for a project |

> **Important Distinction (Sparse Index vs. Partial Index):**
> Our project **does NOT use `{ sparse: true }`** anywhere. Instead, it uses the more powerful **`partialFilterExpression`** (on `Project`, `Scan`, and `Dependency`)! Why? A `sparse: true` index skips documents where the indexed field is missing/null, whereas `partialFilterExpression: { workspace: { $exists: true } }` (or `{ scanNumber: { $exists: true } }`, `{ scan: { $exists: true } }`) lets us apply uniqueness *only* to documents matching an explicit condition—so handover calls like `Scan.create({ project })` (without `scanNumber`) or `Dependency.create({ project, name, version })` (without `scan`) never collide with each other!

## 8.3 Validation, Constraints, Race Conditions & Consistency

1. **Application-level Validation vs. Database-level Constraints:**
   - *Application-level (`express` / `Mongoose` schema):* Runs inside Node.js before sending data to MongoDB (`required`, `enum`, `min`/`max`, `match`, `minlength`/`maxlength`, `validatePackagePayload`, `validateGitHubRepoUrl`).
   - *Database-level (MongoDB):* Unique indexes (`email`, `slug`, `{ workspace, user }`, `{ project, scanNumber }`, `{ workspace, name }`, etc.) enforced atomically by the MongoDB storage engine. **Why both are needed:** Two concurrent requests can both pass an application-level `User.exists()` check at the exact same millisecond—only the database-level `unique` index (`E11000` error) truly prevents a duplicate!
2. **How Our Project Handles Race Conditions:**
   - **Parallel scans (`startScan` in `scan.service.js`):** If 4 requests call `startScan` simultaneously for the same project, all 4 might read `last.scanNumber = 0` and try to insert `scanNumber: 1`. One succeeds; the other 3 catch MongoDB error `code === 11000` inside a **5-attempt retry loop**, re-read the latest `scanNumber`, and cleanly insert `2`, `3`, and `4` (verified by `tests/services.test.js`).
   - **Parallel workspace slug creation (`createWorkspace` in `workspace.service.js`):** Retries up to 5 times if `error.code === 11000 && error.keyPattern?.slug`.
   - **Parallel dependency saves (`saveDependencies`):** Uses `Dependency.bulkWrite` with `upsert: true` and `$setOnInsert` so duplicate package inserts are idempotent.
3. **Compensating Rollbacks (Without Multi-Document Transactions):**
   Since standalone local MongoDB instances do not support multi-document ACID transactions (transactions require a Replica Set), our services use **compensating cleanups**:
   - In `registerUser()`: if `createWorkspace()` fails, `await User.deleteOne({ _id: user._id })` deletes the user.
   - In `createWorkspace()`: if `Membership.create()` fails, `await Workspace.deleteOne({ _id: workspace._id })` deletes the workspace.
   - In `completeScan()`: if `RiskReport.insertMany()` fails midway, `await RiskReport.deleteMany({ scan: scan._id })` cleans up partial reports for that scan and calls `failScan()`.

---

# PART 9: Database Scripts and Testing

## 9.1 Database Scripts (`server/scripts/`)

### 1. [`server/scripts/db-check.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/scripts/db-check.js)
- **Command:** `npm run db:check` (run inside `server/`)
- **Purpose:** Safe, **read-only** diagnostic script to verify `server/.env` connectivity and inspect database state without modifying any records.
- **Line-by-line behavior:**
  1. Calls `const connection = await connectDatabase()` (loads `.env`, connects, runs `initializeDatabase()`).
  2. Calls `await connection.db.admin().ping()` to verify live responsiveness.
  3. Prints `Connected to database "<name>" on <host>`.
  4. Loops over all 9 models in `models` and runs `await model.countDocuments()`, printing `<collectionName> <count> document(s)`.
  5. Queries the 5 newest scans (`Scan.find().sort({ createdAt: -1 }).limit(5).populate("project", "name")`) and prints project name, `#scanNumber`, `status`, and `high/medium/low` counts.
  6. Catches connection errors and prints `connectionHint(error)`, setting `process.exitCode = 1`.
  7. In `finally`, disconnects cleanly if `mongoose.connection.readyState !== 0`.

### 2. [`server/scripts/db-demo.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/scripts/db-demo.js)
- **Commands:**
  - `npm run db:demo` -> inserts demo users, team, project, and **1 new scan** per run.
  - `npm run db:demo:remove` -> passes `--remove` flag to delete **only** the demo data (`@driftlogg.local` emails) without touching real user data.
- **Purpose:** Lets developers/evaluators inspect populated collections (`users`, `workspaces`, `memberships`, `projects`, `scans`, `dependencies`, `riskreports`) in MongoDB Compass, and demonstrates sequential scan history (`#1`, `#2`, `#3`...) by varying risk scores across runs (`fakeResults(scan.scanNumber)`).
- **Important implementation details:**
  - Uses real service functions (`registerUser`, `createWorkspace`, `addMember`, `createProject`, `startScan`, `markScanProcessing`, `completeScan`) rather than raw inserts, so password hashing, personal workspaces, memberships, and `Project.latestScan` snapshots are all authentic.
  - `removeDemoData()` finds demo users by `DEMO_EMAIL` (`"demo.developer@driftlogg.local"`) and `DEMO_ADMIN_EMAIL` (`"demo.teamadmin@driftlogg.local"`), collects their workspaces and projects, and deletes in reverse dependency order (`RiskReport` -> `Dependency` -> `Scan` -> `Project` -> `Membership` -> `Workspace` -> `User`).

## 9.2 Automated Testing Architecture (`server/tests/`)

- **Test Runner:** Node.js built-in `node:test` + `node:assert/strict`, executed sequentially via:
  ```json
  "test": "node --test --test-concurrency=1 tests/*.test.js"
  ```
- **What are Unit Tests vs. Integration Tests?**
  - **Unit Tests:** Test isolated functions/classes with no real HTTP server or external network (e.g., `connectionHint`, `getDbNameFromUri`, `validateGitHubRepoUrl`, `scoreDependencies`, `RepoSnapshot`).
  - **Integration Tests:** Test multiple layers working together—Express routes + middleware + services + Mongoose models + a real MongoDB engine (e.g., `auth.test.js`, `phase1_routes.test.js`, `phase4_e2e_scan_pipeline.test.js`, `deployment_routes.test.js`).
- **What is `mongodb-memory-server` (`v11.3.0`)?**
  Spins up a real, temporary, ephemeral `mongod` binary in RAM/temp storage per test suite (`connectTestDb()` in [`tests/helpers/testDb.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/helpers/testDb.js)).
  - **Why use it instead of MongoDB Atlas for tests?**
    1. Tests never corrupt or delete real development/production Atlas data.
    2. Tests run offline, deterministically, and fast without Atlas network latency.
    3. Safety guard in `testDb.js`: if `TEST_MONGO_URI` is provided to test against a real MongoDB server, `testDb.js` **refuses to run** unless the database name ends with `_test` (because `connectTestDb` and `disconnectTestDb` call `dropDatabase()`!).
- **What is `supertest` (`v7.3.2`)?**
  Allows sending simulated HTTP requests (`request(app).post("/api/auth/register")...`) directly to `createApp()` in memory, checking status codes, JSON bodies, and `Set-Cookie` headers without needing to start `server.js` on port `5000`.
- **How tests verify validation and relationships:**
  - `models.test.js` explicitly tests `ValidationError` on invalid emails/roles/statuses/scores, duplicate key `11000` errors on `User.email`, `Workspace.slug`, `Membership { workspace, user }`, `Project { workspace, name }` (case-insensitive!), `Scan { project, scanNumber }`, `Dependency { scan, name, dependencyType }`, and `RiskReport` immutability (`updateOne` / `findOneAndUpdate` rejection + ignored `.save()` changes).
  - `services.test.js` tests personal workspace auto-creation, last `team_admin` protection (`409`), Developer/Team Admin/Super Admin visibility, parallel scan numbering (`Promise.all` of 4 scans -> `[1, 2, 3, 4]`), and `deleteProject` cascading cleanup.

### Complete Test File Coverage (`npm test` Observed Result: 112 Tests, 46 Suites, 112 Passed, 0 Failed)

| Test File | What It Tests |
|---|---|
| [`tests/helpers/testDb.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/helpers/testDb.js) | Shared `connectTestDb`, `clearCollections`, `disconnectTestDb` helper (`MongoMemoryServer` or `*_test` URI) |
| [`tests/connection.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/connection.test.js) | URI parsing, credential redaction, missing/placeholder `MONGO_URI` rejection, Atlas `connectionHint`, collection/index creation, safe re-initialization |
| [`tests/models.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/models.test.js) | Schema defaults, bcrypt hashing, JSON password redaction, unique indexes, collation, immutable `RiskReport` |
| [`tests/auth.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/auth.test.js) | `/register`, `/login`, `/me`, `/logout`, `/summary`, `/profile`, `httpOnly` cookie flags, JWT payload `{ id, role }` + 7d expiry, CORS, `requireAdmin`, prod secret check |
| [`tests/health.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/health.test.js) | `GET /api/health` (200 connected, 503 disconnected), `errorHandler` status mapping, `503` on `/api/projects` when DB is down |
| [`tests/services.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/services.test.js) | Workspaces, memberships, 3-tier permissions, scan history, reports, failures, parallel scans, archive & delete |
| [`tests/phase1_routes.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/phase1_routes.test.js) | `validateGitHubRepoUrl` SSRF defense, `/api/projects`, `/api/scans`, `/api/admin` routes, auth & role enforcement |
| [`tests/phase2_analyzer_ingest_security.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/phase2_analyzer_ingest_security.test.js) | Stage 1 lockfile v1/v2/v3 & GitHub ingest + Stage 2 OSV/CISA KEV/EPSS security sweep (mocked `globalThis.fetch`) |
| [`tests/phase3_analyzer_enrich_scoring.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/phase3_analyzer_enrich_scoring.test.js) | `PackageCache` TTL read/write, Stage 3 npm/`deps.dev`/e18e enrichment, Stage 4 deterministic scoring engine |
| [`tests/phase4_e2e_scan_pipeline.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/phase4_e2e_scan_pipeline.test.js) | Full async HTTP -> `scan.runner` -> 4-stage analyzer -> `RiskReport` persistence -> polling & failure paths |
| [`tests/deployment_routes.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/deployment_routes.test.js) | `POST /deployment-scan`, `GET /deployment-scans/:scanId`, `GET /deployment-report`, background execution & cross-user 403 isolation |
| [`tests/deploy_pipeline.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/deploy_pipeline.test.js) | `RepoSnapshot` immutability & all 5 stages + Render/Vercel/Docker platform rules of `src/deploy/` |

**What is NOT directly tested or mocked:**
- External HTTP APIs (GitHub, OSV, CISA KEV, EPSS, npm, `deps.dev`) are mocked via `globalThis.fetch` in Phase 2–4 tests rather than hitting live internet APIs.
- `DeploymentScan` schema validation is tested via `deployment_routes.test.js` and `connection.test.js` (collection creation), not as a separate block inside `models.test.js`.
- `scripts/db-check.js` and `scripts/db-demo.js` are manual CLI scripts, not part of `npm test`.
- `workspace.service.js` HTTP endpoints don't exist yet, so workspace/membership operations are tested at the service level (`services.test.js`), not via Supertest HTTP calls.

---

# PART 10: Security and Environment Configuration

## 10.1 Environment Variables Used in `server/`

*(No secret values from `server/.env` are included here.)*

| Variable | Where Read | Required? | Default | Purpose |
|---|---|---|---|---|
| `MONGO_URI` | `src/config/env.js` -> `db.js` | **Yes** | `""` (throws error if empty or placeholder) | MongoDB Atlas or local connection string |
| `MONGO_DB_NAME` | `src/config/env.js` -> `db.js` | No | URI path DB name, else `"driftlogg"` | Overrides target database name |
| `DNS_SERVERS` | `src/config/env.js` -> `db.js` | No | `""` (array `[]`) | Comma-separated DNS servers (e.g. `8.8.8.8,1.1.1.1`) for Atlas SRV lookups |
| `PORT` | `src/config/env.js` -> `server.js` | No | `5000` | Port Express listens on |
| `CLIENT_URL` (`CLIENT_ORIGIN` alias) | `src/config/env.js` -> `app.js` | No | `"http://localhost:5173"` | Comma-separated allowed frontend CORS origins |
| `JWT_SECRET` | `src/config/env.js` -> `token.js` | **Yes in prod** | `DEV_JWT_SECRET` in dev; throws in prod | HMAC secret for signing & verifying JWTs |
| `NODE_ENV` | `env.js`, `token.js`, `security.js` | No | `"development"` | Controls cookie `Secure`/`SameSite`, `JWT_SECRET` strictness, rate-limit skipping in `"test"` |
| `GITHUB_TOKEN` (`GH_TOKEN` in `deploy.ingest.stage.js`) | `analyzer/ingest.stage.js`, `deploy.ingest.stage.js` | No | `undefined` | Optional GitHub PAT to raise GitHub REST API rate limits from 60/hr to 5,000/hr |
| `TEST_MONGO_URI` | `tests/helpers/testDb.js` | No | In-memory `MongoMemoryServer` | Optional external MongoDB test server (must end in `_test`) |
| `TEST_RATE_LIMIT` | `src/middleware/security.js` | No | `undefined` | Set `"true"` to enable `authLimiter`/`scanLimiter` during `NODE_ENV=test` |

## 10.2 Why `.env` and `.gitignore` Matter

- **Why not hardcode credentials?** Hardcoding `MONGO_URI` or `JWT_SECRET` in `.js` files exposes database admin passwords and token-forging keys to everyone who clones the Git repository, and makes switching between dev/staging/production require code edits.
- **How `.gitignore` protects secrets:** Root [`.gitignore`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/.gitignore) contains `.env`, `.env.*`, `.env*`, and `!.env.example`, ensuring `server/.env` is never tracked or pushed to GitHub while `server/.env.example` (placeholders only) is committed.
- **URI Credential Redaction:** `db.js` exports `redactUri(uri)` to mask `//user:pass@` -> `//****:****@` so credentials are never printed in logs.

## 10.3 Implemented Security Measures vs. Alternatives

| Security Control | Status in DriftLogg | Actual Implementation |
|---|---|---|
| **Password Hashing** | Implemented | `bcryptjs` (`BCRYPT_ROUNDS = 10`) in `User.js`; `toJSON` deletes `password`; `.select("-password")` in `auth.js` & `user.service.js`. |
| **HTTP-Only JWT Cookies** | Implemented | `token.js`: `httpOnly: true`, `secure: isProduction()`, `sameSite: prod ? "none" : "lax"`. |
| **CORS Allowlist** | Implemented | `app.js`: explicit `origin` array from `CLIENT_URL`, `credentials: true` (never `*`). |
| **Rate Limiting** | Implemented | `security.js`: `authLimiter` (20 req / 15 min per IP on `/login` & `/register`), `scanLimiter` (15 scans / 15 min per user on scan trigger routes). |
| **SSRF URL Validation** | Implemented | `security.js`: `validateGitHubRepoUrl` restricts URLs strictly to `https://github.com/<owner>/<repo>` with no query/hash/credentials/traversal. |
| **Payload Size Limits** | Implemented | `express.json({ limit: "1mb" })` in `app.js` + `validatePackagePayload` (200 KB `package.json`, 5 MB `package-lock.json` — *note: if `express.json` caps total body at 1 MB, a >1 MB `packageLockJson` would actually hit Express's `1mb` JSON limit before reaching `validatePackagePayload`!*). |
| **Log Secret Redaction** | Implemented | `scan.logger.js` `sanitizeMeta()` replaces keys containing `token`, `authorization`, `auth`, `secret`, `password`, `cookie`, `key`, `github_token` with `"[REDACTED]"`. |
| **Helmet (HTTP Security Headers)** | **NOT implemented** | `helmet` is not installed in `package.json` or used in `app.js`. As a production enhancement, adding `app.use(helmet())` would add headers like `X-Content-Type-Options: nosniff`, `X-Frame-Options`, and `Strict-Transport-Security`. |
| **NoSQL Operator Sanitization (`$gt`, `$ne` in req.body)** | **Partially mitigated by schema/types, no `express-mongo-sanitize`** | `user.service.js` explicitly wraps inputs in `String(email)`, `String(password)`, `typeof name === "string"`, and `validateObjectIds` checks ObjectIds, mitigating `$ne` login bypasses, though no dedicated `express-mongo-sanitize` middleware is installed. |

---

# PART 11: Important Database Queries and Mongoose Methods

## 11.1 Methods Actually Used in `server/src/` and `server/scripts/`

| Method | What It Does & Return Value | Real Example from Our Codebase | Alternative |
|---|---|---|---|
| **`find(filter)`** | Queries multiple documents matching `filter`. Returns a `Query` resolving to an `Array` of Mongoose documents (empty `[]` if none). | `Project.find(filter).sort({ updatedAt: -1 })` (`project.service.js`) | `aggregate([{ $match: filter }])` |
| **`findOne(filter)`** | Returns the first matching document (or `null` if none). | `User.findOne({ email: ..., isActive: true })` (`user.service.js`) | `find(filter).limit(1)` (returns array) |
| **`findById(id)`** | Shorthand for `findOne({ _id: id })`. Returns document or `null`. | `User.findById(decoded.id).select("-password")` (`auth.js`) | `findOne({ _id: id })` |
| **`create(doc)`** | Instantiates `new Model(doc)`, runs validators/hooks, and saves to MongoDB. Returns saved document. | `Scan.create({ project: project._id, ... })` (`scan.service.js`) | `new User(...).save()` (needed when calling `await user.setPassword(...)` first) |
| **`doc.save()`** | Persists changes on an existing (or `new`) Mongoose document, running full schema validation and middleware. Returns saved document. | `await user.save()` (`user.service.js`), `await scan.save()` (`scan.service.js`) | `updateOne` / `findByIdAndUpdate` |
| **`findByIdAndUpdate(id, update, opts)`** | Atomically updates a single document by `_id` in MongoDB. Returns the old (default) or updated doc (`new: true` / `returnDocument: 'after'`). | `Scan.findByIdAndUpdate(scanId, { $push: { logs: { $each: batch } } }, { timestamps: false })` (`scan.logger.js`) | `findById` + mutate + `save()` |
| **`findOneAndUpdate(filter, update, opts)`** | Atomically finds and updates (or upserts) a single document matching `filter`. | `Membership.findOneAndUpdate({ workspace, user }, { $set: ... }, { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true })` (`workspace.service.js`) | `findOne` + `create`/`save` (not atomic) |
| **`updateOne(filter, update, opts)`** | Updates the first matching document without returning the full document (faster, less bandwidth). Returns `{ acknowledged, modifiedCount, upsertedCount }`. | `PackageCache.updateOne({ cacheKey }, { $set: ... }, { upsert: true })` (`enrich.stage.js`) | `findOneAndUpdate` when updated doc is needed |
| **`deleteOne(filter)`** | Deletes the first document matching `filter`. Returns `{ deletedCount }`. | `await Project.deleteOne({ _id: project._id })` (`project.service.js`) | `findByIdAndDelete` |
| **`deleteMany(filter)`** | Deletes all documents matching `filter`. Used for cascading cleanup and partial-write rollback. Returns `{ deletedCount }`. | `await RiskReport.deleteMany({ project: project._id })` (`project.service.js`) | Looping `deleteOne` (much slower) |
| **`countDocuments(filter)`** | Counts documents matching `filter` using indexes where possible. Returns a `Number`. | `Membership.countDocuments({ workspace, status: "active", role: "team_admin", user: { $ne: userId } })` (`workspace.service.js`) | `find(filter).length` (wastes memory & bandwidth) |
| **`exists(filter)`** | Checks if at least one document matches (only fetches `_id`). Returns `{ _id }` or `null`. | `await User.exists({ email: normalizedEmail })` (`user.service.js`), `await Dependency.exists(...)` (`scan.service.js`) | `countDocuments(filter) > 0` |
| **`distinct(field)`** | Returns an array of unique values for `field` across matching documents. | `Membership.find({ user: actor._id, status: "active" }).distinct("workspace")` (`project.service.js`) | `find().select(...)` + JS `Set` |
| **`insertMany(docs, opts)`** | Batch-inserts an array of documents in one round-trip, running Mongoose validation on each. | `await RiskReport.insertMany(documents, { ordered: true })` (`scan.service.js`) | Calling `create()` in a loop (N round-trips) |
| **`bulkWrite(ops, opts)`** | Executes mixed batch write operations (`updateOne` with `upsert: true` + `$setOnInsert`) in one DB round-trip. | `await Dependency.bulkWrite(operations, { ordered: false })` (`scan.service.js`) | Multiple sequential `updateOne` calls |
| **`sort()` / `skip()` / `limit()`** | Query modifiers for ordering and offset pagination. | `Scan.find({ project }).sort({ scanNumber: -1 }).skip(skip).limit(Math.min(limit, 200))` (`scan.service.js`) | Cursor pagination (`_id < lastId`) |
| **`select(fields)`** | Projection: includes (`"scanNumber completedAt"`) or excludes (`"-password"`) fields transferred from MongoDB. | `User.findById(decoded.id).select("-password")` (`auth.js`) | Returning full doc and filtering in JS |
| **`populate(path, select)`** | Resolves `ObjectId` references by running a secondary `$in` query and attaching referenced docs. | `.populate("workspace", "name slug").populate("user", "name email")` (`stats.service.js`) | Separate manual `find({ _id: { $in } })` |
| **`aggregate(pipeline)`** | Runs MongoDB's server-side Aggregation Pipeline (`$match`, `$group`, `$sum`) without pulling all docs into Node.js. | `Project.aggregate([{ $match: { isArchived: false } }, { $group: { _id: null, total: { $sum: "$summary.high" } } }])` (`stats.service.js`) | Fetching all projects into JS and summing |
| **`init()` / `createIndexes()` / `validate()`** | Collection creation, non-destructive index creation (`db.js`), and manual schema validation before `bulkWrite` (`scan.service.js`). | `await model.init(); await model.createIndexes()` (`db.js`) | `syncIndexes()` (dangerous: drops extra indexes) |

## 11.2 Methods NOT Used in Our Codebase (Useful Alternatives to Know for Viva)

- **`lean()`:** **NOT used anywhere in `server/`.** Tells Mongoose to skip creating heavy Mongoose Document instances (no `.save()`, no virtuals, no getters) and return plain JS objects—making read-only queries faster and lighter. *Why not used here?* `Project` relies on Mongoose virtuals (`source`, `detail`, `deps`, `high`, `medium`, `low`) in `toJSON`, and `User` relies on `toJSON` transform to strip `password` (calling `.lean()` would bypass `toJSON` virtuals and transforms!).
- **`findByIdAndDelete(id)`:** **NOT used in `server/`.** Combines finding and deleting a doc by `_id` and returns the deleted document. Our code uses `Project.deleteOne({ _id: project._id })` instead because `getProjectForUser()` already loaded and authorized the document beforehand.
- **`updateMany(filter, update)`:** **NOT used in `server/`.** Updates multiple documents matching a filter in one operation.

---

# PART 12: Counter Questions and Viva Preparation (70 Questions)

> **How to study each answer:** Read the **Spoken Viva Answer** first (that is your crisp 2–3 sentence answer to say out loud to your professor), then read the **Technical Deep Dive & Project Connection** so you can handle follow-up probing.

---

## Level 1: Basic Fundamentals (Questions 1–14)

### Q1. What is Node.js and why is it used for our backend?
- **Spoken Answer:** Node.js is an asynchronous, event-driven JavaScript runtime built on Chrome's V8 engine. We used it because it lets us use JavaScript across the entire MERN stack and handle concurrent I/O—like database queries and external API calls to npm, OSV, and GitHub—without blocking the server.
- **Technical & Project Connection:** In `server/package.json`, we run Node `>=20.19.0` with `"type": "module"` (ES Modules). Because DriftLogg fetches external vulnerability feeds and runs background scans (`scan.runner.js`, `deployment.runner.js`), Node's non-blocking event loop is ideal.

### Q2. What is Express.js and what role does it play in `server/src/app.js`?
- **Spoken Answer:** Express.js is a minimal web framework for Node.js that simplifies HTTP routing, middleware chaining, JSON parsing, and error handling. In `src/app.js`, Express (`v5.3.0`) wires together CORS, cookies, rate limiting, our 6 route modules, and our global `errorHandler`.
- **Technical & Project Connection:** Express 5 automatically forwards rejected Promises from `async` handlers to `errorHandler`, reducing boilerplate crashes.

### Q3. What is MongoDB and how does it differ from a relational database?
- **Spoken Answer:** MongoDB is a NoSQL document database that stores BSON (Binary JSON) documents inside collections instead of rigid tables and rows. Unlike MySQL, it does not require fixed table columns or migrations when nested structures like `Scan.logs` or `Project.packageJson` evolve.
- **Technical & Project Connection:** Storing flexible JSON objects like `Project.packageJson` (`Schema.Types.Mixed`), `RiskReport.evidence`, and `DeploymentScan.findings` is natural in MongoDB without complex join tables.

### Q4. What is Mongoose and what is an ODM?
- **Spoken Answer:** An ODM (Object Data Modeling library) maps JavaScript objects to documents in a NoSQL database. Mongoose (`v9.12.1`) is our ODM for MongoDB—it adds schemas, type validation, defaults, indexes, hooks, and `.populate()` on top of MongoDB's flexible storage.
- **Technical & Project Connection:** All 9 models in `src/models/` use `mongoose.Schema` and `mongoose.model`.

### Q5. What is the difference between a Mongoose Schema and a Mongoose Model?
- **Spoken Answer:** A Schema is the structural blueprint defining fields, data types, validators, and indexes, while a Model is the compiled constructor built from that schema that actually queries and writes to MongoDB.
- **Technical & Project Connection:** For example, `userSchema` in `src/models/User.js` defines `email`, `password`, and `setPassword()`, whereas `User = mongoose.model("User", userSchema)` runs `User.findOne()` and `User.create()`.

### Q6. What is a MongoDB Collection, Document, and Field?
- **Spoken Answer:** A collection is a group of related documents (like a SQL table, e.g., `users`), a document is one BSON record inside that collection (like a row), and a field is a key-value pair inside that document (like a column, e.g., `email: "alex@example.com"`).

### Q7. What is a MongoDB `ObjectId`?
- **Spoken Answer:** An `ObjectId` is MongoDB's default 12-byte (24-hex-character) unique identifier automatically assigned to `_id`. It embeds a timestamp, random machine/process bytes, and a counter so IDs are globally unique without central coordination.
- **Technical & Project Connection:** We validate route `:projectId` and `:scanId` parameters with `mongoose.isValidObjectId` in `validateObjectIds` (`middleware/database.js`) and `assertObjectId` (`utils/errors.js`).

### Q8. What is a REST API?
- **Spoken Answer:** A REST API is an architectural style for web services where clients interact with server resources using standard HTTP methods (`GET`, `POST`, `PATCH`, `DELETE`), stateless requests, and standard status codes like `200`, `201`, `400`, `401`, `403`, `404`, and `500`.

### Q9. What is Middleware in Express?
- **Spoken Answer:** Middleware is a function with `(req, res, next)` that runs between receiving an HTTP request and sending the response. It can inspect or modify `req`/`res`, end the request early (e.g., `401` in `requireAuth`), or pass control forward via `next()`.

### Q10. What is `dotenv` and why do we use `.env`?
- **Spoken Answer:** `dotenv` is a package that loads key-value configuration variables from a local `.env` file into `process.env`. We use `.env` so sensitive secrets like `MONGO_URI` and `JWT_SECRET` stay out of our source code and GitHub repository.
- **Technical & Project Connection:** `src/config/env.js` loads `server/.env` explicitly using `path.resolve` + `import.meta.url`.

### Q11. What is a JWT (JSON Web Token) and what are its three parts?
- **Spoken Answer:** A JWT is a digitally signed, URL-safe string used to securely prove a user's identity between requests. It has three Base64URL-encoded parts separated by dots: **Header** (algorithm/type), **Payload** (claims like `id`, `role`, `iat`, `exp`), and **Signature** (HMAC hash proving it wasn't tampered with).

### Q12. What is `bcrypt` (`bcryptjs`) and why do we hash passwords?
- **Spoken Answer:** `bcrypt` is an adaptive, salted password-hashing algorithm designed to be intentionally slow against brute-force attacks. We never store plain-text passwords because a database leak would immediately compromise every user's account.
- **Technical & Project Connection:** `User.js` uses `BCRYPT_ROUNDS = 10` (`bcryptjs`).

### Q13. What is the difference between Authentication and Authorization?
- **Spoken Answer:** Authentication verifies *who* the user is (`requireAuth` -> `401`), while Authorization checks *what* that user is permitted to access (`requireAdmin` or `access.service.js` -> `403`).

### Q14. What is CORS?
- **Spoken Answer:** Cross-Origin Resource Sharing (CORS) is a browser security policy that blocks frontend JavaScript on one origin (`http://localhost:5173`) from calling an API on another origin (`http://localhost:5000`) unless the server explicitly permits that origin via response headers.

---

## Level 2: Implementation Questions About DriftLogg (Questions 15–30)

### Q15. Trace how `server.js` starts up the backend step by step.
- **Spoken Answer:** First `server.js` validates `getJwtSecret()` (failing immediately in production if missing). Next it calls `connectDatabase()`, which validates `MONGO_URI`, connects Mongoose, and runs `initializeDatabase()` to create collections and indexes. Then it attaches disconnect/reconnect listeners, starts Express via `createApp().listen(env.port)`, and registers `SIGINT`/`SIGTERM` graceful shutdown handlers.

### Q16. How does `connectDatabase()` in `src/config/db.js` choose the database name?
- **Spoken Answer:** It checks `options.dbName`, then `env.mongoDbName`, then parses the database path from `MONGO_URI` via `getDbNameFromUri()`, and finally falls back to `DEFAULT_DB_NAME` (`"driftlogg"`).
- **Technical & Project Connection:** This guarantees we never accidentally write data into MongoDB's default `"test"` database when an Atlas URI omits `/driftlogg`.

### Q17. What does `initializeDatabase()` do and why did you write it instead of relying on `autoIndex: true`?
- **Spoken Answer:** `initializeDatabase()` loops through all 9 models in `src/models/index.js`, calls `model.init()` to ensure each collection exists, and calls `model.createIndexes()` to build missing indexes deterministically before the server accepts traffic.
- **Technical & Project Connection:** We pass `autoIndex: false` to `mongoose.connect()` so index creation doesn't happen unpredictably in the background, and `createIndexes()` catches codes `85`/`86` without ever dropping existing indexes or data.

### Q18. What happens inside `registerUser()` in `src/services/user.service.js`?
- **Spoken Answer:** It normalizes the email to lowercase, checks if the email already exists, hashes the password with 10 bcrypt rounds, saves the `User` with `role: "user"`, and automatically creates their personal `Workspace` and `team_admin` `Membership`—deleting the user if workspace creation fails so no half-registered user remains.

### Q19. How does `requireAuth` in `src/middleware/auth.js` work?
- **Spoken Answer:** It reads `req.cookies.token`, verifies the signature and expiry using `verifyToken()`, queries `User.findById(decoded.id).select("-password")`, verifies the user exists and `isActive !== false`, and attaches `req.user` before calling `next()`. Any failure returns `401`.

### Q20. What exact payload is stored inside our JWT and what is its lifetime?
- **Spoken Answer:** `signToken(user)` in `src/utils/token.js` signs `{ id: String(user._id), role: user.role }` with `expiresIn: "7d"` (7 days).

### Q21. How does `User.js` prevent the password hash from leaking to the client?
- **Spoken Answer:** In two layers: `User.js` defines a `toJSON` transform that runs `delete ret.password` whenever a User document is converted to JSON, and queries in `auth.js` and `user.service.js` explicitly use `.select("-password")` so the hash isn't even fetched from MongoDB.

### Q22. How does `Project.js` provide `source`, `detail`, `deps`, `high`, `medium`, and `low` fields without storing them twice?
- **Spoken Answer:** Those 6 fields are Mongoose **virtuals** (`projectSchema.virtual(...)`) computed dynamically from `sourceType`, `repositoryUrl`, and `summary`, and enabled in `toJSON: { virtuals: true }` so the React frontend gets the exact shape it expects without duplicating fields in MongoDB.

### Q23. How are `RiskReport` documents protected from tampering?
- **Spoken Answer:** Every field in `riskReportSchema` is marked `immutable: true` (so `.save()` ignores edits), AND a pre-query hook on `updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, and `findOneAndReplace` throws `"Risk reports are historical records and cannot be modified"`.

### Q24. How do `scan.routes.js` and `scan.runner.js` run a dependency scan without timing out the HTTP request?
- **Spoken Answer:** `POST /api/projects/:projectId/scans` synchronously creates a `"queued"` `Scan` document and immediately returns `201`. Meanwhile, `executeScanInBackground()` schedules the 4-stage analyzer via `setImmediate()`, logs progress to `Scan.logs`, saves `RiskReport`s, and updates `Project.latestScan`. The frontend polls `GET /api/scans/:scanId`.

### Q25. How does `PackageCache` work in Stage 3 (`enrich.stage.js`)?
- **Spoken Answer:** Before calling npm or `deps.dev`, `enrichDependencies` looks up `PackageCache.findOne({ cacheKey: "npm:<name>@<version>" })`. On a cache hit where `expiresAt > new Date()`, it skips external APIs; on a miss, it fetches metadata and upserts `PackageCache` with `expiresAt` 6 hours in the future, which MongoDB's TTL index deletes automatically upon expiry.

### Q26. How does `GET /api/health` verify the database is truly healthy?
- **Spoken Answer:** It checks `isDatabaseConnected()` (`mongoose.connection.readyState === 1`) and then executes `await mongoose.connection.db.admin().ping()`. If the ping succeeds it returns `200 { status: "ok", database: "connected" }`; otherwise `503` without exposing internal URIs or DB names.

### Q27. How does `requireDatabase` protect feature routes?
- **Spoken Answer:** Mounted globally via `app.use("/api", requireDatabase)` right before feature routes in `app.js`, it checks `isDatabaseConnected()`. If MongoDB is disconnected, it immediately calls `next(new AppError("Database is temporarily unavailable", 503))` instead of letting requests hang on Mongoose buffering.

### Q28. How does `errorHandler` in `src/middleware/database.js` convert database errors into HTTP responses?
- **Spoken Answer:** It maps `AppError` to its custom status, `mongoose.Error.ValidationError` to `400`, `mongoose.Error.CastError` to `400`, MongoDB duplicate key code `11000` to `409`, malformed JSON (`entity.parse.failed`) to `400`, and logs/masks all unexpected errors as `500 "Internal server error"`.

### Q29. What happens inside `stats.service.js` for `GET /api/admin/stats`?
- **Spoken Answer:** `assertSuperAdmin(actor)` checks `role === "admin"`, then `Promise.all` runs 4 `countDocuments()` queries (`User`, non-personal `Workspace`, non-archived `Project`, `Scan`) plus a `Project.aggregate` pipeline that sums `$summary.high` across active projects.

### Q30. How does `validateGitHubRepoUrl` in `src/middleware/security.js` prevent SSRF attacks?
- **Spoken Answer:** It strictly parses the URL with `new URL()` and allows only `https:` protocol, exact hostname `github.com`, no username/password, no query string (`?`) or hash (`#`), no `..` path traversal, and only canonical `owner/repo` (or `/tree/` or `/blob/` manifest) paths.

---

## Level 3: "Why Did You Use This?" — Design Decision Questions (Questions 31–44)

### Q31. Why did you use MongoDB instead of MySQL/PostgreSQL?
- **Spoken Answer:** DriftLogg stores deeply nested, variable-shape JSON documents—such as uploaded `package.json` manifests, `package-lock.json` trees, dynamic `RiskReport.evidence` arrays, `DeploymentScan.findings`, and `Scan.logs`. MongoDB stores these natively as BSON documents without rigid table migrations or EAV workarounds.
- **Trade-off:** We give up SQL's native multi-table `JOIN`s and built-in foreign-key cascades, so we handle cascading cleanup manually in `deleteProject()` and use Mongoose `.populate()`.

### Q32. Why did you use Mongoose instead of the native MongoDB Node.js driver?
- **Spoken Answer:** Native MongoDB has no built-in schema validation. Mongoose gives us strict field types, enums, regex validation, `toJSON` password stripping, virtuals on `Project`, pre-update immutability hooks on `RiskReport`, and `.populate()`, saving hundreds of lines of manual validation boilerplate.
- **Trade-off:** Slight memory/CPU overhead when Mongoose hydrates full Document objects (mitigable with `.lean()` if needed on read-heavy routes).

### Q33. Why did you create a separate `Membership` model instead of putting team roles on `User` or an array on `Workspace`?
- **Spoken Answer:** Because DriftLogg has a many-to-many relationship where the *same* user can be a `team_admin` in Workspace A and a `developer` in Workspace B. Putting a role on `User` cannot represent different roles per team, and embedding an unbounded `members[]` array inside `Workspace` risks hitting MongoDB's 16 MB document limit and slows down user-centric queries.
- **Trade-off:** Checking workspace access requires one indexed lookup on `memberships` (`{ workspace: 1, user: 1 }`), which is `O(log N)`.

### Q34. Why did you create a personal workspace for every user upon registration?
- **Spoken Answer:** By giving every new user an automatic `isPersonal: true` workspace (`registerUser`), personal projects and team projects go through the exact same `Workspace` -> `Project` data model, slug/name uniqueness index, and `access.service.js` permission pipeline without special-casing `workspace === null`.

### Q35. Why did you use `ObjectId` references instead of embedding entire `User` or `Project` documents?
- **Spoken Answer:** Embedding a full `User` inside every `Project` and `Scan` would duplicate user profile data everywhere and cause stale data when a user changes their name or is deactivated. `ObjectId` references keep a single source of truth, keep documents small, and allow fast indexed filtering.
- **Where we *did* denormalize intentionally:** `RiskReport` stores `packageName`, `version`, `project`, and `workspace` alongside `scan`/`dependency` because `RiskReport` is an immutable historical snapshot AND duplicating `project`/`workspace` allows single-query package history and admin risk counts without joins.

### Q36. Why did you use JWT instead of server-side sessions?
- **Spoken Answer:** JWTs are self-contained, digitally signed tokens that don't require managing a separate `sessions` collection or Redis server, making horizontal scaling simple.
- **Project nuance:** Note that `requireAuth` still performs one fast `User.findById(decoded.id)` check so deactivated (`isActive: false`) or deleted users are rejected immediately rather than remaining authenticated until token expiry.

### Q37. Why did you store the JWT in an `httpOnly` cookie instead of `localStorage`?
- **Spoken Answer:** `localStorage` is readable by any JavaScript on the page, meaning a single XSS vulnerability could steal the user's JWT. An `httpOnly` cookie cannot be accessed via `document.cookie`, protecting the token from XSS while the browser sends it automatically on `withCredentials: true` requests.
- **Trade-off:** Requires exact `CLIENT_URL` CORS configuration (`credentials: true`, no `*` wildcard) and `SameSite=None; Secure` in cross-domain production.

### Q38. Why did you separate routes, controllers, and services?
- **Spoken Answer:** Separation of concerns: routes declare URLs and attach middleware; controllers handle HTTP request/response details (`req`, `res`, cookies); and services encapsulate business rules, authorization (`access.service.js`), and MongoDB queries. Because services don't depend on `req`/`res`, both CLI scripts (`db-demo.js`) and unit tests (`services.test.js`) call them directly.

### Q39. Why did you add compound and partial indexes instead of only indexing `_id`?
- **Spoken Answer:** Without indexes, queries like "get all active memberships for user X" or "get scans for project Y sorted by `scanNumber` descending" would do full collection scans (`O(N)`). Compound indexes keep those queries `O(log N)`, and `partialFilterExpression` enforces uniqueness (like `{ project, scanNumber }` and `{ workspace, name }`) only when the optional field exists.

### Q40. Why does `Project` cache `latestScan` and `summary` when `Scan` already stores them?
- **Spoken Answer:** The dashboard (`GET /api/projects`) lists all of a user's projects along with their high/medium/low dependency counts. Storing `latestScan` and `summary` on `Project` lets the dashboard render in **one** indexed `Project.find()` query instead of running N+1 queries across `scans` and `riskreports`.

### Q41. Why did you store every `Scan` and `Dependency` snapshot separately instead of updating one `Project` dependency list in place?
- **Spoken Answer:** A project's `package.json` changes over time. Storing per-scan `Dependency` and immutable `RiskReport` documents preserves exact historical snapshots, powering audit trails, `getPackageRiskHistory()`, `getProjectRiskTrend()`, and `risksResolved` metrics in `GET /api/auth/summary`.

### Q42. Why did you use `createIndexes()` in `db.js` instead of `syncIndexes()`?
- **Spoken Answer:** `syncIndexes()` deletes any database index not defined in the Mongoose schema, which can accidentally drop operational indexes created in Atlas. `createIndexes()` only adds missing indexes and is completely non-destructive.

### Q43. Why did you use `bcryptjs` instead of native `bcrypt`?
- **Spoken Answer:** `bcryptjs` is pure JavaScript with zero C++/node-gyp native compilation dependencies, so it installs and runs reliably on Windows development machines and cloud containers without build-tool failures.

### Q44. Why did you use `mongodb-memory-server` in tests instead of connecting to MongoDB Atlas?
- **Spoken Answer:** Running automated tests against Atlas would risk corrupting real data, require internet access/credentials in CI, and suffer network latency. `mongodb-memory-server` spins up a real local `mongod` instance in memory so all 112 tests run fast, offline, and safely isolated.

---

## Level 4: "What If?" Scenarios (Questions 45–58)

### Q45. What if MongoDB goes down *while* the server is already running?
- **Spoken Answer:** Mongoose emits `"disconnected"`, `GET /api/health` fails `ping()` and returns `503`, `requireDatabase` intercepts `/api` requests and immediately returns `503 { message: "Database is temporarily unavailable" }`, `POST /api/auth/logout` still clears cookies cleanly, and background scan runners check `readyState !== 1` and exit without crashing Node.

### Q46. What if the JWT expires (after 7 days)?
- **Spoken Answer:** `jwt.verify()` inside `verifyToken()` throws a `TokenExpiredError`. `requireAuth` catches it and returns `401 { message: "Invalid or expired token." }`, prompting the frontend to treat the user as logged out and show the login screen.

### Q47. What if `JWT_SECRET` is changed or rotated on the server?
- **Spoken Answer:** All previously issued JWTs immediately fail signature verification in `jwt.verify()`, returning `401` across all active users—effectively forcing everyone to log in again to receive a token signed with the new secret.

### Q48. What if two users trigger scans on the same project at the exact same millisecond?
- **Spoken Answer:** Both calls to `startScan()` might compute the same `scanNumber`. MongoDB's unique index `{ project: 1, scanNumber: -1 }` rejects the second insert with error `11000`, and `startScan()` catches `11000` in a 5-attempt retry loop, re-reads the newest `scanNumber`, and assigns the next sequential number.

### Q49. What if someone tries to demote or remove the last `team_admin` of a workspace?
- **Spoken Answer:** Both `updateMemberRole()` and `removeMember()` call `assertNotLastTeamAdmin(workspaceId, userId)`, which counts other active `team_admin`s (`user: { $ne: userId }`). If the count is `0`, it throws a `409 Conflict` (`"A workspace must keep at least one team admin"`), preventing orphaned teams.

### Q50. What if a user is removed from a workspace (`status = "removed"`)?
- **Spoken Answer:** `Membership.status` becomes `"removed"`. Because `getActiveMembership()` and `listProjectsForUser()` filter on `status: "active"`, that user immediately loses access to the workspace's projects (`403 Forbidden`), while past `Scan.triggeredBy` history stays intact. *(Note: if the user personally owns a project via `Project.user`, `canViewProject` still grants access to their own `project.user`.)*

### Q51. What if a referenced `Project` is deleted?
- **Spoken Answer:** Calling `deleteProject()` manually deletes all child `RiskReport`, `Dependency`, and `Scan` documents before deleting the `Project` itself, so no orphan dependency-scan records remain. *(Limitation to note: `DeploymentScan` is not yet included in `deleteProject()`.)* If a `Project` were deleted directly in MongoDB Compass without `deleteProject()`, child `Scan`s and `RiskReport`s would become orphaned.

### Q52. What if a user tries to register with an email that already exists (even in uppercase)?
- **Spoken Answer:** `User.js` sets `lowercase: true` and `registerUser()` normalizes with `.trim().toLowerCase()`. `User.exists()` detects the duplicate and throws `400 "An account with this email already exists"`, and even under a simultaneous race condition, MongoDB's unique `email` index throws `11000` which `registerUser()` also converts to `400`.

### Q53. What if a scan fails after a previous scan had already succeeded on that project?
- **Spoken Answer:** `failScan()` marks the new `Scan` as `"failed"`, checks `Scan.exists({ project, status: "completed" })`, and **preserves** `Project.status = "completed"` along with `Project.latestScan` and `Project.summary` so a transient failure (like a GitHub rate limit) never wipes out good dashboard data.

### Q54. What if we removed `requireAuth` middleware from `project.routes.js`?
- **Spoken Answer:** `req.user` would be `undefined`, causing `listProjectsForUser(req.user)` and `createProject(req.user, ...)` to crash with a `TypeError` (`500 Internal server error`) when reading `actor._id`—and worse, if any endpoint didn't check `req.user`, unauthenticated strangers could access data.

### Q55. What if we removed `mongoose` and didn't replace its validation?
- **Spoken Answer:** MongoDB would happily accept malformed emails, negative risk scores (`-50`), unknown roles (`"superhacker"`), or missing required fields, and `toJSON` wouldn't strip `password` hashes automatically—putting data integrity and security at risk.

### Q56. What if we did not use `.populate()` in `listUserWorkspaces` or `listAllProjects`?
- **Spoken Answer:** MongoDB would return only raw 24-character `ObjectId` strings for `workspace`, `user`, and `owner`. The frontend or service would then have to issue extra manual `Workspace.findById()` / `User.findById()` queries in loops to display workspace names or owner emails.

### Q57. What if we removed all indexes (except `_id`)?
- **Spoken Answer:** Every login (`User.findOne({ email })`), project listing, and scan lookup would degrade to a full collection scan (`O(N)`), `PackageCache` TTL auto-expiration would stop working, and duplicate emails, duplicate slugs, duplicate memberships, and duplicate `scanNumber`s could be inserted during concurrent requests.

### Q58. What if someone calls `POST /api/auth/register` or `POST /api/auth/login` 50 times in a minute?
- **Spoken Answer:** `authLimiter` in `src/middleware/security.js` blocks requests after 20 attempts per 15 minutes per IP with HTTP `429 Too Many Requests` (`"Too many authentication attempts, please try again in 15 minutes"`).

---

## Level 5: Alternative Approaches & Advanced Questions (Questions 59–70)

### Q59. MongoDB vs. MySQL/PostgreSQL: When would you switch to SQL?
- **Spoken Answer:** We chose MongoDB for schema-flexible manifests (`packageJson`, `findings`, `logs`) and fast MERN iteration. If DriftLogg evolved into a system requiring complex financial billing ledgers, strict multi-table foreign-key cascades, or heavy ad-hoc multi-table analytical joins, PostgreSQL (with `JSONB` for manifests) would be a strong alternative.

### Q60. Mongoose vs. Native MongoDB Driver vs. Prisma: Compare them.
- **Spoken Answer:** The native driver is fastest with zero ODM overhead, while Mongoose adds schemas, validation, middleware, and `.populate()`. Prisma offers TypeScript-first static type generation across SQL and MongoDB. For a plain-JavaScript ESM Node backend, Mongoose is the idiomatic, zero-build-step choice.

### Q61. JWT vs. Server-Side Sessions (`express-session` + Redis/MongoDB): Which is better?
- **Spoken Answer:** Server-side sessions give instant per-device revocation (delete the session row in Redis/MongoDB and that device is logged out immediately), whereas JWTs avoid maintaining a session store. In DriftLogg, `httpOnly` JWT cookies work well for a 7-day auth token, though adding a `tokenVersion` field or refresh/access token pair would improve instant logout revocation.

### Q62. `httpOnly` Cookies vs. `Authorization: Bearer <token>` in `localStorage`: Trade-offs?
- **Spoken Answer:** `localStorage` + `Authorization` header avoids CORS cookie/SameSite complexity across mobile/third-party domains, **but** is vulnerable to XSS scripts stealing the token. `httpOnly` cookies block XSS token theft at the cost of requiring `credentials: true` CORS and careful `SameSite`/`Secure` configuration.

### Q63. Referencing (`ObjectId`) vs. Embedding Subdocuments: How did DriftLogg balance both?
- **Spoken Answer:** DriftLogg uses **both** intentionally! We **embed** bounded, tightly coupled data that is always read together (`Project.summary`, `Scan.summary`, `Scan.logs[]`, `DeploymentScan.findings[]`, `RiskReport.signals`) and **reference** (`ObjectId`) independent/growing entities (`User`, `Workspace`, `Membership`, `Project`, `Scan`, `Dependency`, `RiskReport`) to avoid the 16 MB document cap and data duplication.

### Q64. Separate `Membership` Collection vs. Embedded `members[]` Array on `Workspace`: Why did we pick a separate collection?
- **Spoken Answer:** An embedded `members[]` array works for tiny teams, but querying *"all workspaces User X belongs to"* requires scanning/indexing an array inside `Workspace`, and huge teams bloat the `Workspace` document. A separate `Membership` collection cleanly models the M:N join with compound indexes for both directions.

### Q65. Centralized `errorHandler` vs. `try/catch` formatting responses in every route?
- **Spoken Answer:** Handling errors locally in every controller duplicates Mongoose `ValidationError`/`CastError`/`11000` checks across 20+ endpoints and risks leaking stack traces. Forwarding errors via `next(err)` to one `errorHandler` guarantees consistent JSON error formats everywhere.

### Q66. Offset Pagination (`skip`/`limit`) vs. Cursor Pagination (`_id < lastId`): Which does DriftLogg use?
- **Spoken Answer:** DriftLogg uses **offset pagination** (`skip` and `limit`, capped at `200` in `listProjectScans` and `500` in `listUsers`). It is simple and supports jumping to arbitrary pages, whereas **cursor pagination** (`_id < cursor` or `createdAt < cursor`) scales better to millions of rows because MongoDB doesn't have to scan and discard `skip` entries.

### Q67. Single `mongoose.connect()` vs. Multiple `mongoose.createConnection()` Pools?
- **Spoken Answer:** DriftLogg uses one default `mongoose.connect()` pool because all 9 collections live in one `driftlogg` database. You would switch to `mongoose.createConnection()` only if you needed to connect simultaneously to two separate MongoDB clusters (e.g., an analytics cluster and an auth cluster).

### Q68. Soft Delete vs. Hard Delete: Where does DriftLogg use each?
- **Spoken Answer:** DriftLogg uses **soft delete** for `User.isActive = false`, `Membership.status = "removed"`, and `Project.isArchived = true` so historical scans and audit trails remain intact, and provides **hard delete** (`deleteProject()`) only when a user explicitly deletes a project.

### Q69. Multi-Document ACID Transactions vs. Compensating Cleanup: Why didn't DriftLogg use `session.withTransaction()`?
- **Spoken Answer:** MongoDB multi-document transactions require a **Replica Set** (Atlas uses replica sets, but a local standalone `mongod` does not!). By using sequential writes with compensating deletes on failure (`registerUser`, `createWorkspace`, `completeScan`), DriftLogg works identically on local standalone MongoDB, `mongodb-memory-server`, and Atlas.

### Q70. How would you scale DriftLogg's background scan runners if traffic grew 100x?
- **Spoken Answer:** Currently `scan.runner.js` and `deployment.runner.js` run in-process via `setImmediate()`. Under heavy load, CPU/network work would share the Express API process. At scale, we would push scan jobs onto a dedicated queue (like **BullMQ + Redis**) processed by separate worker containers, while keeping the exact same `Scan` and `DeploymentScan` MongoDB schemas and polling API!

---

# PART 13: The 18 Most Important Code Sections for Your Presentation

Study these 18 exact code blocks so you can explain any of them line-by-line on screen during your presentation.

---

## 1. Environment Configuration (`server/src/config/env.js`)

```js
const serverRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
)
dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true })

export const DEV_JWT_SECRET = "driftlogg_secret_key_123"
export const isProduction = () => process.env.NODE_ENV === "production"

export function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || "").trim()
  if (secret) return secret
  if (isProduction()) throw new Error("JWT_SECRET must be set in production")
  return DEV_JWT_SECRET
}
```
- **Line-by-line:** Resolves `server/` from the current file's ESM URL (`import.meta.url`), loads `server/.env` into `process.env`, and enforces that `JWT_SECRET` cannot be empty in production while providing a zero-setup fallback in development.
- **Why written this way:** `dotenv.config()` with no path looks in `process.cwd()`, which breaks if someone runs Node from the parent folder. `getJwtSecret()` prevents deploying a production API with a publicly known key.
- **Likely viva Q:** *"What happens if you deploy with `NODE_ENV=production` and forget `JWT_SECRET`?"* -> `server.js` catches `getJwtSecret()`'s error and exits immediately with code `1`.

---

## 2. MongoDB Connection & Safe Initialization (`server/src/config/db.js`)

```js
export async function initializeDatabase() {
  for (const model of models) {
    await model.init()
    try {
      await model.createIndexes()
    } catch (error) {
      if (!INDEX_CONFLICT_CODES.has(error?.code)) throw error
      console.warn(...)
    }
  }
}

export async function connectDatabase(uri = env.mongoUri, options = {}) {
  if (!uri) throw new Error("MONGO_URI is not set...")
  if (PLACEHOLDER_PATTERN.test(uri)) throw new Error("MONGO_URI still contains the example placeholders...")

  const dbName = options.dbName || env.mongoDbName || getDbNameFromUri(uri) || DEFAULT_DB_NAME
  await mongoose.connect(uri, {
    dbName,
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 10000,
    autoIndex: false,
  })
  await initializeDatabase()
  return mongoose.connection
}
```
- **Line-by-line:** Validates `uri` is present and not a placeholder; picks `dbName` (never falling back to `"test"`); connects with a 10s server-selection timeout and `autoIndex: false`; creates all collections & indexes explicitly via `initializeDatabase()`.
- **Why written this way:** Non-destructive startup—never drops data or existing indexes, and fails fast with actionable Atlas hints (`connectionHint`).
- **Likely viva Q:** *"Why did you set `autoIndex: false`?"* -> To control exactly when indexes are built (`initializeDatabase`) and use `createIndexes()` safely instead of background auto-indexing.

---

## 3. Server Startup & Graceful Shutdown (`server/src/server.js`)

```js
const server = createApp().listen(env.port, () => {
  console.log(`[server] DriftLogg API running on http://localhost:${env.port}/api`)
})

const shutdown = async (signal) => {
  console.log(`[server] ${signal} received, shutting down`)
  server.close()
  mongoose.connection.removeAllListeners("disconnected")
  await disconnectDatabase()
  process.exit(0)
}

process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)
```
- **Line-by-line:** Starts Express listening on `env.port`, and on `Ctrl+C` (`SIGINT`) or container stop (`SIGTERM`) closes the HTTP server, removes the `"disconnected"` listener (avoiding misleading retry logs), cleanly closes the MongoDB pool, and exits.
- **Likely viva Q:** *"Why separate `server.js` and `app.js`?"* -> So Supertest tests can call `createApp()` without starting a port or triggering `process.exit(1)`.

---

## 4. Express Middleware Pipeline (`server/src/app.js`)

```js
app.use(cors({
  origin: env.clientUrl.split(",").map((o) => o.trim()),
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}))
app.use(express.json({ limit: "1mb" }))
app.use(cookieParser())
app.use("/api/auth/login", authLimiter)
app.use("/api/auth/register", authLimiter)
app.use("/api/health", healthRoutes)
app.use("/api/auth", authRoutes)
app.use("/api", requireDatabase)
app.use("/api/projects", projectRoutes)
...
app.use(errorHandler)
```
- **Line-by-line:** Configures credentialed CORS, JSON body parsing (1 MB cap), cookie parsing, rate limiters on auth endpoints, health & auth routes, a global `requireDatabase` guard for all feature routes, and centralized `errorHandler` last.
- **Why order matters:** `cookieParser()` must run before `requireAuth` reads `req.cookies.token`; `requireDatabase` sits *after* `/api/health` and `/api/auth/logout` so health checks and logout still work if MongoDB is down; `errorHandler` must be last.

---

## 5. `User` Model: Password Hashing & JSON Security (`server/src/models/User.js`)

```js
toJSON: {
  versionKey: false,
  transform(_doc, ret) {
    delete ret.password
    return ret
  },
}
// ...
userSchema.methods.setPassword = async function setPassword(plainPassword) {
  ...
  this.password = await bcrypt.hash(plainPassword, BCRYPT_ROUNDS) // 10
}
userSchema.methods.comparePassword = function comparePassword(plainPassword) {
  if (!this.password) return Promise.resolve(false)
  return bcrypt.compare(plainPassword, this.password)
}
```
- **Why written this way:** Guarantees `password` hashes are never sent in `res.json(user)` and centralizes bcrypt hashing/comparison directly on the `User` model.

---

## 6. `Project` Model: Virtuals & Case-Insensitive Partial Unique Index (`server/src/models/Project.js`)

```js
projectSchema.virtual("source").get(function source() {
  return this.sourceType === "github_repo" ? "GitHub" : "package.json"
})
projectSchema.index(
  { workspace: 1, name: 1 },
  {
    unique: true,
    collation: { locale: "en", strength: 2 },
    partialFilterExpression: { workspace: { $exists: true } },
  },
)
```
- **Line-by-line:** Virtuals compute UI-friendly fields (`source`, `detail`, `deps`, `high`, `medium`, `low`) from stored fields. The compound unique index uses `strength: 2` collation so `"Api"` and `"api"` cannot coexist in the same workspace, while `partialFilterExpression` exempts projects without a `workspace` field.

---

## 7. `RiskReport` Model: Immutability Enforcement (`server/src/models/RiskReport.js`)

```js
riskReportSchema.index({ scan: 1, dependency: 1 }, { unique: true })
riskReportSchema.index({ scan: 1, riskScore: -1 })
riskReportSchema.index({ project: 1, packageName: 1, createdAt: -1 })

function rejectUpdate() {
  throw new Error("Risk reports are historical records and cannot be modified")
}
riskReportSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace"],
  rejectUpdate,
)
```
- **Why written this way:** Risk reports are audit snapshots of a specific point in time. Combining `immutable: true` on fields with pre-query update hooks prevents accidental or malicious modification of historical scan results.

---

## 8. `PackageCache` Model: MongoDB TTL Index (`server/src/models/PackageCache.js`)

```js
const packageCacheSchema = new Schema(
  {
    cacheKey: { type: String, required: true, unique: true, index: true },
    data: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, toJSON: { versionKey: false } },
)
packageCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
```
- **Line-by-line:** Setting `expireAfterSeconds: 0` on a `Date` field (`expiresAt`) instructs MongoDB's background TTL monitor to automatically delete the document as soon as `Date.now() >= expiresAt` (set to 6 hours in `enrich.stage.js`).

---

## 9. User Registration + Personal Workspace Provisioning (`server/src/services/user.service.js`)

```js
const user = new User({ name, email: normalizedEmail, role: "user" })
await user.setPassword(String(password))
await user.save()
try {
  await createWorkspace({
    name: `${user.name}'s workspace`,
    ownerId: user._id,
    isPersonal: true,
  })
} catch (error) {
  await User.deleteOne({ _id: user._id })
  throw error
}
```
- **Why written this way:** Atomically pairs every user with a personal workspace (and `team_admin` membership) while rolling back the `User` insert if workspace creation fails—keeping the DB consistent without requiring a replica-set transaction.

---

## 10. Workspace & Last-Admin Protection (`server/src/services/workspace.service.js`)

```js
async function assertNotLastTeamAdmin(workspaceId, userId) {
  const admins = await Membership.countDocuments({
    workspace: workspaceId,
    status: "active",
    role: "team_admin",
    user: { $ne: userId },
  })
  if (admins === 0)
    throw new AppError("A workspace must keep at least one team admin", 409)
}
```
- **Line-by-line:** Counts active `team_admin` memberships excluding `userId`. If zero remain, throws `409 Conflict` before allowing demotion or removal.

---

## 11. Workspace Isolation & RBAC Checks (`server/src/services/access.service.js`)

```js
export async function canViewProject(user, project) {
  if (isSuperAdmin(user) || idOf(project.user) === idOf(user)) return true
  return canViewWorkspace(user, project.workspace)
}
export async function canManageProject(user, project) {
  if (isSuperAdmin(user) || idOf(project.user) === idOf(user)) return true
  return isTeamAdmin(user, project.workspace)
}
```
- **Why written this way:** Cleanly implements the 3-tier permission matrix: Super Admins access everything; project owners access/manage their own projects; workspace members can view team projects; only Team Admins (or owners/Super Admins) can modify/delete team projects.

---

## 12. JWT Signing & Cookie Options (`server/src/utils/token.js`)

```js
function cookieOptions() {
  const prod = isProduction()
  return {
    httpOnly: true,
    secure: prod,
    sameSite: prod ? "none" : "lax",
    path: "/",
  }
}
export function signToken(user) {
  return jwt.sign({ id: String(user._id), role: user.role }, getJwtSecret(), {
    expiresIn: "7d",
  })
}
```
- **Why written this way:** Adapts cookie flags cleanly between localhost (`SameSite=Lax`, `Secure=false`) and cross-domain HTTPS production (`SameSite=None`, `Secure=true`), and reuses `cookieOptions()` in both `sendTokenCookie` and `clearTokenCookie`.

---

## 13. Auth & Admin Middleware (`server/src/middleware/auth.js`)

```js
export const requireAuth = async (req, res, next) => {
  try {
    const token = req.cookies?.token
    if (!token) return res.status(401).json({ message: "Authentication required. No token found." })
    const decoded = verifyToken(token)
    const user = await User.findById(decoded.id).select("-password")
    if (!user || user.isActive === false)
      return res.status(401).json({ message: "User belonging to this token no longer exists." })
    req.user = user
    next()
  } catch {
    return res.status(401).json({ message: "Invalid or expired token." })
  }
}
```
- **Line-by-line:** Extracts JWT cookie -> verifies signature & expiry -> loads user without password -> rejects deleted or deactivated (`isActive: false`) accounts -> attaches `req.user`.

---

## 14. Global Error Handler & `requireDatabase` (`server/src/middleware/database.js`)

```js
export function requireDatabase(_req, _res, next) {
  if (!isDatabaseConnected())
    return next(new AppError("Database is temporarily unavailable", 503))
  next()
}
export function errorHandler(error, _req, res, _next) {
  if (error instanceof AppError) return res.status(error.status).json({ message: error.message })
  if (error instanceof mongoose.Error.ValidationError) ... // 400
  if (error instanceof mongoose.Error.CastError) ...       // 400
  if (error?.code === 11000) ...                           // 409
  if (error?.type === "entity.parse.failed") ...           // 400
  return res.status(500).json({ message: "Internal server error" })
}
```
- **Why written this way:** Prevents DB-down hangs (`503`) and ensures internal stack traces or MongoDB errors never leak to API consumers.

---

## 15. Concurrency-Safe Scan Numbering & Upsert (`server/src/services/scan.service.js`)

```js
for (let attempt = 0; attempt < 5 && !scan; attempt += 1) {
  const last = await Scan.findOne({ project: project._id }).sort({ scanNumber: -1 }).select("scanNumber")
  try {
    scan = await Scan.create({ ..., scanNumber: (last?.scanNumber ?? 0) + 1 })
  } catch (error) {
    if (error?.code !== 11000) throw error
  }
}
```
- **Why written this way:** Optimistic concurrency control backed by the unique `{ project: 1, scanNumber: -1 }` index—safe even when 4 scans are triggered simultaneously.

---

## 16. Background Scan Execution & Snapshot Refresh (`server/src/services/scan.runner.js` & `scan.service.js`)

```js
return new Promise((resolve) => {
  setImmediate(async () => {
    try { await task() } finally { resolve() }
  })
})
```
Inside `completeScan`:
```js
await RiskReport.insertMany(documents, { ordered: true })
// ... update scan.status = "completed", summary, verdict, overallScore ...
await scan.save()
await refreshProjectSnapshot(scan.project)
```
- **Why written this way:** `setImmediate` decouples long external API calls from the HTTP response (`201` returned immediately), while `refreshProjectSnapshot` updates `Project.latestScan` and `Project.summary` for instant dashboard rendering.

---

## 17. Admin Aggregation Query (`server/src/services/stats.service.js`)

```js
const [totalUsers, totalWorkspaces, totalProjects, totalScans, highRisk] =
  await Promise.all([
    User.countDocuments(),
    Workspace.countDocuments({ isPersonal: false }),
    Project.countDocuments({ isArchived: false }),
    Scan.countDocuments(),
    Project.aggregate([
      { $match: { isArchived: false } },
      { $group: { _id: null, total: { $sum: "$summary.high" } } },
    ]),
  ])
```
- **Why written this way:** Executes all 5 database operations in parallel via `Promise.all` and computes the sum inside MongoDB (`$group` + `$sum`) instead of loading every project document into Node.js memory.

---

## 18. Isolated In-Memory Test Database Helper (`server/tests/helpers/testDb.js`)

```js
export async function connectTestDb() {
  let uri = process.env.TEST_MONGO_URI
  let dbName = "driftlogg_test"
  if (uri) {
    dbName = getDbNameFromUri(uri) || dbName
    if (!dbName.endsWith("_test"))
      throw new Error(`Refusing to run tests on "${dbName}". TEST_MONGO_URI database name must end with "_test".`)
  } else {
    memoryServer = await MongoMemoryServer.create()
    uri = memoryServer.getUri()
  }
  await mongoose.connect(uri, { dbName, autoIndex: false })
  await mongoose.connection.db.dropDatabase()
  await initializeDatabase()
  return mongoose.connection
}
```
- **Why written this way:** Gives every test file a clean, real MongoDB engine with all schema indexes built via `initializeDatabase()`, and enforces a `_test` suffix safety lock if a real server URI is supplied.

---

# PART 14: Final Revision Section

## 14.1 One-Page Backend Architecture Revision

- **Stack:** Node.js (`>=20.19.0`, ESM) + Express `v5.3.0` + Mongoose `v9.12.1` + MongoDB (Atlas/local).
- **Entry & App:** `src/server.js` validates `JWT_SECRET`, calls `connectDatabase()`, starts `createApp().listen(PORT)`, and handles `SIGINT`/`SIGTERM` shutdown.
- **Request Pipeline (`src/app.js`):** `cors(credentials: true)` -> `express.json(1mb)` -> `cookieParser()` -> `authLimiter` -> `/api/health` & `/api/auth` -> `requireDatabase` (`503` guard) -> `/api/projects`, `/api/scans`, `/api/deployment-scans`, `/api/admin` -> 404 -> `errorHandler`.
- **Auth:** `bcryptjs` (10 rounds) + JWT (`{ id, role }`, 7d expiry) stored in `httpOnly` cookie `"token"`, verified by `requireAuth` (`User.findById(decoded.id).select("-password")`).
- **Authorization:** 3 roles — **Developer** (`User.role="user"`, `Membership.role="developer"`), **Team Admin** (`Membership.role="team_admin"`), **Super Admin** (`User.role="admin"`), enforced via `requireAdmin` and `src/services/access.service.js`.
- **Async Pipelines:** Dependency Risk Analyzer (4 stages in `src/services/analyzer/`, cached via `PackageCache` 6h TTL) and Deployment Error Pipeline (5 stages in `src/deploy/` via `@babel/parser`) run off-request via `setImmediate` and update `Scan` / `DeploymentScan` for frontend polling.

## 14.2 Complete List of All 9 Models & Their Purposes

| # | Model | Collection | Purpose |
|---|---|---|---|
| 1 | `User` | `users` | Accounts, bcrypt passwords, global role (`user`/`admin`), profile settings |
| 2 | `Workspace` | `workspaces` | Personal and team project containers with unique `slug` |
| 3 | `Membership` | `memberships` | M:N join linking Users <-> Workspaces with `team_admin`/`developer` role & soft removal |
| 4 | `Project` | `projects` | Monitored GitHub repos or `package.json` uploads + latest scan summary snapshot & UI virtuals |
| 5 | `Scan` | `scans` | Each dependency scan run (`scanNumber`, `status`, `summary`, `verdict`, `logs[]`) |
| 6 | `Dependency` | `dependencies` | Per-scan snapshot of each package (`name`, `version`, `dependencyType`, `rawData`) |
| 7 | `RiskReport` | `riskreports` | Immutable historical risk evaluation per package per scan (`evidence`, `signals`, `suggestion`) |
| 8 | `PackageCache` | `packagecaches` | 6-hour MongoDB TTL cache (`expiresAt`) for npm & `deps.dev` metadata |
| 9 | `DeploymentScan` | `deploymentscans` | 5-stage deployment readiness assessment (`findings`, `fixPlan`, `score`, `verdict`, `logs[]`) |

## 14.3 All Important Relationships Summary

- `User` **1 : N** `Workspace` (`Workspace.owner`)
- `User` **M : N** `Workspace` through `Membership` (`Membership.user`, `Membership.workspace`)
- `User` **1 : N** `Project` (`Project.user`) & `Workspace` **1 : N** `Project` (`Project.workspace`)
- `Project` **1 : N** `Scan` (`Scan.project`) & `Project.latestScan` **1 : 1** newest completed `Scan`
- `Scan` **1 : N** `Dependency` (`Dependency.scan`)
- `Scan` **1 : N** `RiskReport` (`RiskReport.scan`) & `Dependency` **1 : 1** `RiskReport` (`RiskReport.dependency`)
- `Project` **1 : N** `DeploymentScan` (`DeploymentScan.projectId`)
- `PackageCache` <-> `Dependency` via logical `cacheKey` (`"npm:<name>@<version>"`, no `ObjectId` ref)

## 14.4 Environment Variables Quick Table (No Secret Values)

| Variable | Purpose |
|---|---|
| `MONGO_URI` | MongoDB Atlas or local connection string |
| `MONGO_DB_NAME` | Optional override for database name (defaults to URI path or `"driftlogg"`) |
| `DNS_SERVERS` | Optional comma-separated DNS IPs for Atlas SRV resolution |
| `PORT` | Express listen port (default `5000`) |
| `CLIENT_URL` / `CLIENT_ORIGIN` | Allowed frontend origin(s) for credentialed CORS (default `http://localhost:5173`) |
| `JWT_SECRET` | Secret key for HMAC-SHA256 JWT signing (required in production) |
| `NODE_ENV` | `"development"`, `"production"`, or `"test"` |
| `GITHUB_TOKEN` / `GH_TOKEN` | Optional GitHub PAT for higher API rate limits during repo scans |
| `TEST_MONGO_URI` | Optional real MongoDB test URI (must end in `_test`) |
| `TEST_RATE_LIMIT` | Set `"true"` to enable rate limiters during tests |

## 14.5 Quick JWT & MongoDB Connection Revision

- **JWT Flow:** `register`/`login` -> `bcrypt` hash/compare -> `jwt.sign({ id, role }, getJwtSecret(), { expiresIn: "7d" })` -> `res.cookie("token", jwt, { httpOnly: true, secure: prod, sameSite: prod ? "none" : "lax", path: "/" })` -> browser sends cookie automatically (`withCredentials: true`) -> `requireAuth` runs `jwt.verify` -> `User.findById(decoded.id).select("-password")` -> `req.user`.
- **MongoDB Flow:** `env.js` loads `server/.env` -> `db.js` validates `MONGO_URI` (rejects empty/placeholders), applies `DNS_SERVERS`, calls `mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000, autoIndex: false })` -> `initializeDatabase()` runs `model.init()` + `model.createIndexes()` on all 9 models -> `requireDatabase` checks `readyState === 1` (`503` if down) -> `health.routes.js` runs `db.admin().ping()`.

## 14.6 Quick Request Lifecycle

`React Axios (withCredentials: true)` -> `cors()` -> `express.json()` & `cookieParser()` -> `authLimiter` (auth only) -> `requireDatabase` (`503` if DB down) -> `requireAuth` (`401` if invalid cookie) / `requireAdmin` (`403` if not `"admin"`) -> `validateObjectIds` / `scanLimiter` / `validatePackagePayload` -> Route Handler -> Service + `access.service.js` -> Mongoose Model -> MongoDB -> JSON Response (or `errorHandler`).

## 14.7 Top 30 Most Important Viva Questions (Rapid Checklist)

1. What is the difference between MongoDB and Mongoose?
2. What is the difference between a Mongoose Schema and a Model?
3. How does `server/src/config/db.js` connect to MongoDB and initialize collections/indexes?
4. Why do we set `autoIndex: false` and call `model.createIndexes()` instead of `syncIndexes()`?
5. What happens if `MONGO_URI` is missing, malformed, or blocked by Atlas IP Network Access?
6. How does `GET /api/health` work and why does `requireDatabase` return `503`?
7. Explain the 3 parts of a JWT and what payload DriftLogg stores inside it.
8. Why do we store the JWT in an `httpOnly` cookie instead of `localStorage`?
9. Why do `SameSite` and `Secure` cookie flags change between development and production?
10. Why is `credentials: true` with an explicit `CLIENT_URL` required in `cors()`?
11. What happens in `registerUser()` if creating the personal workspace fails after saving the user?
12. How does `requireAuth` handle deleted or deactivated (`isActive: false`) users?
13. How does `User.js` prevent the password hash from ever reaching the frontend?
14. Explain the difference between Developer, Team Admin, and Super Admin.
15. Why did you create a separate `Membership` model instead of embedding members or putting team roles on `User`?
16. Why does every user automatically receive a personal workspace?
17. How does `workspace.service.js` prevent removing or demoting the last `team_admin`?
18. Explain all 9 models and how `Project`, `Scan`, `Dependency`, and `RiskReport` relate.
19. Why are `RiskReport` documents immutable, and how is immutability enforced at both field and query levels?
20. How does `PackageCache` automatically expire cached npm metadata after 6 hours?
21. How does `startScan` prevent duplicate `scanNumber`s when multiple scans start in parallel?
22. How does `completeScan` update `Project.latestScan` and why does `Project` keep a `summary` snapshot?
23. What happens when a scan fails after an earlier scan had succeeded (`failScan`)?
24. Explain how `populate()` works internally and how it differs from a SQL `JOIN`.
25. Does MongoDB do automatic cascading deletes? How does `deleteProject()` handle cleanup?
26. Explain `partialFilterExpression` and case-insensitive `collation` on `Project` and `Scan`.
27. Why do tests use `mongodb-memory-server` instead of Atlas, and what does `testDb.js` enforce for `TEST_MONGO_URI`?
28. How does `validateGitHubRepoUrl` prevent SSRF attacks?
29. How do `scan.runner.js` and `deployment.runner.js` run long analyses without blocking HTTP responses?
30. Why did you choose MongoDB + Mongoose over MySQL/PostgreSQL for DriftLogg?

## 14.8 Glossary of Technical Terms

- **ODM (Object Data Modeling):** Library (Mongoose) mapping JS objects to NoSQL documents with schemas and validation.
- **BSON:** Binary JSON format MongoDB uses internally to store documents and types like `ObjectId` and `Date`.
- **`ObjectId`:** 12-byte (24-hex-char) unique MongoDB primary key (`_id`).
- **TTL Index:** Time-To-Live index (`expireAfterSeconds: 0` on `PackageCache.expiresAt`) that lets MongoDB automatically delete expired documents.
- **Partial Index (`partialFilterExpression`):** Index covering only documents matching a filter condition (e.g., `{ workspace: { $exists: true } }`).
- **Collation:** Locale-aware string comparison rules (`strength: 2` makes `"Api"` and `"api"` equal in unique index checks).
- **Virtual:** Computed Mongoose property (`Project.source`, `Project.deps`) included in JSON output without being stored in MongoDB.
- **Immutability (`immutable: true`):** Schema rule preventing a field from being changed after initial creation.
- **Denormalization:** Intentionally storing copies of fields (e.g., `Project.summary`, `RiskReport.project`) to speed up reads without joins.
- **`populate()`:** Mongoose helper that resolves `ObjectId` references via a secondary `$in` query.
- **Aggregation Pipeline:** Server-side MongoDB data processing stages (`$match`, `$group`, `$sum` in `stats.service.js`).
- **JWT:** JSON Web Token (`header.payload.signature`) signed with HMAC-SHA256 (`HS256`) using `JWT_SECRET`.
- **`httpOnly` Cookie:** Browser cookie inaccessible to client-side JavaScript (`document.cookie`), protecting against XSS token theft.
- **`bcrypt`:** Salted, slow adaptive password hashing algorithm (`BCRYPT_ROUNDS = 10`).
- **CORS:** Cross-Origin Resource Sharing headers allowing the React origin to call the Express origin with credentials.
- **SSRF:** Server-Side Request Forgery—prevented here by `validateGitHubRepoUrl` allowing only `https://github.com/...`.

## 14.9 3–5 Minute Presentation Script (Natural Spoken Delivery)

> *"Good morning/afternoon Professor. For DriftLogg, my primary responsibility was designing and implementing the backend and MongoDB database layer inside the `server/` folder—covering the Express architecture, database connection, all 9 Mongoose schemas and relationships, JWT cookie authentication, and role-based workspace access control.*
>
> *To start with the overall architecture: our React frontend communicates with our Express 5 backend over HTTP using Axios configured with `withCredentials: true`. On startup, `server.js` validates environment rules from `config/env.js`, connects to MongoDB through `config/db.js`, and runs `initializeDatabase()` to create collections and non-destructive indexes across all 9 models. Every API request passes through CORS, JSON and cookie parsers, rate limiters on auth and scan routes, a `requireDatabase` health guard that returns 503 if MongoDB drops, JWT authentication, and finally a centralized error handler.*
>
> *For authentication, we avoided storing JWTs in `localStorage` because JavaScript can read `localStorage` if an XSS bug occurs. Instead, `auth.controller.js` hashes passwords with `bcryptjs` at 10 salt rounds and signs a 7-day JWT containing `{ id, role }`, storing it inside an `httpOnly` cookie named `token`. On every protected route, `requireAuth` verifies that signature, loads the user without the password field—using both `.select("-password")` and a `User` schema `toJSON` transform—and rejects deactivated or deleted users immediately.*
>
> *The core of my database work is the 9-model schema design in `src/models/`. Rather than putting a team role directly on `User` or embedding an unbounded array of members inside a team, I separated `User`, `Workspace`, and a `Membership` join collection. Every new user automatically receives a personal workspace where they are `team_admin`, so personal and team projects flow through the exact same access control in `access.service.js`. A user can be a `developer` in one team and a `team_admin` in another, and `workspace.service.js` explicitly blocks demoting or removing the last `team_admin`.*
>
> *For dependency analysis, we track full historical audits: a `Project` has many `Scan` runs numbered sequentially (`scanNumber` 1, 2, 3...) protected by a unique compound index with retry logic for parallel requests. Each `Scan` captures its own `Dependency` snapshot and generates one `RiskReport` per package. Because a risk report is an audit record of what was true at scan time, every field on `RiskReport` is marked `immutable: true` and pre-update query hooks block any edits. At the same time, `Project` caches `latestScan` and `summary` so the dashboard loads in one query, and `PackageCache` uses a MongoDB TTL index (`expiresAt`) to automatically expire cached npm metadata after 6 hours.*
>
> *Finally, because long dependency and deployment scans call external APIs like OSV, CISA KEV, npm, and GitHub, the POST endpoints queue the scan, return `201` immediately, and execute the pipeline in the background via `setImmediate` while streaming logs to MongoDB for frontend polling. We verified the entire layer with 112 automated tests across 46 suites using `node:test`, Supertest, and `mongodb-memory-server` so tests never touch production data. I'd be happy to walk through any model, query, or security decision in detail."*

---

## Verification Checklist: Complete `server/` Coverage

- **Root files:** `package.json`, `.env.example`, `README.md` (with discrepancies documented), `.env` (purpose & gitignore documented without exposing secrets), `package-lock.json` (excluded as generated lockfile).
- **`src/` & `src/config/`:** `server.js`, `app.js`, `config/env.js`, `config/db.js`.
- **`src/controllers/` & `src/middleware/`:** `auth.controller.js`, `auth.js`, `database.js`, `security.js`.
- **`src/routes/`:** `health.routes.js`, `auth.routes.js`, `project.routes.js`, `scan.routes.js`, `deployment.routes.js`, `admin.routes.js`.
- **`src/models/`:** `index.js`, `shared.js`, `User.js`, `Workspace.js`, `Membership.js`, `Project.js`, `Scan.js`, `Dependency.js`, `RiskReport.js`, `PackageCache.js`, `DeploymentScan.js`.
- **`src/services/` & `src/services/analyzer/`:** `index.js`, `access.service.js`, `user.service.js`, `workspace.service.js`, `project.service.js`, `scan.service.js`, `scan.runner.js`, `scan.logger.js`, `report.service.js`, `stats.service.js`, `deployment.runner.js`, `analyzer/index.js`, `analyzer/ingest.stage.js`, `analyzer/security.stage.js`, `analyzer/enrich.stage.js`, `analyzer/scoring.stage.js`.
- **`src/deploy/` & `src/deploy/rules/`:** `index.js`, `deploy.pipeline.js`, `findings.js`, `repo-snapshot.js`, `deploy.ingest.stage.js`, `deploy.config.stage.js`, `deploy.code.stage.js`, `deploy.boot.stage.js`, `deploy.scoring.stage.js`, `README.md`, `rules/index.js`, `rules/render.js`, `rules/render.rules.js`, `rules/vercel.js`, `rules/vercel.rules.js`, `rules/docker.js`, `rules/docker.rules.js`.
- **`src/utils/`, `scripts/`, `tests/`:** `errors.js`, `token.js`, `db-check.js`, `db-demo.js`, `tests/helpers/testDb.js`, and all 11 `tests/*.test.js` files.
- **Excluded:** `server/node_modules/` (third-party packages), `server/package-lock.json` (auto-generated npm lockfile), and `server/.env` secret values (security).
