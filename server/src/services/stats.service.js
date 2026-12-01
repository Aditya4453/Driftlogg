import {
  PackageCache,
  Project,
  Scan,
  User,
  Workspace,
} from "../models/index.js"

import { assertSuperAdmin } from "./access.service.js"

/** Super Admin: global statistics (matches the frontend SystemStats type). */

export async function getSystemStats(actor) {
  assertSuperAdmin(actor)

  const now = new Date()

  const [
    totalUsers,
    totalWorkspaces,
    totalProjects,
    totalScans,
    highRisk,
    verdictRows,
    cacheTotals,
    activeCacheEntries,
    totalCacheEntries,
  ] = await Promise.all([
    User.countDocuments(),

    Workspace.countDocuments({ isPersonal: false }),

    Project.countDocuments({ isArchived: false }),

    Scan.countDocuments(),

    // High-risk packages in each project's latest scan.
    Project.aggregate([
      { $match: { isArchived: false } },
      { $group: { _id: null, total: { $sum: "$summary.high" } } },
    ]),

    // Verdict breakdown across completed dependency scans
    Scan.aggregate([
      {
        $match: {
          status: "completed",
          verdict: { $in: ["ready", "review", "blocked"] },
        },
      },
      { $group: { _id: "$verdict", count: { $sum: 1 } } },
    ]),

    // Aggregated PackageCache hit/miss counters recorded across scans
    Scan.aggregate([
      {
        $group: {
          _id: null,
          hits: { $sum: { $ifNull: ["$cacheStats.hits", 0] } },
          misses: { $sum: { $ifNull: ["$cacheStats.misses", 0] } },
        },
      },
    ]),

    PackageCache.countDocuments({ expiresAt: { $gt: now } }),

    PackageCache.countDocuments(),
  ])

  const verdictCounts = { ready: 0, review: 0, blocked: 0 }
  for (const row of verdictRows) {
    if (row?._id && Object.hasOwn(verdictCounts, row._id)) {
      verdictCounts[row._id] = row.count
    }
  }

  const hits = cacheTotals[0]?.hits ?? 0
  const misses = cacheTotals[0]?.misses ?? 0
  const totalLookups = hits + misses
  const hitRate = totalLookups > 0 ? Math.round((hits / totalLookups) * 100) : 0

  return {
    totalUsers,
    totalTeams: totalWorkspaces,
    totalProjects,
    totalScans,
    highRiskCount: highRisk[0]?.total ?? 0,
    verdictCounts,
    cacheStats: {
      hits,
      misses,
      hitRate,
      activeEntries: activeCacheEntries,
      totalEntries: totalCacheEntries,
    },
  }
}

/** Super Admin: purge all PackageCache entries so subsequent scans re-fetch fresh upstream data. */

export async function clearPackageCache(actor) {
  assertSuperAdmin(actor)

  const result = await PackageCache.deleteMany({})
  return {
    message: "Package cache cleared",
    deletedCount: result.deletedCount ?? 0,
  }
}

/** Super Admin: every project across all workspaces. */

export async function listAllProjects(actor) {
  assertSuperAdmin(actor)

  return Project.find()
    .sort({ updatedAt: -1 })
    .populate("workspace", "name slug")
    .populate("user", "name email")
}

/** Super Admin: every team workspace. */

export async function listAllWorkspaces(actor) {
  assertSuperAdmin(actor)

  return Workspace.find({ isPersonal: false })
    .sort({ createdAt: -1 })
    .populate("owner", "name email")
}
