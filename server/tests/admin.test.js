import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import request from "supertest"
import { createApp } from "../src/app.js"
import { PackageCache, Project, Scan, User } from "../src/models/index.js"
import { ensureDemoUsers } from "../src/scripts/seedDemoUsers.js"
import { registerUser } from "../src/services/user.service.js"
import {
  clearCollections,
  connectTestDb,
  disconnectTestDb,
} from "./helpers/testDb.js"

const tokenCookie = (res) =>
  (res.headers["set-cookie"] || [])
    .find((c) => c.startsWith("token="))
    ?.split(";")[0]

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
  throw new Error(`Timed out waiting for scan ${scanId} to complete`)
}

describe("Admin Governance API, RBAC, Demo Seeding & Cache Bypass", () => {
  const app = createApp()
  const originalFetch = globalThis.fetch

  before(connectTestDb)
  afterEach(clearCollections)
  after(disconnectTestDb)

  beforeEach(() => {
    globalThis.fetch = originalFetch
  })

  it("returns 401 when unauthenticated and 403 Forbidden for standard 'user' role", async () => {
    // 1. Unauthenticated requests -> 401
    await request(app).get("/api/admin/stats").expect(401)
    await request(app).get("/api/admin/users").expect(401)
    await request(app).get("/api/admin/projects").expect(401)
    await request(app)
      .patch("/api/admin/users/507f1f77bcf86cd799439011/role")
      .send({ role: "admin" })
      .expect(401)
    await request(app).delete("/api/admin/cache").expect(401)

    // 2. Register standard user -> role defaults to "user"
    const reg = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Standard User",
        email: "standard@example.com",
        password: "User@1234",
      })
      .expect(201)

    assert.equal(reg.body.role, "user")
    const userCookie = tokenCookie(reg)

    // 3. All admin routes reject "user" with 403 Forbidden
    const stats403 = await request(app)
      .get("/api/admin/stats")
      .set("Cookie", userCookie)
      .expect(403)
    assert.match(stats403.body.message, /Forbidden/i)

    await request(app)
      .get("/api/admin/users")
      .set("Cookie", userCookie)
      .expect(403)

    await request(app)
      .get("/api/admin/projects")
      .set("Cookie", userCookie)
      .expect(403)

    await request(app)
      .patch(`/api/admin/users/${reg.body._id}/role`)
      .set("Cookie", userCookie)
      .send({ role: "admin" })
      .expect(403)

    await request(app)
      .delete("/api/admin/cache")
      .set("Cookie", userCookie)
      .expect(403)
  })

  it("allows 'admin' role (200 OK) for stats aggregation, role governance, and cache purge", async () => {
    const devUser = await registerUser({
      name: "Developer One",
      email: "dev1@example.com",
      password: "Password123",
    })
    const adminUser = await registerUser({
      name: "Admin One",
      email: "admin1@example.com",
      password: "Password123",
    })
    await User.updateOne({ _id: adminUser._id }, { $set: { role: "admin" } })

    const adminLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin1@example.com", password: "Password123" })
      .expect(200)
    const adminCookie = tokenCookie(adminLogin)

    // Seed sample completed scans & cache entry to verify aggregations
    const proj = await Project.create({
      name: "Agg Test Repo",
      user: devUser._id,
      sourceType: "package_json",
      summary: { totalDependencies: 2, high: 1, medium: 1, low: 0 },
    })
    await Scan.create([
      {
        project: proj._id,
        triggeredBy: devUser._id,
        scanNumber: 1,
        status: "completed",
        verdict: "ready",
        cacheStats: { hits: 4, misses: 1 },
      },
      {
        project: proj._id,
        triggeredBy: devUser._id,
        scanNumber: 2,
        status: "completed",
        verdict: "blocked",
        cacheStats: { hits: 2, misses: 3 },
      },
    ])
    await PackageCache.create({
      cacheKey: "npm:express@5.0.0",
      data: { name: "express", latestVersion: "5.0.0" },
      expiresAt: new Date(Date.now() + 60_000),
    })

    // 1. GET /api/admin/stats -> 200 with verdictCounts & cacheStats aggregations
    const statsRes = await request(app)
      .get("/api/admin/stats")
      .set("Cookie", adminCookie)
      .expect(200)

    assert.equal(statsRes.body.totalUsers, 2)
    assert.equal(statsRes.body.totalProjects, 1)
    assert.equal(statsRes.body.totalScans, 2)
    assert.equal(statsRes.body.highRiskCount, 1)
    assert.deepEqual(statsRes.body.verdictCounts, {
      ready: 1,
      review: 0,
      blocked: 1,
    })
    assert.equal(statsRes.body.cacheStats.hits, 6)
    assert.equal(statsRes.body.cacheStats.misses, 4)
    assert.equal(statsRes.body.cacheStats.hitRate, 60)
    assert.equal(statsRes.body.cacheStats.activeEntries, 1)

    // 2. GET /api/admin/users -> 200 without leaking password hashes
    const usersRes = await request(app)
      .get("/api/admin/users")
      .set("Cookie", adminCookie)
      .expect(200)
    assert.equal(usersRes.body.length, 2)
    for (const u of usersRes.body) {
      assert.equal(u.password, undefined)
    }

    // 3. PATCH /api/admin/users/:userId/role -> promote devUser to admin, then back to user
    const promoteRes = await request(app)
      .patch(`/api/admin/users/${devUser._id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "admin" })
      .expect(200)
    assert.equal(promoteRes.body.role, "admin")

    const demoteRes = await request(app)
      .patch(`/api/admin/users/${devUser._id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "user" })
      .expect(200)
    assert.equal(demoteRes.body.role, "user")

    // Reject invalid role and self-demotion
    await request(app)
      .patch(`/api/admin/users/${devUser._id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "super_root" })
      .expect(400)

    await request(app)
      .patch(`/api/admin/users/${adminUser._id}/role`)
      .set("Cookie", adminCookie)
      .send({ role: "user" })
      .expect(400)

    // 4. DELETE /api/admin/cache -> clears PackageCache
    const clearRes = await request(app)
      .delete("/api/admin/cache")
      .set("Cookie", adminCookie)
      .expect(200)
    assert.equal(clearRes.body.deletedCount, 1)
    assert.equal(await PackageCache.countDocuments(), 0)
  })

  it("seeds demo evaluation accounts idempotently and enforces 403/200 on login", async () => {
    const firstRun = await ensureDemoUsers()
    assert.equal(firstRun.length, 2)
    assert.equal(firstRun[0].status, "created")
    assert.equal(firstRun[1].status, "created")

    // Second run must be idempotent
    const secondRun = await ensureDemoUsers()
    assert.equal(secondRun[0].status, "verified")
    assert.equal(secondRun[1].status, "verified")
    assert.equal(await User.countDocuments(), 2)

    // Demo user login -> 403 on /api/admin/stats
    const demoUserLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "user@driftlogg.dev", password: "User@1234" })
      .expect(200)
    assert.equal(demoUserLogin.body.role, "user")
    await request(app)
      .get("/api/admin/stats")
      .set("Cookie", tokenCookie(demoUserLogin))
      .expect(403)

    // Demo admin login -> 200 on /api/admin/stats
    const demoAdminLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@driftlogg.dev", password: "Admin@1234" })
      .expect(200)
    assert.equal(demoAdminLogin.body.role, "admin")
    await request(app)
      .get("/api/admin/stats")
      .set("Cookie", tokenCookie(demoAdminLogin))
      .expect(200)
  })

  it("supports bypassCache: true on dependency scans and records cacheStats hits/misses", async () => {
    let npmFetchCount = 0
    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.includes("api.osv.dev/v1/querybatch")) {
        return { ok: true, status: 200, json: async () => ({ results: [{}] }) }
      }
      if (u.includes("cisa.gov") || u.includes("first.org")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ vulnerabilities: [], data: [] }),
        }
      }
      if (u.includes("registry.npmjs.org/")) {
        npmFetchCount += 1
        return {
          ok: true,
          status: 200,
          json: async () => ({
            "dist-tags": { latest: "4.17.21" },
            versions: { "4.17.21": {} },
            time: { "4.17.21": "2023-01-01T00:00:00.000Z" },
          }),
        }
      }
      return { ok: false, status: 404 }
    }

    const reg = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Cache Tester",
        email: "cache@example.com",
        password: "Password123",
      })
      .expect(201)
    const cookie = tokenCookie(reg)

    const proj = await request(app)
      .post("/api/projects")
      .set("Cookie", cookie)
      .send({
        name: "Cache Check App",
        sourceType: "package_json",
        packageJson: {
          name: "cache-check-app",
          dependencies: { lodash: "4.17.21" },
        },
      })
      .expect(201)

    // Pre-populate PackageCache
    await PackageCache.create({
      cacheKey: "npm:lodash@4.17.21",
      data: { name: "lodash", latestVersion: "4.17.21", libyears: 0 },
      expiresAt: new Date(Date.now() + 60_000),
    })

    // 1. Normal scan -> cache hit (npmFetchCount stays 0)
    const cachedScanRes = await request(app)
      .post(`/api/projects/${proj.body._id}/scans`)
      .set("Cookie", cookie)
      .send({ sourceType: "package_json" })
      .expect(201)
    const cachedScan = await waitForScanFinished(
      app,
      cookie,
      cachedScanRes.body._id,
    )
    assert.equal(cachedScan.status, "completed")
    assert.equal(cachedScan.cacheStats.hits, 1)
    assert.equal(cachedScan.cacheStats.misses, 0)
    assert.equal(npmFetchCount, 0)

    // 2. Force Fresh Scan (bypassCache: true) -> cache miss & re-fetch
    const freshScanRes = await request(app)
      .post(`/api/projects/${proj.body._id}/scans`)
      .set("Cookie", cookie)
      .send({ sourceType: "package_json", bypassCache: true })
      .expect(201)
    const freshScan = await waitForScanFinished(
      app,
      cookie,
      freshScanRes.body._id,
    )
    assert.equal(freshScan.status, "completed")
    assert.equal(freshScan.bypassCache, true)
    assert.equal(freshScan.cacheStats.hits, 0)
    assert.equal(freshScan.cacheStats.misses, 1)
    assert.equal(npmFetchCount, 1)
  })
})

