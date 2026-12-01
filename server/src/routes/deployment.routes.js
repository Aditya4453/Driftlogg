import { Router } from "express"
import { requireAuth } from "../middleware/auth.js"
import { validateObjectIds } from "../middleware/database.js"
import { scanLimiter } from "../middleware/security.js"
import {
  triggerDeploymentScan,
  getDeploymentScan,
  getDeploymentReport,
} from "../controllers/deployment.controller.js"

const router = Router()

// All deployment scan routes require authentication
router.use(requireAuth)

/**
 * POST /api/projects/:projectId/deployment-scan
 * Triggers a deployment error pipeline scan in the background.
 */
router.post(
  "/projects/:projectId/deployment-scan",
  validateObjectIds("projectId"),
  scanLimiter,
  triggerDeploymentScan,
)

/**
 * GET /api/deployment-scans/:scanId
 * Polls status, findings, and logs for an active or completed deployment scan.
 */
router.get(
  "/deployment-scans/:scanId",
  validateObjectIds("scanId"),
  getDeploymentScan,
)

/**
 * GET /api/projects/:projectId/deployment-report
 * Fetches the latest completed deployment report for a project.
 */
router.get(
  "/projects/:projectId/deployment-report",
  validateObjectIds("projectId"),
  getDeploymentReport,
)

export default router
