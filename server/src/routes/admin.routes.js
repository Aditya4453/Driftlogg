import { Router } from "express"
import { requireAdmin, requireAuth } from "../middleware/auth.js"
import { validateObjectIds } from "../middleware/database.js"
import { USER_ROLES } from "../models/User.js"
import {
  clearPackageCache,
  getSystemStats,
  listAllProjects,
} from "../services/stats.service.js"
import { listUsers, setUserRole } from "../services/user.service.js"
import { AppError } from "../utils/errors.js"

const router = Router()

// All admin routes require authentication and admin privileges
router.use(requireAuth, requireAdmin)

// GET /api/admin/stats -> platform-wide metrics
router.get("/stats", async (req, res, next) => {
  try {
    const stats = await getSystemStats(req.user)
    res.status(200).json(stats)
  } catch (err) {
    next(err)
  }
})

// GET /api/admin/users -> all registered users (excluding password hashes)
router.get("/users", async (req, res, next) => {
  try {
    const limit = Number(req.query.limit) || 100
    const skip = Number(req.query.skip) || 0
    const users = await listUsers(req.user, { limit, skip })
    res.status(200).json(users)
  } catch (err) {
    next(err)
  }
})

// PATCH /api/admin/users/:userId/role -> update a user's global platform role ("user" or "admin")
router.patch(
  "/users/:userId/role",
  validateObjectIds("userId"),
  async (req, res, next) => {
    try {
      const { role } = req.body || {}

      if (!USER_ROLES.includes(role)) {
        return next(
          new AppError(
            `Invalid role. Allowed roles: ${USER_ROLES.join(", ")}`,
            400,
          ),
        )
      }

      if (String(req.user._id) === String(req.params.userId) && role !== "admin") {
        return next(
          new AppError("Administrators cannot demote their own account", 400),
        )
      }

      const updatedUser = await setUserRole(req.user, req.params.userId, role)
      res.status(200).json(updatedUser)
    } catch (err) {
      next(err)
    }
  },
)

// GET /api/admin/projects -> all projects across the platform
router.get("/projects", async (req, res, next) => {
  try {
    const projects = await listAllProjects(req.user)
    res.status(200).json(projects)
  } catch (err) {
    next(err)
  }
})

// DELETE /api/admin/cache -> purge PackageCache entries
router.delete("/cache", async (req, res, next) => {
  try {
    const result = await clearPackageCache(req.user)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
})

export default router
