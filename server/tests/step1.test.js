import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import request from "supertest"
import { createApp } from "../src/app.js"
import { swaggerSpec } from "../src/config/swagger.js"
import { User, Scan, DeploymentScan } from "../src/models/index.js"
import { decryptSecret, encryptSecret } from "../src/utils/crypto.js"
import {
  clearCollections,
  connectTestDb,
  disconnectTestDb,
} from "./helpers/testDb.js"

const tokenCookie = (res) =>
  (res.headers["set-cookie"] || []).find((c) => c.startsWith("token="))

async function waitForScanFinished(app, cookie, scanId, maxAttempts = 40) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const res = await request(app)
      .get(`/api/scans/${scanId}`)
      .set("Cookie", cookie)
    if (res.body.status === "completed" || res.body.status === "failed") {
      return res.body
    }
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
  throw new Error(`Timed out waiting for scan ${scanId}`)
}

async function waitForDeployFinished(app, cookie, scanId, maxAttempts = 40) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const res = await request(app)
      .get(`/api/deployment-scans/${scanId}`)
      .set("Cookie", cookie)
    if (res.body.status === "completed" || res.body.status === "failed") {
      return res.body
    }
    await new Promise((resolve) => setTimeout(resolve, 60))
  }
  throw new Error(`Timed out waiting for deployment scan ${scanId}`)
}

describe("Step 1: Swagger Docs & Personal GitHub PAT Integration", () => {
  const app = createApp()
  const originalFetch = globalThis.fetch
  const originalEnvGhToken = process.env.GITHUB_TOKEN

  before(connectTestDb)
  afterEach(clearCollections)
  after(disconnectTestDb)

  beforeEach(() => {
    globalThis.fetch = originalFetch
    if (originalEnvGhToken === undefined) delete process.env.GITHUB_TOKEN
    else process.env.GITHUB_TOKEN = originalEnvGhToken
  })

  describe("Swagger / OpenAPI (/api-docs)", () => {
    it("serves Swagger UI HTML at /api-docs/ with scoped CSP while keeping strict CSP on API routes", async () => {
      const docsRes = await request(app).get("/api-docs/").expect(200)
      assert.match(docsRes.text, /swagger-ui/i)
      assert.match(docsRes.text, /DriftLogg API Documentation/)
      assert.match(docsRes.headers["content-security-policy"] || "", /unsafe-inline/)

      const initRes = await request(app)
        .get("/api-docs/swagger-ui-init.js")
        .expect(200)
      assert.match(initRes.text, /"DriftLogg API"/)

      const healthRes = await request(app).get("/api/health").expect(200)
      const apiCsp = healthRes.headers["content-security-policy"] || ""
      assert.ok(apiCsp.includes("default-src 'self'"))
      assert.ok(!apiCsp.includes("script-src 'self' 'unsafe-inline'"))
    })

    it("documents all core API route groups in swaggerSpec", () => {
      const paths = Object.keys(swaggerSpec.paths)
      assert.ok(paths.includes("/api/auth/login"))
      assert.ok(paths.includes("/api/auth/profile"))
      assert.ok(paths.includes("/api/projects"))
      assert.ok(paths.includes("/api/projects/{projectId}/scans"))
      assert.ok(paths.includes("/api/scans/{scanId}"))
      assert.ok(paths.includes("/api/projects/{projectId}/deployment-scan"))
      assert.ok(paths.includes("/api/deployment-scans/{scanId}"))
      assert.ok(paths.includes("/api/admin/stats"))
    })
  })

  describe("AES-256-GCM crypto utility & User PAT protection", () => {
    it("encrypts and decrypts tokens without storing plaintext", () => {
      const pat = "ghp_superSecretExampleToken123456"
      const encrypted = encryptSecret(pat)
      assert.ok(encrypted.startsWith("enc:v1:"))
      assert.ok(!encrypted.includes(pat))
      assert.equal(decryptSecret(encrypted), pat)
    })

    it("saves, masks, and removes GitHub PAT via /api/auth/profile and exposes only hasGithubToken", async () => {
      const reg = await request(app)
        .post("/api/auth/register")
        .send({
          name: "Dhriti",
          email: "dhriti@example.com",
          password: "Password123!",
        })
        .expect(201)

      assert.equal(reg.body.hasGithubToken, false)
      assert.equal(reg.body.githubToken, undefined)

      const cookie = tokenCookie(reg).split(";")[0]

      // 1. Initial GET /me -> hasGithubToken: false
      const meBefore = await request(app)
        .get("/api/auth/me")
        .set("Cookie", cookie)
        .expect(200)
      assert.equal(meBefore.body.hasGithubToken, false)
      assert.equal(meBefore.body.githubToken, undefined)

      // 2. Reject invalid PAT format
      await request(app)
        .patch("/api/auth/profile")
        .set("Cookie", cookie)
        .send({ githubToken: "bad" })
        .expect(400)

      // 3. Save valid PAT
      const secretPat = "ghp_MyPersonalPrivateRepoToken9876"
      const saveRes = await request(app)
        .patch("/api/auth/profile")
        .set("Cookie", cookie)
        .send({ githubToken: secretPat })
        .expect(200)

      assert.equal(saveRes.body.hasGithubToken, true)
      assert.equal(saveRes.body.githubToken, undefined)
      assert.doesNotMatch(JSON.stringify(saveRes.body), /ghp_MyPersonal/)

      // Verify DB stores encrypted value, excluded from normal queries
      const normalDoc = await User.findById(reg.body._id)
      assert.equal(normalDoc.githubToken, undefined)
      const docWithSecret = await User.findById(reg.body._id).select(
        "+githubToken",
      )
      assert.ok(docWithSecret.githubToken.startsWith("enc:v1:"))
      assert.notEqual(docWithSecret.githubToken, secretPat)
      assert.equal(docWithSecret.getGithubToken(), secretPat)

      // 4. GET /me and /summary return hasGithubToken: true without leaking token
      const meAfter = await request(app)
        .get("/api/auth/me")
        .set("Cookie", cookie)
        .expect(200)
      assert.equal(meAfter.body.hasGithubToken, true)
      assert.equal(meAfter.body.githubToken, undefined)

      const summaryAfter = await request(app)
        .get("/api/auth/summary")
        .set("Cookie", cookie)
        .expect(200)
      assert.equal(summaryAfter.body.user.hasGithubToken, true)
      assert.equal(summaryAfter.body.user.githubToken, undefined)

      // 5. Remove PAT
      const removeRes = await request(app)
        .patch("/api/auth/profile")
        .set("Cookie", cookie)
        .send({ githubToken: null })
        .expect(200)
      assert.equal(removeRes.body.hasGithubToken, false)
      assert.equal(removeRes.body.githubToken, undefined)

      const meRemoved = await request(app)
        .get("/api/auth/me")
        .set("Cookie", cookie)
        .expect(200)
      assert.equal(meRemoved.body.hasGithubToken, false)
    })
  })

  describe("Scan & Deployment Scan GitHub PAT Precedence", () => {
    it("uses user's personal PAT for private repo dependency & deployment scans and falls back to env GITHUB_TOKEN when unset", async () => {
      const seenAuthHeaders = []

      globalThis.fetch = async (url, options = {}) => {
        const u = typeof url === "string" ? url : url.toString()

        if (u.includes("api.github.com/") || u.includes("raw.githubusercontent.com/")) {
          const auth = options.headers?.Authorization || options.headers?.authorization || null
          seenAuthHeaders.push({ url: u, auth })

          // Simulate a private repository that requires a token
          if (u.includes("acme/private-repo") && !auth) {
            return { ok: false, status: 404, text: async () => JSON.stringify({ message: "Not Found" }) }
          }

          if (u.includes("/commits/")) {
            return {
              ok: true,
              status: 200,
              headers: new Headers(),
              json: async () => ({ sha: "1234567890abcdef1234567890abcdef12345678" }),
            }
          }
          if (u.includes("/git/trees/")) {
            return {
              ok: true,
              status: 200,
              headers: new Headers(),
              text: async () =>
                JSON.stringify({
                  truncated: false,
                  tree: [{ path: "package.json", type: "blob", mode: "100644", size: 120 }],
                }),
              json: async () => ({
                truncated: false,
                tree: [{ path: "package.json", type: "blob", mode: "100644", size: 120 }],
              }),
            }
          }
          if (u.includes("package-lock.json")) {
            return { ok: false, status: 404, headers: new Headers(), text: async () => "{}" }
          }
          if (u.includes("package.json")) {
            const pkgStr = JSON.stringify({
              name: "private-repo",
              version: "1.0.0",
              engines: { node: ">=20.0.0" },
              dependencies: { express: "^4.18.2" },
            })
            return {
              ok: true,
              status: 200,
              headers: new Headers(),
              text: async () =>
                u.includes("raw.githubusercontent.com")
                  ? pkgStr
                  : JSON.stringify({
                      encoding: "base64",
                      content: Buffer.from(pkgStr, "utf8").toString("base64"),
                    }),
            }
          }
        }

        if (u.includes("api.osv.dev/v1/querybatch")) {
          return { ok: true, status: 200, json: async () => ({ results: [{ vulns: [] }] }) }
        }
        if (u.includes("cisa.gov")) {
          return { ok: true, status: 200, json: async () => ({ vulnerabilities: [] }) }
        }
        if (u.includes("api.first.org")) {
          return { ok: true, status: 200, json: async () => ({ data: [] }) }
        }
        if (u.includes("registry.npmjs.org") || u.includes("api.deps.dev")) {
          return { ok: false, status: 404, json: async () => ({}) }
        }

        return { ok: false, status: 404, text: async () => "" }
      }

      const reg = await request(app)
        .post("/api/auth/register")
        .send({
          name: "Scanner",
          email: "scanner@example.com",
          password: "Password123!",
        })
        .expect(201)
      const cookie = tokenCookie(reg).split(";")[0]

      const projRes = await request(app)
        .post("/api/projects")
        .set("Cookie", cookie)
        .send({
          name: "private-repo",
          sourceType: "github",
          repositoryUrl: "https://github.com/acme/private-repo",
        })
        .expect(201)
      const projectId = projRes.body._id

      // 1. Save personal PAT and set a different env fallback to confirm personal PAT takes precedence
      process.env.GITHUB_TOKEN = "ghp_EnvFallbackToken0000"
      const personalPat = "ghp_PersonalUserToken9999"
      await request(app)
        .patch("/api/auth/profile")
        .set("Cookie", cookie)
        .send({ githubToken: personalPat })
        .expect(200)

      // Trigger dependency scan
      const scanRes = await request(app)
        .post(`/api/projects/${projectId}/scans`)
        .set("Cookie", cookie)
        .send({ sourceType: "github_repo" })
        .expect(201)
      const completedScan = await waitForScanFinished(app, cookie, scanRes.body._id)
      assert.equal(completedScan.status, "completed")

      // Trigger deployment scan
      const depScanRes = await request(app)
        .post(`/api/projects/${projectId}/deployment-scan`)
        .set("Cookie", cookie)
        .send({ target: "render" })
        .expect(201)
      const completedDeploy = await waitForDeployFinished(
        app,
        cookie,
        depScanRes.body._id,
      )
      assert.equal(completedDeploy.status, "completed")

      // Confirm personal PAT was used (not env fallback)
      assert.ok(
        seenAuthHeaders.some((h) => h.auth === `Bearer ${personalPat}`),
        "Dependency scan should use personal PAT",
      )
      assert.ok(
        seenAuthHeaders.some((h) => h.auth === `token ${personalPat}`),
        "Deployment scan should use personal PAT",
      )
      assert.ok(
        !seenAuthHeaders.some((h) => h.auth?.includes("EnvFallbackToken0000")),
        "Env fallback must not override personal PAT",
      )

      // Ensure logs never leak the PAT
      const scanDoc = await Scan.findById(scanRes.body._id)
      const deployDoc = await DeploymentScan.findById(depScanRes.body._id)
      assert.doesNotMatch(JSON.stringify(scanDoc), /PersonalUserToken9999/)
      assert.doesNotMatch(JSON.stringify(deployDoc), /PersonalUserToken9999/)

      // 2. Remove personal PAT -> falls back to process.env.GITHUB_TOKEN
      seenAuthHeaders.length = 0
      await request(app)
        .patch("/api/auth/profile")
        .set("Cookie", cookie)
        .send({ githubToken: "" })
        .expect(200)

      const fallbackScanRes = await request(app)
        .post(`/api/projects/${projectId}/scans`)
        .set("Cookie", cookie)
        .send({ sourceType: "github_repo" })
        .expect(201)
      const completedFallback = await waitForScanFinished(
        app,
        cookie,
        fallbackScanRes.body._id,
      )
      assert.equal(completedFallback.status, "completed")
      assert.ok(
        seenAuthHeaders.some((h) => h.auth === "Bearer ghp_EnvFallbackToken0000"),
        "Should fall back to process.env.GITHUB_TOKEN when personal PAT is removed",
      )

      // 3. Public repo works with no tokens at all
      delete process.env.GITHUB_TOKEN
      seenAuthHeaders.length = 0
      const pubProj = await request(app)
        .post("/api/projects")
        .set("Cookie", cookie)
        .send({
          name: "public-repo",
          sourceType: "github",
          repositoryUrl: "https://github.com/acme/public-repo",
        })
        .expect(201)

      const pubScanRes = await request(app)
        .post(`/api/projects/${pubProj.body._id}/scans`)
        .set("Cookie", cookie)
        .send({ sourceType: "github_repo" })
        .expect(201)
      const completedPub = await waitForScanFinished(
        app,
        cookie,
        pubScanRes.body._id,
      )
      assert.equal(completedPub.status, "completed")
      assert.ok(seenAuthHeaders.every((h) => h.auth === null))
    })
  })
})
