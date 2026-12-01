import type {
  DeploymentScan,
  PackageDependency,
  Project,
} from "../types"

export interface AuditMarkdownOptions {
  project?: Project | null
  packages: PackageDependency[]
  deployScan?: DeploymentScan | null
  healthScore?: number
}

export interface GitPatchOptions {
  project?: Project | null
  deployScan?: DeploymentScan | null
}

export interface PatchDownloadResult {
  downloaded: boolean
  patchCount: number
  filename?: string
  message: string
}

function sanitizeFileSlug(name?: string): string {
  const slug = (name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return slug || "driftlogg-project"
}

function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function isValidUnifiedDiff(patch: unknown): patch is string {
  if (typeof patch !== "string") return false
  const normalized = patch.replace(/\r\n/g, "\n").trim()
  if (!normalized) return false
  const hasFromHeader = /^---\s+.+/m.test(normalized)
  const hasToHeader = /^\+\+\+\s+.+/m.test(normalized)
  const hasHunkHeader = /^@@\s+-\d+(?:,\d+)?\s+\+\d+(?:,\d+)?\s+@@/m.test(
    normalized,
  )
  return hasFromHeader && hasToHeader && hasHunkHeader
}

function extractAdvisoryIds(pkg: PackageDependency): string[] {
  const ids = new Set<string>()
  const cvePattern = /\b(?:CVE-\d{4}-\d{4,}|GHSA-[a-z0-9-]+|MAL-\d{4}-\d+)\b/gi

  for (const reason of pkg.reasons || []) {
    const matches = reason.match(cvePattern)
    if (matches) matches.forEach((m) => ids.add(m.toUpperCase()))
  }

  for (const item of pkg.evidence || []) {
    const text = JSON.stringify(item)
    const matches = text.match(cvePattern)
    if (matches) matches.forEach((m) => ids.add(m.toUpperCase()))
  }

  return Array.from(ids)
}

/**
 * Generates and downloads a Markdown audit report (`<project>-audit-report.md`)
 * built strictly from actual available project, dependency, and deployment scan data.
 */
export function downloadAuditMarkdown({
  project,
  packages,
  deployScan,
  healthScore,
}: AuditMarkdownOptions): string {
  const projectName = project?.name || "DriftLogg Project"
  const slug = sanitizeFileSlug(projectName)
  const filename = `${slug}-audit-report.md`

  const totalDeps = packages.length
  const highPkgs = packages.filter((p) => p.risk.toLowerCase() === "high")
  const mediumPkgs = packages.filter((p) => p.risk.toLowerCase() === "medium")
  const lowPkgs = packages.filter((p) => p.risk.toLowerCase() === "low")

  const computedScore =
    typeof healthScore === "number"
      ? healthScore
      : totalDeps > 0
        ? Math.max(
            10,
            Math.min(
              100,
              Math.round(100 - (highPkgs.length * 14 + mediumPkgs.length * 4)),
            ),
          )
        : null

  const dependencyVerdict =
    totalDeps === 0
      ? "Not scanned yet"
      : highPkgs.length > 0
        ? "blocked"
        : mediumPkgs.length > 0
          ? "review"
          : "ready"

  const lines: string[] = []
  lines.push(`# DriftLogg Audit Report: ${projectName}`)
  lines.push("")
  lines.push(`- **Generated at:** ${new Date().toISOString()}`)
  lines.push(
    `- **Source:** ${
      project?.sourceType === "github_repo" || project?.source === "GitHub"
        ? "GitHub Repository"
        : "package.json Manifest"
    }`,
  )
  if (project?.repositoryUrl) {
    lines.push(`- **Repository URL:** ${project.repositoryUrl}`)
  } else if (project?.detail) {
    lines.push(`- **Detail:** ${project.detail}`)
  }
  if (project?.status) {
    lines.push(`- **Project Status:** ${project.status}`)
  }
  if (project?.updatedAt) {
    lines.push(
      `- **Last Updated:** ${new Date(project.updatedAt).toISOString()}`,
    )
  }

  lines.push("")
  lines.push("## 1. Dependency Risk Summary")
  lines.push("")
  lines.push(
    `- **Overall Risk / Health Score:** ${
      computedScore !== null ? `${computedScore} / 100` : "Not available"
    }`,
  )
  lines.push(`- **Dependency Verdict:** ${dependencyVerdict}`)
  lines.push(`- **Total Dependencies Analyzed:** ${totalDeps}`)
  lines.push(`- **High Risk:** ${highPkgs.length}`)
  lines.push(`- **Medium Risk:** ${mediumPkgs.length}`)
  lines.push(`- **Low Risk:** ${lowPkgs.length}`)

  lines.push("")
  lines.push("## 2. Affected Dependencies & Vulnerability Details")
  lines.push("")

  if (totalDeps === 0) {
    lines.push("No dependency scan results are available for this project yet.")
  } else {
    const sorted = [...packages].sort((a, b) => b.score - a.score)
    lines.push(
      "| Package | Version | Severity | Risk Score | Scope | Advisories / CVEs | Reasons | Remediation |",
    )
    lines.push("|---|---|---|---|---|---|---|---|")

    for (const pkg of sorted) {
      const scope = pkg.isDirect === false ? "Transitive" : "Direct"
      const advisories = extractAdvisoryIds(pkg)
      const advStr = advisories.length ? advisories.join(", ") : "—"
      const reasons = pkg.reasons?.length
        ? pkg.reasons.join("; ").replace(/\|/g, "\\|")
        : "—"
      const remediationParts: string[] = []
      if (pkg.suggestion) remediationParts.push(pkg.suggestion)
      if (pkg.replacement?.name) {
        remediationParts.push(
          `Consider replacing with ${pkg.replacement.name}${
            pkg.replacement.reason ? ` (${pkg.replacement.reason})` : ""
          }`,
        )
      }
      const remediation = remediationParts.length
        ? remediationParts.join(" ").replace(/\|/g, "\\|")
        : "—"

      lines.push(
        `| \`${pkg.name}\` | \`${pkg.version}\` | ${pkg.risk} | ${pkg.score}/100 | ${scope} | ${advStr} | ${reasons} | ${remediation} |`,
      )
    }

    const flagged = sorted.filter((p) => p.risk.toLowerCase() !== "low")
    if (flagged.length > 0) {
      lines.push("")
      lines.push("### Flagged Package Evidence")
      lines.push("")
      for (const pkg of flagged) {
        lines.push(`#### ${pkg.name}@${pkg.version} (${pkg.risk} · ${pkg.score}/100)`)
        if (pkg.reasons?.length) {
          for (const r of pkg.reasons) {
            lines.push(`- ${r}`)
          }
        }
        if (pkg.evidence?.length) {
          for (const ev of pkg.evidence) {
            const rule = typeof ev.rule === "string" ? ev.rule : "signal"
            const detail =
              typeof ev.detail === "string" ? ev.detail : JSON.stringify(ev)
            lines.push(`- Evidence [${rule}]: ${detail}`)
          }
        }
        if (pkg.suggestion) {
          lines.push(`- **Remediation:** ${pkg.suggestion}`)
        }
        if (pkg.replacement?.name) {
          lines.push(
            `- **Suggested Replacement:** \`${pkg.replacement.name}\`${
              pkg.replacement.reason ? ` — ${pkg.replacement.reason}` : ""
            }`,
          )
        }
        lines.push("")
      }
    }
  }

  lines.push("")
  lines.push("## 3. Deployment Readiness & Blockers")
  lines.push("")

  if (!deployScan) {
    lines.push("No deployment readiness scan has been executed for this project yet.")
  } else {
    lines.push(`- **Scan Status:** ${deployScan.status}`)
    lines.push(`- **Target Platform:** ${deployScan.target || "auto"}`)
    if (deployScan.appShape) {
      lines.push(`- **Application Topology:** ${deployScan.appShape}`)
    }
    if (deployScan.packageManager) {
      lines.push(`- **Package Manager:** ${deployScan.packageManager}`)
    }
    if (deployScan.commitSha) {
      lines.push(`- **Pinned Commit SHA:** \`${deployScan.commitSha}\``)
    }
    lines.push(
      `- **Deployment Score:** ${
        deployScan.score !== null && deployScan.score !== undefined
          ? `${deployScan.score} / 100`
          : "Not available"
      }`,
    )
    lines.push(
      `- **Deployment Verdict:** ${deployScan.verdict || "Not available"}`,
    )
    if (typeof deployScan.coverage === "number") {
      lines.push(`- **Static Coverage:** ${deployScan.coverage}%`)
    }
    if (deployScan.completedAt) {
      lines.push(
        `- **Completed At:** ${new Date(deployScan.completedAt).toISOString()}`,
      )
    }

    const findings = deployScan.findings || []
    const blockers = findings.filter((f) => f.severity === "blocker")
    const otherFindings = findings.filter((f) => f.severity !== "blocker")

    lines.push("")
    lines.push(`### Deployment Blockers (${blockers.length})`)
    lines.push("")
    if (blockers.length === 0) {
      lines.push("No deployment blockers reported.")
    } else {
      for (const b of blockers) {
        lines.push(
          `- **[${b.confidence.toUpperCase()}] \`${b.ruleId}\`** (${b.file}:${b.line}, platform: ${b.platform}): ${b.message}`,
        )
        if (b.fix?.description) {
          lines.push(`  - *Fix:* ${b.fix.description}`)
        }
      }
    }

    if (otherFindings.length > 0) {
      lines.push("")
      lines.push(`### Other Findings (${otherFindings.length})`)
      lines.push("")
      for (const f of otherFindings) {
        lines.push(
          `- **[${f.severity.toUpperCase()} / ${f.confidence}] \`${f.ruleId}\`** (${f.file}:${f.line}): ${f.message}`,
        )
        if (f.fix?.description) {
          lines.push(`  - *Fix:* ${f.fix.description}`)
        }
      }
    }

    if (deployScan.fixPlan?.summary) {
      lines.push("")
      lines.push(`- **Fix Plan Summary:** ${deployScan.fixPlan.summary}`)
    }
  }

  lines.push("")
  triggerFileDownload(
    filename,
    lines.join("\n"),
    "text/markdown;charset=utf-8",
  )
  return filename
}

/**
 * Extracts actual valid unified diffs from `deployScan.fixPlan` and downloads
 * `<project>-fixes.patch` suitable for `git apply`.
 * Never fabricates patch contents; returns a clear message if none exist.
 */
export function downloadGitPatch({
  project,
  deployScan,
}: GitPatchOptions): PatchDownloadResult {
  const fixFiles = deployScan?.fixPlan?.files
  if (!Array.isArray(fixFiles) || fixFiles.length === 0) {
    return {
      downloaded: false,
      patchCount: 0,
      message:
        "No automated fix patches are available. Run a Deployment Check that produces fix diffs first.",
    }
  }

  const validDiffs: string[] = []
  const seen = new Set<string>()

  for (const fileGroup of fixFiles) {
    if (!fileGroup || !Array.isArray(fileGroup.patches)) continue
    for (const item of fileGroup.patches) {
      if (!isValidUnifiedDiff(item?.patch)) continue
      const normalized = `${item.patch.replace(/\r\n/g, "\n").trimEnd()}\n`
      if (!seen.has(normalized)) {
        seen.add(normalized)
        validDiffs.push(normalized)
      }
    }
  }

  if (validDiffs.length === 0) {
    return {
      downloaded: false,
      patchCount: 0,
      message:
        "No valid unified git diffs were found in the current deployment fix plan.",
    }
  }

  const slug = sanitizeFileSlug(project?.name)
  const filename = `${slug}-fixes.patch`
  const patchContent = validDiffs.join("\n")

  triggerFileDownload(filename, patchContent, "text/x-diff;charset=utf-8")

  return {
    downloaded: true,
    patchCount: validDiffs.length,
    filename,
    message: `Downloaded ${validDiffs.length} ${validDiffs.length === 1 ? "patch" : "patches"} to ${filename}.`,
  }
}
