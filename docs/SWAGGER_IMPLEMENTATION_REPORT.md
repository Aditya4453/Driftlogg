# DriftLogg — Step 1 Implementation Report

This document explains every feature implemented under **Step 1 Tasks** in **DriftLogg** (a MERN-based software supply-chain dependency risk intelligence and deployment readiness platform). It is written as a practical study and viva-preparation reference based directly on the implemented source code.

---

## Quick Summary: Existing Platform vs. Newly Implemented Features

| Area | Already Existing Before Step 1 | Newly Implemented in Step 1 |
|---|---|---|
| **API Documentation** | Routes existed across 6 Express router files (`health`, `auth`, `projects`, `scans`, `deployment`, `admin`), with no interactive API docs. | Added OpenAPI 3.0.3 specification ([`server/src/config/swagger.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/config/swagger.js)), mounted Swagger UI at `/api-docs` with route-scoped Helmet CSP ([`server/src/app.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/app.js)), and added **API Docs (Swagger)** link in [`client/src/components/layout/Sidebar.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/components/layout/Sidebar.tsx). |
| **GitHub Authentication** | Backend only read a single server-wide `process.env.GITHUB_TOKEN` during repo scans. Users could not connect their own token. | Added AES-256-GCM encryption utility ([`server/src/utils/crypto.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/utils/crypto.js)), `User.githubToken` (`select: false`), `hasGithubToken` boolean in `/api/auth/me`, `/api/auth/summary`, and `/api/auth/profile`, PAT save/remove/validation in [`user.service.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/user.service.js), personal PAT precedence in both scan runners, and a GitHub PAT management UI in [`client/src/features/settings/SettingsPage.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/features/settings/SettingsPage.tsx). |
| **Report & Patch Exports** | Dependency risk reports and deployment `fixPlan` diffs could only be viewed in the UI or copied one finding at a time. | Created [`client/src/utils/exportReport.ts`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/utils/exportReport.ts) with `downloadAuditMarkdown()` and `downloadGitPatch()`, and added **Export Audit (.md)** and **Download Fixes (.patch)** buttons in [`client/src/features/projects/ProjectDetailView.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/features/projects/ProjectDetailView.tsx). |
| **Repository Hygiene & Tests** | `client/.env.example`, `server/.env.example`, `docs/` tracked files, and 11 backend test files existed. | Verified placeholder-only `.env.example` files (added `GITHUB_TOKEN_ENCRYPTION_KEY` and `GITHUB_TOKEN` placeholders to `server/.env.example`), confirmed `docs/` already has tracked files, and added 8 new automated integration/unit tests in [`server/tests/dhriti_step1.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/dhriti_step1.test.js). |

---

# Feature 1: Swagger / OpenAPI 3.0 Documentation

## 1. Feature Overview
- **What is it?** Interactive, browser-based API documentation generated from a formal OpenAPI 3.0.3 specification and served directly by the Express backend at `/api-docs`, paired with a direct navigation link in the React sidebar.
- **Why was it required?** DriftLogg exposes 20+ endpoints across authentication, projects, dependency scans, deployment checks, and admin analytics. Without interactive docs, frontend developers, testers, and viva evaluators have to read every route file manually to know URLs, payloads, status codes, and cookie requirements.
- **Problem solved & purpose:** Provides a single, self-documenting, interactive API explorer ("Try it out") that always matches the actual implemented backend routes.

## 2. Implementation Location

| File Path | Responsibility |
|---|---|
| [`server/package.json`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/package.json) | Added `swagger-ui-express` runtime dependency. |
| [`server/src/config/swagger.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/config/swagger.js) | Defines and exports the complete OpenAPI 3.0.3 `swaggerSpec` object (servers, tags, security schemes, component schemas, paths, request/response examples). |
| [`server/src/app.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/app.js) | Imports `swaggerUi` and `swaggerSpec`, mounts Swagger UI at `/api-docs`, and adjusts Helmet CSP **only** on `/api-docs` so Swagger UI scripts/styles execute without weakening API security. |
| [`client/src/components/layout/Sidebar.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/components/layout/Sidebar.tsx) | Adds the **API Docs (Swagger)** external link (`target="_blank" rel="noopener noreferrer"`) pointing to `<backendOrigin>/api-docs`. |
| [`client/src/index.css`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/index.css) | Extends `.sidebar button` rules to `.sidebar a.sidebar-link` so the Swagger anchor matches existing sidebar buttons visually. |

## 3. How It Was Implemented
1. **Package Installation:** Installed `swagger-ui-express` inside `server/`.
2. **OpenAPI 3.0.3 Specification (`server/src/config/swagger.js`):**
   - Configured `servers` with `/` first (relative to whichever host serves Swagger UI—localhost or Render) and `http://localhost:5000` second.
   - Configured `cookieAuth` (`type: "apiKey"`, `in: "cookie"`, `name: "token"`) matching DriftLogg's actual `httpOnly` JWT cookie auth.
   - Defined reusable schemas (`ErrorResponse`, `HealthResponse`, `User`, `UserSummary`, `RiskSummary`, `Project`, `ScanLogEntry`, `Scan`, `RiskReport`, `DeploymentFinding`, `DeploymentFixPlan`, `DeploymentScan`, `SystemStats`).
   - Documented every mounted route:
     - `GET /api/health`
     - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/auth/summary`, `PATCH /api/auth/profile`
     - `GET /api/projects`, `POST /api/projects`, `GET /api/projects/{projectId}`, `DELETE /api/projects/{projectId}`
     - `POST /api/projects/{projectId}/analyze`, `POST /api/projects/{projectId}/scans`, `GET /api/projects/{projectId}/scans`, `GET /api/scans/{scanId}`, `GET /api/projects/{projectId}/report`
     - `POST /api/projects/{projectId}/deployment-scan`, `GET /api/deployment-scans/{scanId}`, `GET /api/projects/{projectId}/deployment-report`
     - `GET /api/admin/stats`, `GET /api/admin/users`, `GET /api/admin/projects`
3. **Scoped Helmet CSP & Route Mounting (`server/src/app.js`):**
   - Global `helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } })` remains active for the entire server.
   - On `/api-docs` specifically, `helmet.contentSecurityPolicy(...)` overrides CSP using `helmet.contentSecurityPolicy.getDefaultDirectives()` plus `"script-src": ["'self'", "'unsafe-inline'"]`, `"style-src": ["'self'", "'unsafe-inline'"]`, and `"img-src": ["'self'", "data:", "https:"]` (and disables `upgrade-insecure-requests` in non-production so HTTP localhost assets load cleanly).
   - Mounts `swaggerUi.serve` and `swaggerUi.setup(swaggerSpec, { customSiteTitle: "DriftLogg API Documentation" })`.
4. **Sidebar Navigation (`client/src/components/layout/Sidebar.tsx`):**
   - Derives `SWAGGER_DOCS_URL` from `API_BASE_URL` (`${API_BASE_URL.replace(/\/api\/?$/, "")}/api-docs`) so it works automatically in both local dev (`http://localhost:5000/api-docs`) and production deployments (`https://<api-host>/api-docs`).
   - Renders an `<a className="sidebar-link" target="_blank" rel="noopener noreferrer">` in `.sidebar-bottom` below the Documentation button.

## 4. Technologies, Libraries and Concepts Used
- **OpenAPI 3.0.3:** Industry-standard JSON/YAML schema format for describing REST APIs, parameters, authentication schemes, and payloads.
- **`swagger-ui-express`:** Express middleware that serves static Swagger UI assets and renders `swaggerSpec` as an interactive HTML web page.
- **Helmet Content Security Policy (CSP):** HTTP response header (`Content-Security-Policy`) that restricts where scripts, styles, and images can load from to mitigate XSS attacks. Scoping `'unsafe-inline'` strictly to `/api-docs` preserves strict CSP across all `/api/*` endpoints.

## 5. How to Use the Feature
- **From the UI:** Log into DriftLogg and click **API Docs (Swagger)** at the bottom of the left sidebar. It opens `/api-docs` in a new browser tab.
- **Directly in browser / testing:**
  1. Start the backend (`npm --prefix server run dev`).
  2. Visit `http://localhost:5000/api-docs`.
  3. Expand any endpoint (e.g. `GET /api/health` or `POST /api/auth/login`), click **Try it out**, provide JSON input, and click **Execute**. (Because `POST /api/auth/login` sets the `token` cookie on the same origin, subsequent protected requests in Swagger UI authenticate automatically.)

## 6. Example Workflow
1. Developer clicks **API Docs (Swagger)** in the sidebar -> opens `http://localhost:5000/api-docs`.
2. Developer expands `POST /api/auth/login` -> enters valid email/password -> executes -> server responds `200` and sets the `token` cookie.
3. Developer expands `GET /api/projects` -> clicks **Execute** -> browser sends the `token` cookie and displays the user's JSON project array.

## 7. Important Technical Details
- **Why not disable Helmet CSP globally?** Disabling `contentSecurityPolicy: false` globally would weaken XSS protections on the whole API. Overriding CSP only inside `app.use("/api-docs", ...)` keeps `/api/*` protected with `script-src 'self'`.
- **Order in `app.js`:** `/api-docs` is mounted *before* `app.use("/api", requireDatabase)`, so Swagger documentation remains readable even if MongoDB is temporarily offline.

## 8. Verification
- Verified in [`server/tests/dhriti_step1.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/dhriti_step1.test.js):
  - `GET /api-docs/` returns `200` with Swagger UI HTML (`DriftLogg API Documentation`) and `'unsafe-inline'` in CSP.
  - `GET /api-docs/swagger-ui-init.js` returns `200` containing `"DriftLogg API"`.
  - `GET /api/health` still receives strict CSP (`default-src 'self'`, without `script-src 'self' 'unsafe-inline'`).
  - Verified `client` build passes cleanly (`npm --prefix client run build`).

---

# Feature 2: Personal GitHub PAT Integration (Backend + Frontend)

## 1. Feature Overview
- **What is it?** Allows each authenticated user to save, update, or remove their own GitHub Personal Access Token (PAT) in Workspace Settings, encrypted at rest with AES-256-GCM, and automatically used when scanning private GitHub repositories.
- **Why was it required?** Previously, DriftLogg could only scan public repositories (or private ones accessible via a single shared server `GITHUB_TOKEN`). Individual users needed a secure way to scan their own private repositories without sharing tokens across users or storing plaintext secrets in MongoDB.
- **Problem solved & purpose:** Enables per-user private repository dependency & deployment scanning while guaranteeing the raw PAT is never stored in plaintext and never returned in any API response.

## 2. Implementation Location

| File Path | Responsibility |
|---|---|
| [`server/src/utils/crypto.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/utils/crypto.js) | Implements `encryptSecret()` and `decryptSecret()` using Node's `node:crypto` **AES-256-GCM** authenticated encryption and `GITHUB_TOKEN_ENCRYPTION_KEY`. |
| [`server/src/models/User.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/models/User.js) | Adds `githubToken` (`select: false`), strips `githubToken` in `toJSON.transform`, and provides `setGithubToken()` / `getGithubToken()` instance helpers. |
| [`server/src/services/user.service.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/user.service.js) | Adds `hasUserGithubToken()` and `getDecryptedGithubToken()`, updates `updateUserProfile()` to validate/encrypt/unset `githubToken`, and includes `hasGithubToken` in `verifyCredentials()`, `getUserSummary()`, and `updateUserProfile()`. |
| [`server/src/controllers/auth.controller.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/controllers/auth.controller.js) | Updates `register` and `me` to return `hasGithubToken: Boolean` without ever exposing `githubToken`. |
| [`server/src/routes/scan.routes.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/routes/scan.routes.js) | Passes `req.user._id` to `executeScanInBackground()`. |
| [`server/src/services/scan.runner.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/scan.runner.js) | Loads and decrypts the triggering user's PAT via `getDecryptedGithubToken()` and passes `githubToken` into `runDependencyAnalysis()`. |
| [`server/src/services/analyzer/ingest.stage.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/analyzer/ingest.stage.js) | Updates `ingestManifest`, `fetchGitHubFile`, and `fetchGitHubTree` to use `githubToken \|\| process.env.GITHUB_TOKEN`. |
| [`server/src/routes/deployment.routes.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/routes/deployment.routes.js) | Passes `userId: req.user._id` to `executeDeploymentScanInBackground()`. |
| [`server/src/services/deployment.runner.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/src/services/deployment.runner.js) | Loads and decrypts the user's PAT and sets `pipelineInput.token` for `runDeploymentErrorPipeline()` (`deploy.ingest.stage.js` already checks `token \|\| process.env.GITHUB_TOKEN \|\| process.env.GH_TOKEN`). |
| [`client/src/types/user.ts`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/types/user.ts) | Adds optional `hasGithubToken?: boolean` to `User`. |
| [`client/src/services/auth.service.ts`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/services/auth.service.ts) | Extends `updateProfile()` payload type with `githubToken?: string \| null`. |
| [`client/src/App.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/App.tsx) | Passes `currentUser` and `onUserUpdated` callback to `SettingsPage`. |
| [`client/src/features/settings/SettingsPage.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/features/settings/SettingsPage.tsx) | Implements the GitHub PAT section (password input, Save/Update button, Remove button, connection status badge, loading state, success/error feedback). |

## 3. How It Was Implemented

### Backend Flow
1. **Encryption at Rest (`server/src/utils/crypto.js`):**
   - `getEncryptionKey()` reads `process.env.GITHUB_TOKEN_ENCRYPTION_KEY` and derives a 32-byte key via SHA-256 (`crypto.createHash("sha256")`). In production (`NODE_ENV === "production"`), missing `GITHUB_TOKEN_ENCRYPTION_KEY` throws an error; in development/test, a deterministic dev fallback is derived so local tests run without extra setup.
   - `encryptSecret(plaintext)` generates a fresh 12-byte random IV (`crypto.randomBytes(12)`), encrypts with `aes-256-gcm`, retrieves the 16-byte authentication tag, and returns `enc:v1:<ivHex>:<authTagHex>:<ciphertextHex>`.
   - `decryptSecret(storedValue)` parses `enc:v1:...`, sets the GCM auth tag, and decrypts back to UTF-8 (returning `null` if malformed or tampered).
2. **Schema & Serialization Protection (`server/src/models/User.js`):**
   - `githubToken` has `{ type: String, select: false }`, so `User.find()`, `User.findById()`, `GET /api/admin/users`, and `requireAuth` never fetch `githubToken` unless `.select("+githubToken")` is explicitly requested.
   - `toJSON.transform` deletes both `ret.password` and `ret.githubToken` as defense-in-depth.
3. **Profile & Me Endpoints (`PATCH /api/auth/profile`, `GET /api/auth/me`, `GET /api/auth/summary`):**
   - `PATCH /api/auth/profile` accepts `{ name, timezone, githubToken }`.
   - If `githubToken` is `null` or `""` (after trim), MongoDB runs `$unset: { githubToken: 1 }`.
   - If `githubToken` is a non-empty string, `updateUserProfile()` rejects whitespace (`/\s/`) or lengths outside `10..255` with `400`, encrypts it via `encryptSecret()`, and saves via `$set: { githubToken }`.
   - `GET /api/auth/me` calls `hasUserGithubToken(req.user._id)` (using `User.exists({ _id, githubToken: { $exists: true, $nin: [null, ""] } })`) and returns `{ ...req.user.toJSON(), hasGithubToken }`.
4. **Scan Precedence (`scan.runner.js` & `deployment.runner.js`):**
   - Both background runners query `getDecryptedGithubToken(effectiveUserId)` (using `.select("+githubToken")` and `decryptSecret()`).
   - If the user has a personal PAT, it takes precedence (`Authorization: Bearer <pat>` in `ingest.stage.js`, `Authorization: token <pat>` in `deploy.ingest.stage.js`).
   - If the user has no personal PAT, both stages automatically fall back to `process.env.GITHUB_TOKEN` (and `GH_TOKEN` in `deploy.ingest.stage.js`), or send unauthenticated requests for public repositories if no env token is set.

### Frontend Flow (`SettingsPage.tsx`)
- Replaces the `"Integrations"` placeholder in `SettingsPage.tsx` with a full **GitHub Personal Access Token** form (plus a quick status row and **"Connect PAT" / "Manage PAT"** shortcut inside `"Risk policy"`).
- Displays a live **Connection status** pill (`Connected` in lime green vs. `Not connected`).
- Uses `<input type="password" autoComplete="new-password" />` so typed tokens are masked and saved tokens are never fetched or shown.
- Handles `patLoading` disabled states, `Save token` / `Update token`, `Remove token` (visible when `hasGithubToken === true`), and clear success/error status banners.
- Calls `onUserUpdated(updated)` so `App.tsx` updates `currentUser.hasGithubToken` immediately across the session.

## 4. Technologies, Libraries and Concepts Used
- **AES-256-GCM (`node:crypto`):** Authenticated symmetric encryption providing both confidentiality (cipher) and integrity/tamper detection (authentication tag).
- **Mongoose Field Projection Exclusion (`select: false`):** Prevents sensitive fields from being returned in queries unless explicitly opted in with `+githubToken`.
- **GitHub Personal Access Token (PAT):** Bearer/token credential used in HTTP `Authorization` headers to access private GitHub REST API `/repos/...` endpoints and raise rate limits.
- **React Controlled Forms & State:** Manages masked input, loading spinners/labels, and feedback alerts cleanly.

## 5. How to Use the Feature
- **Via the UI:**
  1. Log in and open **Settings** in the sidebar.
  2. Click **03 · Integrations** (or click **Connect PAT** under **Private GitHub repository access** in Risk policy).
  3. Paste your GitHub PAT into the masked password field and click **Save token**.
  4. Status updates to **Connected**. To revoke it from DriftLogg, click **Remove token**.
- **Via the API (Swagger / curl):**
  - Save PAT: `PATCH /api/auth/profile` with body `{ "githubToken": "ghp_..." }` -> `200` with `{ ..., "hasGithubToken": true }`.
  - Check status: `GET /api/auth/me` -> `200` with `{ ..., "hasGithubToken": true }` (never includes `githubToken`).
  - Remove PAT: `PATCH /api/auth/profile` with body `{ "githubToken": null }` -> `200` with `{ ..., "hasGithubToken": false }`.

## 6. Example Workflow
1. Alice registers on DriftLogg (`hasGithubToken: false`).
2. Alice opens **Settings -> Integrations**, enters her GitHub PAT with `repo` read access, and clicks **Save token**. The backend validates and encrypts it as `enc:v1:...` in MongoDB and returns `{ hasGithubToken: true }`.
3. Alice adds her private repo `https://github.com/alice/internal-api` and runs both a Dependency Scan and a Deployment Check.
4. `scan.runner.js` and `deployment.runner.js` decrypt Alice's PAT in memory, pass it to GitHub API `fetch()` calls, complete the scans, and never write the PAT to `Scan.logs`, `DeploymentScan.logs`, or API responses.
5. Bob (another user without a PAT) runs a public repo scan; his scan falls back to `process.env.GITHUB_TOKEN` (or unauthenticated public access).

## 7. Important Technical Details
- **Why AES-256-GCM instead of bcrypt hashing?** `bcrypt` is one-way (irreversible) and only works for verifying passwords. DriftLogg needs to send the actual GitHub PAT to `api.github.com` during background scans, so reversible encryption at rest (`AES-256-GCM`) is required.
- **Log Redaction:** `scan.runner.js` only logs `hasPersonalGithubToken: Boolean(...)` (never the token), and `scan.logger.js` automatically redacts any metadata key containing `token`.
- **Production Requirement:** When `NODE_ENV=production`, `GITHUB_TOKEN_ENCRYPTION_KEY` must be configured in `server/.env` (or Render env vars); otherwise encrypting/decrypting throws an explicit error rather than using the development fallback.

## 8. Verification
- Verified in [`server/tests/dhriti_step1.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/dhriti_step1.test.js):
  - `encryptSecret()` produces `enc:v1:...` ciphertext without plaintext and `decryptSecret()` restores the original string.
  - `PATCH /api/auth/profile` validates format (`400` on `"bad"`), saves encrypted PAT, exposes `hasGithubToken: true`, omits `githubToken` from all responses (`/profile`, `/me`, `/summary`), and removes it on `null`/`""`.
  - Private repo dependency & deployment scans pass using the user's personal PAT (even when a different `process.env.GITHUB_TOKEN` is present), fall back to `process.env.GITHUB_TOKEN` after removal, and keep public repo scans working with no tokens.
  - Verified `Scan` and `DeploymentScan` database documents never contain the PAT string.

---

# Feature 3: Export Utilities (`exportReport.ts` & `ProjectDetailView.tsx`)

## 1. Feature Overview
- **What is it?** Client-side export utilities that let users download a structured Markdown security & deployment audit report (`<project>-audit-report.md`) and a unified Git patch file (`<project>-fixes.patch`) directly from a project's detail page.
- **Why was it required?** Engineers need portable audit artifacts to attach to pull requests, compliance tickets, or viva demos, and a single `.patch` file they can inspect or apply locally with `git apply`.
- **Problem solved & purpose:** Converts live dependency risk reports and deployment fix plans into standard `.md` and `.patch` files without inventing missing data or requiring extra backend storage.

## 2. Implementation Location

| File Path | Responsibility |
|---|---|
| [`client/src/utils/exportReport.ts`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/utils/exportReport.ts) | Implements `downloadAuditMarkdown()` and `downloadGitPatch()` along with safe filename sanitization, advisory/CVE extraction, unified diff validation, and browser `Blob` download helpers. |
| [`client/src/features/projects/ProjectDetailView.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/features/projects/ProjectDetailView.tsx) | Adds **Export Audit (.md)** and **Download Fixes (.patch)** buttons to `.project-actions` and displays a dismissible status/warning banner (`exportFeedback`). |
| [`client/src/types/package.ts`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/types/package.ts) & [`client/src/App.tsx`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/src/App.tsx) | Forwards optional `evidence` and `replacement` fields from `RiskReport` onto `PackageDependency` so exported Markdown includes actual CVE/advisory evidence and replacement recommendations. |

## 3. How It Was Implemented
1. **`downloadAuditMarkdown()` (`client/src/utils/exportReport.ts`):**
   - Sanitizes `project?.name` into `<project>-audit-report.md` (fallback `driftlogg-project-audit-report.md`).
   - Builds three Markdown sections strictly from available `project`, `packages`, and `deployScan` state:
     - **Header & Metadata:** Generated timestamp, source (`GitHub Repository` or `package.json Manifest`), repo URL/detail, project status, last updated time.
     - **1. Dependency Risk Summary:** Health score (`/100` or `"Not available"`), derived dependency verdict (`blocked` / `review` / `ready` / `"Not scanned yet"`), total/high/medium/low counts.
     - **2. Affected Dependencies & Vulnerability Details:** Sorted Markdown table (`Package`, `Version`, `Severity`, `Risk Score`, `Scope`, `Advisories / CVEs`, `Reasons`, `Remediation`), plus detailed evidence bullets for non-low packages. Extracts real CVE/GHSA/MAL IDs via regex from `reasons` and `evidence`.
     - **3. Deployment Readiness & Blockers:** Target platform, topology, package manager, pinned commit SHA, deployment score, verdict, static coverage, grouped deployment blockers and other findings with fix descriptions, and `fixPlan.summary`.
   - Gracefully writes explicit `"No dependency scan results are available..."` / `"No deployment readiness scan has been executed..."` notices when scans haven't been run yet (never fabricates data).
2. **`downloadGitPatch()` (`client/src/utils/exportReport.ts`):**
   - Inspects `deployScan?.fixPlan?.files`.
   - Extracts each `patch` string and validates it with `isValidUnifiedDiff()`, requiring actual `--- `, `+++ `, and `@@ -x,y +a,b @@` unified diff headers.
   - Normalizes `\r\n` to `\n`, deduplicates identical diffs, ensures trailing newlines, and joins them into `<project>-fixes.patch`.
   - If `fixPlan?.files` is empty or contains no valid unified diffs, **does not download an empty/misleading file**—returns `{ downloaded: false, patchCount: 0, message: "..." }` so `ProjectDetailView` shows a clear warning message.
3. **UI Integration (`ProjectDetailView.tsx`):**
   - Adds **Export Audit (.md)** and **Download Fixes (.patch)** buttons in the project header action bar using existing `secondary-button` styling and `Icon` (`file`, `code`).
   - Displays a dismissible status banner when an audit report downloads or when no valid diffs are available.

## 4. Technologies, Libraries and Concepts Used
- **Browser `Blob` & `URL.createObjectURL`:** Generates downloadable `.md` and `.patch` files completely client-side with zero extra server round-trips.
- **Markdown Generation:** Produces GitHub-Flavored Markdown tables and headings readable in GitHub, VS Code, or any viewer.
- **Unified Git Diff Format (`--- a/...`, `+++ b/...`, `@@ ... @@`):** Standard patch format recognized by `git apply`.

## 5. How to Use the Feature
1. Open any project in DriftLogg (**Projects** -> click a project).
2. Click **Export Audit (.md)** in the top-right action bar to download `<project>-audit-report.md`.
3. To download automated deployment fixes, run a **Deployment Check** (under the **Deployment Readiness** tab), then click **Download Fixes (.patch)**.
4. Apply the downloaded patch in a local clone using:
   ```bash
   git apply <project>-fixes.patch
   ```

## 6. Example Workflow
1. User runs a Dependency Scan (`lodash` flagged high risk with `CVE-2020-8203`) and a Deployment Check (`RENDER_LISTEN_HARDCODED_PORT` blocker with a unified diff in `fixPlan`).
2. User clicks **Export Audit (.md)** -> downloads `checkout-api-audit-report.md` containing the `86/100` score, `CVE-2020-8203` details, and `RENDER_LISTEN_HARDCODED_PORT` blocker.
3. User clicks **Download Fixes (.patch)** -> downloads `checkout-api-fixes.patch` containing only valid unified diffs, ready for `git apply`.
4. If the user clicks **Download Fixes (.patch)** on a project with zero `fixPlan` patches, no file is downloaded and a clear amber banner explains why.

## 7. Important Technical Details
- **Zero Fabrication:** Missing scans, scores, or CVEs never produce fake numbers or synthetic diffs.
- **Patch Validation:** Rules like `DOCKERFILE_MISSING` produce `fix.patch: ""` in the backend; `isValidUnifiedDiff()` strictly filters those out so the `.patch` file never contains broken empty headers that would fail `git apply`.

## 8. Verification
- Verified TypeScript compilation and Vite bundle (`npx --prefix client tsc --noEmit` and `npm --prefix client run build` passed).
- Verified `downloadAuditMarkdown()` and `downloadGitPatch()` behavior with a Node verification run, including running `git apply --check` on the generated `.patch` file inside a temporary Git repository (**PASSED**).

---

# Feature 4: Repository Hygiene & Verification

## 1. Feature Overview & Implementation Location
- **What was checked & updated:**
  - [`client/.env.example`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/client/.env.example): Checked and confirmed it contains only `VITE_API_URL=http://localhost:5000/api` (no secrets).
  - [`server/.env.example`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/.env.example): Kept all existing documented variables (`MONGO_URI`, `PORT`, `CLIENT_URL`, `JWT_SECRET`, `NODE_ENV`) and appended placeholder documentation for `GITHUB_TOKEN_ENCRYPTION_KEY=` and `GITHUB_TOKEN=` without any real secrets.
  - `docs/.gitkeep`: Checked `git ls-files docs` — `docs/` already contains 5 tracked files (`ARCHITECTURE_BLUEPRINT.md`, `README.md`, `TECHNICAL_DOCUMENTATION.md`, etc.) plus this new report, so `docs/.gitkeep` was not needed.
  - [`server/tests/step1.test.js`](file:///c:/Users/web/OneDrive/Desktop/Cloned/Driftlogg/server/tests/step1.test.js): Added 8 automated tests covering Swagger UI + scoped Helmet CSP, OpenAPI path coverage, AES-256-GCM encryption, PAT save/mask/remove endpoints, and private/fallback/public GitHub scanning.

## 2. Final Verification Results

| Check Command | Scope | Observed Result |
|---|---|---|
| `npm --prefix server test` | All 12 server test files (`tests/*.test.js`) using `node:test`, `supertest`, and `mongodb-memory-server` | **120 passed, 0 failed, 0 skipped** across **50 suites** (exit code `0`) |
| `npx --prefix client tsc --noEmit` | Full client TypeScript type-check | **0 errors** (exit code `0`) |
| `npm --prefix client run build` | Vite production bundle (`vite build`) | **Built 108 modules in 1.62s** (exit code `0`) |
| Export verification (`verify-export.mjs` in scratch) | `downloadAuditMarkdown()`, `downloadGitPatch()`, and `git apply --check` on generated patch | **PASSED** (exit code `0`) |
