import { getProjectForUser } from "../services/project.service.js"
import { DeploymentScan } from "../models/DeploymentScan.js"
import { executeDeploymentScanInBackground } from "../services/deployment.runner.js"
import { notFound } from "../utils/errors.js"

/**
 * Triggers a deployment error pipeline scan in the background.
 * Returns HTTP 400 with code 'SOURCE_CODE_REQUIRED' when project lacks a GitHub repository URL
 * (and no inline test fixture files/tree are provided).
 */
export async function triggerDeploymentScan(req, res, next) {
  try {
    const project = await getProjectForUser(req.user, req.params.projectId)
    const repoUrl = (project.repositoryUrl || project.repoUrl || "").trim()

    if (!repoUrl && !req.body?.files && !req.body?.tree) {
      return res.status(400).json({
        code: "SOURCE_CODE_REQUIRED",
        message:
          "Connect a GitHub repository URL to run Deployment Readiness analysis.",
      })
    }

    const target = req.body?.target || "auto"

    const scan = await DeploymentScan.create({
      projectId: project._id,
      triggeredBy: req.user._id,
      status: "queued",
      target,
    })

    // Run 5-stage deployment pipeline in background (preserve userId for personal GitHub PAT lookup)
    executeDeploymentScanInBackground(scan._id, project, {
      ...(req.body || {}),
      userId: req.user._id,
    })

    res.status(201).json(scan)
  } catch (err) {
    next(err)
  }
}

/**
 * Polls status, findings, and logs for an active or completed deployment scan.
 */
export async function getDeploymentScan(req, res, next) {
  try {
    const scan = await DeploymentScan.findById(req.params.scanId)
    if (!scan) {
      throw notFound("Deployment scan")
    }

    // Verify the requesting user has access to the associated project
    await getProjectForUser(req.user, scan.projectId)

    res.status(200).json(scan)
  } catch (err) {
    next(err)
  }
}

/**
 * Fetches the latest completed deployment report for a project.
 */
export async function getDeploymentReport(req, res, next) {
  try {
    const project = await getProjectForUser(req.user, req.params.projectId)

    const latest = await DeploymentScan.findOne({
      projectId: project._id,
      status: "completed",
    }).sort({ createdAt: -1 })

    res.status(200).json(latest || null)
  } catch (err) {
    next(err)
  }
}

