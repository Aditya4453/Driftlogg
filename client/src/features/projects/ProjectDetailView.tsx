import { useEffect, useRef, useState } from "react"
import { Icon, RiskBadge, DonutChart } from "../../components/common"
import {
  DeleteProjectModal,
  EditProjectModal,
  type ProjectEditPayload,
} from "../../components/overlays"
import type {
  PackageDependency,
  Project,
  DeploymentScan,
  DeploymentFinding,
  Scan,
} from "../../types"
import deploymentService from "../../services/deployment.service"
import projectService from "../../services/project.service"
import scanService from "../../services/scan.service"
import {
  downloadAuditMarkdown,
  downloadGitPatch,
} from "../../utils/exportReport"

interface ProjectDetailViewProps {
  project?: Project | null
  packages: PackageDependency[]
  riskFilter: string
  scanRunning?: boolean
  onRiskFilterChange: (filter: string) => void
  onInspectPackage: (pkg: PackageDependency) => void
  onGoBack: () => void
  onRunScan: () => void
  onForceFreshScan?: (project: Project) => void
  onUpdateProject?: (
    projectId: string,
    payload: ProjectEditPayload,
  ) => Promise<Project | void>
  onDeleteProject?: (projectId: string) => Promise<void>
}

export function ProjectDetailView({
  project,
  packages,
  riskFilter,
  scanRunning = false,
  onRiskFilterChange,
  onInspectPackage,
  onGoBack,
  onRunScan,
  onForceFreshScan,
  onUpdateProject,
  onDeleteProject,
}: ProjectDetailViewProps) {
  // Local project reference synchronized with parent prop and inline link/edit updates
  const [currentProject, setCurrentProject] = useState<Project | null>(
    project || null,
  )

  useEffect(() => {
    setCurrentProject(project || null)
  }, [project])

  // Navigation Tabs: 'dependency' vs 'deployment'
  const [activeTab, setActiveTab] = useState<"dependency" | "deployment">(
    "dependency",
  )

  // Latest Dependency Scan telemetry (for PackageCache hits/misses)
  const [latestDepScan, setLatestDepScan] = useState<Scan | null>(null)

  // Dependency Filter States
  const [packageSearch, setPackageSearch] = useState("")
  const [scopeFilter, setScopeFilter] =
    useState<"All" | "Direct" | "Transitive">("All")

  // Deployment Readiness States
  const [deployScan, setDeployScan] = useState<DeploymentScan | null>(null)
  const [deployRunning, setDeployRunning] = useState(false)
  const [deployTarget, setDeployTarget] = useState<string>("auto")
  const [severityFilter, setSeverityFilter] = useState<string>("all")
  const [expandedPatches, setExpandedPatches] =
    useState<Record<string, boolean>>({})
  const [copiedPatchId, setCopiedPatchId] = useState<string | null>(null)
  const [traceOpen, setTraceOpen] = useState(true)
  const [exportFeedback, setExportFeedback] = useState<{
    type: "info" | "error"
    message: string
  } | null>(null)

  // Link Repo & Inspected Files States
  const [repoInputUrl, setRepoInputUrl] = useState("")
  const [linkingRepo, setLinkingRepo] = useState(false)
  const [linkRepoError, setLinkRepoError] = useState<string | null>(null)
  const [coveragePanelOpen, setCoveragePanelOpen] = useState(true)
  const [sourceFilesExpanded, setSourceFilesExpanded] = useState(false)

  // Edit & Delete Modal States
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [deletingProject, setDeletingProject] = useState<Project | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const deployPollingTimerRef = useRef<number | null>(null)

  const activeRepoUrl =
    (currentProject?.repositoryUrl && currentProject.repositoryUrl.trim()) ||
    (currentProject?.repoUrl && currentProject.repoUrl.trim()) ||
    ""
  const hasLinkedRepo = Boolean(activeRepoUrl)

  // Load latest dependency scan telemetry whenever project or report packages change
  useEffect(() => {
    let mounted = true
    if (currentProject?._id) {
      scanService
        .getProjectScans(currentProject._id)
        .then((scans) => {
          if (!mounted) return
          const completed =
            scans.find((s) => s.status === "completed") || scans[0] || null
          setLatestDepScan(completed)
        })
        .catch(() => {
          if (mounted) setLatestDepScan(null)
        })
    } else {
      setLatestDepScan(null)
    }
    return () => {
      mounted = false
    }
  }, [currentProject?._id, currentProject?.updatedAt, packages.length])

  // Load latest deployment report whenever project changes and has a linked repo
  useEffect(() => {
    let mounted = true
    if (currentProject?._id && hasLinkedRepo) {
      deploymentService
        .getLatestDeploymentReport(currentProject._id)
        .then((latest) => {
          if (mounted && latest) {
            setDeployScan(latest)
          }
        })
        .catch(() => {
          // Ignore
        })
    } else {
      setDeployScan(null)
    }
    return () => {
      mounted = false
      if (deployPollingTimerRef.current) {
        window.clearInterval(deployPollingTimerRef.current)
      }
    }
  }, [currentProject?._id, hasLinkedRepo])

  const handleStartDeploymentScan = async (targetProjectId?: string) => {
    const pId = targetProjectId || currentProject?._id
    if (!pId || deployRunning) return
    setDeployRunning(true)
    setTraceOpen(true)

    try {
      const scan = await deploymentService.startDeploymentScan(
        pId,
        deployTarget,
      )
      setDeployScan(scan)

      if (deployPollingTimerRef.current) {
        window.clearInterval(deployPollingTimerRef.current)
      }

      deployPollingTimerRef.current = window.setInterval(async () => {
        try {
          const latest = await deploymentService.getDeploymentScan(scan._id)
          setDeployScan(latest)

          if (latest.status === "completed" || latest.status === "failed") {
            if (deployPollingTimerRef.current) {
              window.clearInterval(deployPollingTimerRef.current)
              deployPollingTimerRef.current = null
            }
            setDeployRunning(false)
          }
        } catch {
          if (deployPollingTimerRef.current) {
            window.clearInterval(deployPollingTimerRef.current)
            deployPollingTimerRef.current = null
          }
          setDeployRunning(false)
        }
      }, 800)
    } catch (err: any) {
      setDeployRunning(false)
      if (err?.response?.data?.code === "SOURCE_CODE_REQUIRED") {
        setLinkRepoError(err.response.data.message)
      }
    }
  }

  const handleLinkRepositoryAndScan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!currentProject?._id || !repoInputUrl.trim() || linkingRepo) return

    setLinkingRepo(true)
    setLinkRepoError(null)

    try {
      const updated = onUpdateProject
        ? await onUpdateProject(currentProject._id, {
            name: currentProject.name,
            repositoryUrl: repoInputUrl.trim(),
          })
        : await projectService.updateProject(currentProject._id, {
            repositoryUrl: repoInputUrl.trim(),
            sourceType: "github_repo",
          })
      if (updated) {
        setCurrentProject(updated)
      }
      setLinkingRepo(false)
      await handleStartDeploymentScan((updated || currentProject)._id)
    } catch (err: any) {
      setLinkingRepo(false)
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to link repository. Please verify the GitHub URL."
      setLinkRepoError(msg)
    }
  }

  const handleSaveEdit = async (
    projectId: string,
    payload: ProjectEditPayload,
  ) => {
    setSavingEdit(true)
    setEditError(null)
    try {
      const updated = onUpdateProject
        ? await onUpdateProject(projectId, payload)
        : await projectService.updateProject(projectId, payload)
      if (updated) {
        setCurrentProject(updated)
      }
      setEditingProject(null)
    } catch (err: any) {
      setEditError(err?.message || "Failed to update project.")
    } finally {
      setSavingEdit(false)
    }
  }

  const handleConfirmDelete = async (projectId: string) => {
    if (!onDeleteProject) return
    setConfirmingDelete(true)
    setDeleteError(null)
    try {
      await onDeleteProject(projectId)
      setDeletingProject(null)
    } catch (err: any) {
      setDeleteError(err?.message || "Failed to delete project.")
    } finally {
      setConfirmingDelete(false)
    }
  }

  const togglePatch = (id: string) => {
    setExpandedPatches((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const copyPatchToClipboard = (id: string, patchText: string) => {
    navigator.clipboard.writeText(patchText)
    setCopiedPatchId(id)
    setTimeout(() => {
      setCopiedPatchId(null)
    }, 2000)
  }

  const handleExportAuditMarkdown = () => {
    const filename = downloadAuditMarkdown({
      project,
      packages,
      deployScan,
      healthScore,
    })
    setExportFeedback({
      type: "info",
      message: `Exported audit report to ${filename}.`,
    })
  }

  const handleDownloadGitPatch = () => {
    const result = downloadGitPatch({ project, deployScan })
    setExportFeedback({
      type: result.downloaded ? "info" : "error",
      message: result.message,
    })
  }

  const totalCount = packages.length
  const highCount = packages.filter((pkg) => pkg.risk === "High").length
  const medCount = packages.filter((pkg) => pkg.risk === "Medium").length
  const lowCount = packages.filter((pkg) => pkg.risk === "Low").length
  const directCount = packages.filter((pkg) => pkg.isDirect !== false).length
  const transitiveCount = packages.filter(
    (pkg) => pkg.isDirect === false,
  ).length

  const healthScore =
    totalCount > 0
      ? Math.max(
          10,
          Math.min(100, Math.round(100 - (highCount * 14 + medCount * 4))),
        )
      : 100

  const projectName =
    currentProject?.name ||
    (totalCount > 0 ? "Observed Project" : "New Project")
  const repoUrl =
    currentProject?.repositoryUrl ||
    currentProject?.description ||
    currentProject?.detail ||
    "Local manifest analysis"
  const isGitHub =
    currentProject?.sourceType === "github_repo" ||
    currentProject?.source === "GitHub"

  const normalizedRisk =
    riskFilter === "All risks" || riskFilter === "All"
      ? "all"
      : riskFilter.toLowerCase()

  const filteredPackages = packages.filter((pkg) => {
    if (normalizedRisk !== "all" && pkg.risk.toLowerCase() !== normalizedRisk) {
      return false
    }
    if (scopeFilter === "Direct" && pkg.isDirect === false) {
      return false
    }
    if (scopeFilter === "Transitive" && pkg.isDirect !== false) {
      return false
    }
    if (
      packageSearch &&
      !pkg.name.toLowerCase().includes(packageSearch.toLowerCase())
    ) {
      return false
    }
    return true
  })

  // Filter deployment findings
  const rawFindings = deployScan?.findings || []
  const filteredFindings = rawFindings.filter((f) => {
    if (severityFilter === "all") return true
    return f.severity === severityFilter
  })

  const blockerCount = rawFindings.filter(
    (f) => f.severity === "blocker",
  ).length
  const warningCount = rawFindings.filter(
    (f) => f.severity === "warning",
  ).length
  const infoCount = rawFindings.filter((f) => f.severity === "info").length
  const inspected = deployScan?.inspectedFiles
  const comingSoonEcosystem = deployScan?.unsupportedEcosystem

  return (
    <>
      <div className="breadcrumbs">
        <button onClick={onGoBack}>Projects</button>
        <Icon name="chevron" size={13} />
        <span>{projectName}</span>
      </div>

      <section className="project-heading">
        <div className="project-title">
          <div className="project-icon large">
            <Icon name={isGitHub ? "github" : "box"} />
          </div>
          <div>
            <h1>{projectName}</h1>
            <p>
              {repoUrl} {isGitHub && <span>main</span>}
            </p>
          </div>
        </div>
        <div className="project-actions" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className="secondary-button"
            onClick={handleExportAuditMarkdown}
          >
            <Icon name="file" size={15} />
            Export Audit (.md)
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={handleDownloadGitPatch}
          >
            <Icon name="code" size={15} />
            Download Fixes (.patch)
          </button>
          {currentProject?.repositoryUrl && (
            <a
              href={currentProject.repositoryUrl}
              target="_blank"
              rel="noreferrer"
              className="secondary-button"
            >
              <Icon name="github" />
              View repository
            </a>
          )}
          {currentProject && (
            <>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setEditError(null)
                  setEditingProject(currentProject)
                }}
              >
                <Icon name="settings" size={15} />
                Edit Project
              </button>
              <button
                type="button"
                className="secondary-button"
                style={{
                  borderColor: "rgba(239, 68, 68, 0.35)",
                  color: "#fca5a5",
                }}
                onClick={() => {
                  setDeleteError(null)
                  setDeletingProject(currentProject)
                }}
              >
                <Icon name="close" size={15} />
                Delete Project
              </button>
            </>
          )}
          {activeTab === "dependency" ? (
            <>
              {currentProject && onForceFreshScan && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => onForceFreshScan(currentProject)}
                  disabled={scanRunning}
                  title="Re-run dependency scan while bypassing PackageCache"
                >
                  <Icon name="shield" size={15} />
                  {scanRunning
                    ? "Running fresh scan..."
                    : "Force Fresh Scan (Bypass Cache)"}
                </button>
              )}
              <button
                className="primary-button"
                onClick={onRunScan}
                disabled={scanRunning}
              >
                <Icon name="activity" />
                Run new scan
              </button>
            </>
          ) : hasLinkedRepo ? (
            <button
              className="primary-button"
              onClick={() => handleStartDeploymentScan()}
              disabled={deployRunning}
            >
              <Icon name="shield" />
              {deployRunning ? "Analyzing deploy..." : "Run Deployment Check"}
            </button>
          ) : null}
        </div>
      </section>

      {exportFeedback && (
        <div
          role="status"
          style={{
            marginBottom: "18px",
            padding: "10px 14px",
            borderRadius: "8px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            fontSize: "12px",
            border:
              exportFeedback.type === "info"
                ? "1px solid rgba(212, 255, 0, 0.35)"
                : "1px solid rgba(245, 158, 11, 0.45)",
            background:
              exportFeedback.type === "info"
                ? "rgba(212, 255, 0, 0.06)"
                : "rgba(245, 158, 11, 0.08)",
            color:
              exportFeedback.type === "info" ? "var(--lime)" : "#f59e0b",
          }}
        >
          <span>{exportFeedback.message}</span>
          <button
            type="button"
            onClick={() => setExportFeedback(null)}
            style={{
              background: "none",
              border: "none",
              color: "inherit",
              cursor: "pointer",
              fontSize: "12px",
            }}
            aria-label="Dismiss export message"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tab Switcher: Dependency Risk vs Deployment Readiness */}
      <div className="detail-tabs">
        <button
          className={`detail-tab ${activeTab === "dependency" ? "active" : ""}`}
          onClick={() => setActiveTab("dependency")}
        >
          <Icon name="box" size={15} />
          <span>Dependency Risk</span>
          <span className="tab-pill">{totalCount}</span>
        </button>
        <button
          className={`detail-tab ${activeTab === "deployment" ? "active" : ""}`}
          onClick={() => setActiveTab("deployment")}
        >
          <Icon name="shield" size={15} />
          <span>Deployment Readiness</span>
          {deployScan?.verdict && (
            <span className={`tab-verdict-pill ${deployScan.verdict}`}>
              {deployScan.verdict === "ready"
                ? "Ready"
                : deployScan.verdict === "needs-fixes"
                  ? "Needs Fixes"
                  : "Will Fail"}
            </span>
          )}
        </button>
      </div>

      {activeTab === "dependency" ? (
        <>
          <div className="scan-meta" style={{ flexWrap: "wrap", alignItems: "center" }}>
            <span>
              <i className="online-dot" />
              {project?.updatedAt
                ? `Last scan ${new Date(project.updatedAt).toLocaleTimeString()}`
                : "Active scan session"}
            </span>
            <span>
              {totalCount} {totalCount === 1 ? "dependency" : "dependencies"}{" "}
              analyzed
            </span>
            {latestDepScan && (
              <span
                data-testid="cache-telemetry-badge"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "3px 9px",
                  borderRadius: "999px",
                  border: "1px solid rgba(107, 129, 255, 0.35)",
                  background: "rgba(107, 129, 255, 0.1)",
                  color: "#a5b4fc",
                  fontFamily: "'DM Mono', monospace",
                  fontSize: "10px",
                }}
              >
                Cache Hits: {latestDepScan.cacheStats?.hits ?? 0} | Cache
                Misses: {latestDepScan.cacheStats?.misses ?? 0}
                {latestDepScan.bypassCache ? " · Fresh (Bypassed)" : ""}
              </span>
            )}
          </div>

          <section className="report-overview">
            <article className="risk-distribution">
              <div>
                <p className="eyebrow">Risk distribution</p>
                <h2>Package health overview</h2>
                <p>
                  {totalCount === 0
                    ? "No dependencies have been analyzed for this project."
                    : highCount > 0
                      ? `Most dependencies are healthy, but ${highCount} ${
                          highCount === 1 ? "package needs" : "packages need"
                        } immediate review.`
                      : "All dependencies meet deployment readiness criteria."}
                </p>
                <div className="legend">
                  <span>
                    <i className="legend-high" />
                    High <b>{highCount}</b>
                  </span>
                  <span>
                    <i className="legend-med" />
                    Medium <b>{medCount}</b>
                  </span>
                  <span>
                    <i className="legend-low" />
                    Low <b>{lowCount}</b>
                  </span>
                </div>
              </div>
              <DonutChart
                total={totalCount}
                high={highCount}
                medium={medCount}
                low={lowCount}
              />
            </article>
            <article className="score-card">
              <span>Project health score</span>
              <strong>
                {totalCount > 0 ? healthScore : "—"}
                {totalCount > 0 && <small>/100</small>}
              </strong>
              <div className="score-track">
                <i
                  style={{
                    width: `${totalCount > 0 ? healthScore : 0}%`,
                  }}
                />
              </div>
              <p>
                <Icon name="arrow" size={14} />
                {highCount === 0
                  ? "Clear release baseline"
                  : `${highCount} blocker signals`}
              </p>
            </article>
            <article className="attention-card">
              <div className={`metric-icon ${highCount > 0 ? "red" : "lime"}`}>
                <Icon name="shield" />
              </div>
              <div>
                <span>
                  {highCount > 0 ? "Action required" : "Release status"}
                </span>
                <strong>
                  {highCount > 0
                    ? `${highCount} high-risk ${
                        highCount === 1 ? "package" : "packages"
                      }`
                    : "Clear to deploy"}
                </strong>
                <p>
                  {highCount > 0
                    ? "Resolve before your next deployment."
                    : "No blocking maintainer or security signals detected."}
                </p>
              </div>
            </article>
          </section>

          <section className="dependencies-section">
            <div
              className="table-title"
              style={{ flexWrap: "wrap", gap: "14px" }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "10px" }}
              >
                <h2>Dependencies</h2>
                <span>
                  {totalCount} {totalCount === 1 ? "package" : "packages"}
                </span>
              </div>
              {totalCount > 0 && (
                <div
                  className="project-tools"
                  style={{ flexWrap: "wrap", gap: "10px" }}
                >
                  <div className="filter-pills-bar">
                    <button
                      type="button"
                      className={`filter-pill-button ${
                        normalizedRisk === "all" ? "active" : ""
                      }`}
                      onClick={() => onRiskFilterChange("All risks")}
                    >
                      All ({totalCount})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill-button ${
                        normalizedRisk === "high" ? "active" : ""
                      }`}
                      onClick={() => onRiskFilterChange("High")}
                    >
                      High ({highCount})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill-button ${
                        normalizedRisk === "medium" ? "active" : ""
                      }`}
                      onClick={() => onRiskFilterChange("Medium")}
                    >
                      Med ({medCount})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill-button ${
                        normalizedRisk === "low" ? "active" : ""
                      }`}
                      onClick={() => onRiskFilterChange("Low")}
                    >
                      Low ({lowCount})
                    </button>
                  </div>

                  <div
                    className="filter-pills-bar"
                    style={{
                      borderLeft: "1px solid #202a3a",
                      paddingLeft: "8px",
                      marginLeft: "4px",
                    }}
                  >
                    <button
                      type="button"
                      className={`filter-pill-button ${
                        scopeFilter === "All" ? "active" : ""
                      }`}
                      onClick={() => setScopeFilter("All")}
                    >
                      All scopes
                    </button>
                    <button
                      type="button"
                      className={`filter-pill-button ${
                        scopeFilter === "Direct" ? "active" : ""
                      }`}
                      onClick={() => setScopeFilter("Direct")}
                    >
                      Direct ({directCount})
                    </button>
                    <button
                      type="button"
                      className={`filter-pill-button ${
                        scopeFilter === "Transitive" ? "active" : ""
                      }`}
                      onClick={() => setScopeFilter("Transitive")}
                    >
                      Transitive ({transitiveCount})
                    </button>
                  </div>

                  <label className="search-field">
                    <Icon name="search" size={16} />
                    <input
                      placeholder="Search packages..."
                      value={packageSearch}
                      onChange={(e) => setPackageSearch(e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>
            {totalCount === 0 ? (
              <div
                className="empty-state"
                style={{
                  padding: "48px 24px",
                  textAlign: "center",
                  border: "1px dashed #202a3a",
                  borderRadius: "10px",
                  background: "rgba(10, 15, 24, 0.4)",
                  margin: "16px 0",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: "14px",
                    color: "#6b81ff",
                  }}
                >
                  <Icon name="box" size={32} />
                </div>
                <h3
                  style={{
                    fontSize: "16px",
                    color: "#f2f5f9",
                    fontWeight: "600",
                  }}
                >
                  No dependencies analyzed yet
                </h3>
                <p
                  style={{
                    color: "#768398",
                    fontSize: "13px",
                    maxWidth: "380px",
                    margin: "8px auto 16px",
                    lineHeight: "1.5",
                  }}
                >
                  Run a scan on this project to inspect package vulnerabilities
                  and maintainer drift signals.
                </p>
                <button className="primary-button" onClick={onRunScan}>
                  <Icon name="activity" />
                  Run scan now
                </button>
              </div>
            ) : filteredPackages.length === 0 ? (
              <div
                style={{
                  padding: "36px 20px",
                  textAlign: "center",
                  color: "#768398",
                  fontSize: "13px",
                }}
              >
                No dependencies match your search and filter criteria.
              </div>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Package</th>
                      <th>Version</th>
                      <th>Risk score</th>
                      <th>Risk</th>
                      <th>Warning reasons</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPackages.map((pkg) => (
                      <tr key={`${pkg.name}@${pkg.version}`}>
                        <td>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                            }}
                          >
                            <span className="package-cube">
                              <Icon name="box" size={15} />
                            </span>
                            <div>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                }}
                              >
                                <strong>{pkg.name}</strong>
                                <span
                                  className={`dep-badge ${
                                    pkg.isDirect !== false
                                      ? "direct"
                                      : "transitive"
                                  }`}
                                >
                                  {pkg.isDirect !== false
                                    ? "Direct"
                                    : "Transitive"}
                                </span>
                              </div>
                              {pkg.workspace && (
                                <small
                                  style={{
                                    color: "#768398",
                                    fontSize: "10px",
                                    display: "block",
                                  }}
                                >
                                  {pkg.workspace}
                                </small>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <code>{pkg.version}</code>
                        </td>
                        <td>
                          <div
                            className={`score-pill ${pkg.risk.toLowerCase()}`}
                          >
                            <b>{pkg.score}</b>
                            <span>
                              <i style={{ width: `${pkg.score}%` }} />
                            </span>
                          </div>
                        </td>
                        <td>
                          <RiskBadge risk={pkg.risk} />
                        </td>
                        <td>
                          <div className="reason-list">
                            {pkg.reasons.map((reason) => (
                              <span key={reason}>{reason}</span>
                            ))}
                          </div>
                        </td>
                        <td>
                          <button
                            className="inspect-button"
                            onClick={() => onInspectPackage(pkg)}
                          >
                            Inspect
                            <Icon name="chevron" size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : !hasLinkedRepo ? (
        /* Repository Source Required Empty State (Manual package.json upload) */
        <section className="deployment-readiness-view">
          <div
            className="empty-state"
            style={{
              padding: "48px 32px",
              textAlign: "center",
              border: "1px dashed #202a3a",
              borderRadius: "12px",
              background: "rgba(10, 15, 24, 0.6)",
              margin: "24px auto",
              maxWidth: "680px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                marginBottom: "16px",
                color: "#f59e0b",
              }}
            >
              <Icon name="box" size={38} />
            </div>
            <h3
              style={{
                fontSize: "18px",
                color: "#f2f5f9",
                fontWeight: "600",
                marginBottom: "8px",
              }}
            >
              Repository Source Required
            </h3>
            <p
              style={{
                color: "#768398",
                fontSize: "13px",
                maxWidth: "520px",
                margin: "0 auto 20px",
                lineHeight: "1.6",
              }}
            >
              Manual <code>package.json</code> uploads only contain dependency
              metadata. Connect a GitHub repository URL to run Deployment
              Readiness analysis across cloud platform configs (Render, Vercel,
              Docker) and full source code AST checks.
            </p>

            <form
              onSubmit={handleLinkRepositoryAndScan}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                maxWidth: "540px",
                margin: "0 auto",
              }}
            >
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <input
                  type="url"
                  aria-label="GitHub Repository URL"
                  placeholder="https://github.com/owner/repository"
                  value={repoInputUrl}
                  onChange={(e) => {
                    setRepoInputUrl(e.target.value)
                    setLinkRepoError(null)
                  }}
                  disabled={linkingRepo || deployRunning}
                  style={{
                    flex: "1 1 260px",
                    padding: "9px 13px",
                    background: "#0d131f",
                    border: "1px solid #202a3a",
                    borderRadius: "7px",
                    color: "#f2f5f9",
                    fontSize: "13px",
                  }}
                  required
                />
                <button
                  type="submit"
                  className="primary-button"
                  disabled={linkingRepo || !repoInputUrl.trim() || deployRunning}
                  style={{ whiteSpace: "nowrap" }}
                >
                  <Icon name="shield" />
                  {linkingRepo ? "Linking..." : "Link Repo & Run Check"}
                </button>
              </div>
              {linkRepoError && (
                <span
                  role="alert"
                  style={{
                    color: "#ef4444",
                    fontSize: "12px",
                    textAlign: "left",
                    marginTop: "2px",
                  }}
                >
                  {linkRepoError}
                </span>
              )}
            </form>
          </div>
        </section>
      ) : (
        /* Deployment Readiness View */
        <section className="deployment-readiness-view">
          {/* Action Bar */}
          <div className="deploy-action-bar">
            <div className="deploy-target-select">
              <span style={{ fontSize: "12px", color: "var(--muted)" }}>
                Target Platform:
              </span>
              <select
                value={deployTarget}
                onChange={(e) => setDeployTarget(e.target.value)}
                disabled={deployRunning}
              >
                <option value="auto">Auto (Detect from repository)</option>
                <option value="render">Render (Web Service & Workers)</option>
                <option value="vercel">Vercel (Serverless & Frontend)</option>
                <option value="docker">
                  Docker (Containerized Deployment)
                </option>
              </select>
            </div>
            <button
              className="primary-button"
              onClick={() => handleStartDeploymentScan()}
              disabled={deployRunning}
            >
              <Icon name="shield" />
              {deployRunning ? "Analyzing deploy..." : "Run Deployment Check"}
            </button>
          </div>

          {comingSoonEcosystem && (
            <div
              role="status"
              style={{
                marginBottom: "20px",
                padding: "16px 20px",
                borderRadius: "10px",
                border: "1px solid rgba(99, 102, 241, 0.45)",
                background: "rgba(30, 41, 59, 0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    padding: "2px 8px",
                    borderRadius: "4px",
                    background: "rgba(99, 102, 241, 0.25)",
                    color: "#a5b4fc",
                    marginRight: "8px",
                  }}
                >
                  {comingSoonEcosystem.label}
                </span>
                <strong style={{ color: "#f8fafc", fontSize: "14px" }}>
                  {comingSoonEcosystem.ecosystem} Repository Support
                </strong>
                <p style={{ color: "#94a3b8", fontSize: "12px", marginTop: "6px" }}>
                  {comingSoonEcosystem.message}
                </p>
              </div>
            </div>
          )}

          {/* Overview Metric Cards */}
          <div className="deploy-summary-grid">
            <article className="deploy-card">
              <span className="eyebrow">Deployment score</span>
              <div className="deploy-score-value">
                <strong>{deployScan?.score ?? "—"}</strong>
                {deployScan?.score !== null &&
                  deployScan?.score !== undefined && <small>/100</small>}
              </div>
              <div className="score-track" style={{ marginBottom: "12px" }}>
                <i
                  style={{
                    width: `${deployScan?.score ?? 0}%`,
                    background:
                      (deployScan?.score ?? 0) >= 80
                        ? "var(--lime)"
                        : (deployScan?.score ?? 0) >= 41
                          ? "#f59e0b"
                          : "#ef4444",
                  }}
                />
              </div>
              <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                {deployScan?.status === "completed"
                  ? `Evaluated against ${deployScan?.target || "cloud"} rules`
                  : deployRunning
                    ? "Evaluating repository..."
                    : "No check executed yet"}
              </span>
            </article>

            <article className="deploy-card">
              <span className="eyebrow">Release verdict</span>
              <div style={{ margin: "10px 0" }}>
                {deployScan?.verdict ? (
                  <span className={`tab-verdict-pill ${deployScan.verdict}`}>
                    {deployScan.verdict === "ready"
                      ? "Clear to deploy"
                      : deployScan.verdict === "needs-fixes"
                        ? "Review before deploy"
                        : "Will fail deploy"}
                  </span>
                ) : (
                  <span style={{ color: "var(--muted)", fontSize: "14px" }}>
                    {deployRunning ? "Analyzing..." : "Awaiting scan"}
                  </span>
                )}
              </div>
              <p
                style={{
                  fontSize: "12px",
                  color: "var(--text-2)",
                  lineHeight: "1.4",
                  marginTop: "auto",
                }}
              >
                {deployScan?.verdict === "ready"
                  ? "Zero critical deployment blockers found."
                  : deployScan?.verdict === "needs-fixes"
                    ? "Likely configuration traps require engineer review."
                    : deployScan?.verdict === "will-fail"
                      ? `${blockerCount} confirmed blocker traps will break deployment.`
                      : "Run deployment check to predict build & boot outcome."}
              </p>
            </article>

            <article className="deploy-card">
              <span className="eyebrow">Detected stack</span>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                  margin: "8px 0",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                  }}
                >
                  <span style={{ color: "var(--muted)" }}>Target</span>
                  <strong style={{ color: "var(--text)" }}>
                    {deployScan?.target || "—"}
                  </strong>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                  }}
                >
                  <span style={{ color: "var(--muted)" }}>Topology</span>
                  <strong style={{ color: "var(--text)" }}>
                    {deployScan?.appShape || "—"}
                  </strong>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                  }}
                >
                  <span style={{ color: "var(--muted)" }}>Package Mgr</span>
                  <strong style={{ color: "var(--text)" }}>
                    {deployScan?.packageManager || "npm"}
                  </strong>
                </div>
              </div>
              {deployScan?.commitSha && (
                <small
                  style={{
                    color: "var(--muted)",
                    fontFamily: "DM Mono",
                    marginTop: "auto",
                  }}
                >
                  SHA: {deployScan.commitSha.slice(0, 8)}
                </small>
              )}
            </article>

            <article className="deploy-card">
              <span className="eyebrow">Static coverage</span>
              <div className="deploy-score-value">
                <strong>{deployScan?.coverage ?? 100}</strong>
                <small>%</small>
              </div>
              <div style={{ display: "flex", gap: "8px", marginTop: "auto" }}>
                <span className="deploy-badge blocker">
                  {blockerCount} Blockers
                </span>
                <span className="deploy-badge warning">
                  {warningCount} Warnings
                </span>
              </div>
            </article>
          </div>

          {/* Inspected Files & Coverage (Phase 1 & Phase 2) Panel */}
          {inspected && (
            <div
              className="inspected-files-panel"
              style={{
                background: "#0e1522",
                border: "1px solid #202c3e",
                borderRadius: "10px",
                marginBottom: "24px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "16px 20px",
                  cursor: "pointer",
                  userSelect: "none",
                  borderBottom: coveragePanelOpen
                    ? "1px solid #1a2332"
                    : "none",
                }}
                onClick={() => setCoveragePanelOpen((prev) => !prev)}
              >
                <div>
                  <span className="eyebrow">Audited Architecture & Scope</span>
                  <h3
                    style={{
                      fontSize: "15px",
                      fontWeight: 600,
                      color: "#f2f5f9",
                      margin: "2px 0 6px 0",
                    }}
                  >
                    Inspected Files & Coverage (Phase 1 & Phase 2)
                  </h3>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap",
                      fontSize: "11px",
                    }}
                  >
                    <span
                      style={{
                        padding: "2px 7px",
                        background: "rgba(56, 217, 159, 0.12)",
                        color: "#38d99f",
                        borderRadius: "4px",
                        fontWeight: 500,
                      }}
                    >
                      {
                        inspected.phase1Files.filter(
                          (f) => f.status === "scanned",
                        ).length
                      }{" "}
                      Phase 1 Files Scanned
                    </span>
                    <span
                      style={{
                        padding: "2px 7px",
                        background: "rgba(245, 158, 11, 0.12)",
                        color: "#f59e0b",
                        borderRadius: "4px",
                        fontWeight: 500,
                      }}
                    >
                      {
                        inspected.phase1Files.filter(
                          (f) => f.status === "missing",
                        ).length
                      }{" "}
                      Missing Platform Files
                    </span>
                    <span
                      style={{
                        padding: "2px 7px",
                        background: "rgba(99, 102, 241, 0.12)",
                        color: "#818cf8",
                        borderRadius: "4px",
                        fontWeight: 500,
                      }}
                    >
                      {inspected.phase2Summary.totalSourceFilesScanned} Source
                      Files (AST Evaluated)
                    </span>
                    {inspected.phase2Summary.filesWithIssues.length > 0 ? (
                      <span
                        style={{
                          padding: "2px 7px",
                          background: "rgba(239, 68, 68, 0.12)",
                          color: "#f87171",
                          borderRadius: "4px",
                          fontWeight: 500,
                        }}
                      >
                        {inspected.phase2Summary.filesWithIssues.length} Files
                        With Issues
                      </span>
                    ) : (
                      <span
                        style={{
                          padding: "2px 7px",
                          background: "rgba(56, 217, 159, 0.12)",
                          color: "#38d99f",
                          borderRadius: "4px",
                          fontWeight: 500,
                        }}
                      >
                        0 Source Issues
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--muted)",
                    padding: "6px",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "12px",
                  }}
                >
                  <span>{coveragePanelOpen ? "Collapse" : "Expand"}</span>
                  <span
                    style={{
                      transform: coveragePanelOpen
                        ? "rotate(180deg)"
                        : "rotate(0deg)",
                      transition: "transform 0.2s ease",
                      display: "inline-block",
                    }}
                  >
                    ▼
                  </span>
                </button>
              </div>

              {coveragePanelOpen && (
                <div style={{ padding: "18px 20px" }}>
                  {/* Phase 1 Breakdown */}
                  <div style={{ marginBottom: "20px" }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: "10px",
                      }}
                    >
                      <h4
                        style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          color: "#cbd5e1",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <span
                          style={{
                            width: "8px",
                            height: "8px",
                            borderRadius: "50%",
                            background: "#60a5fa",
                            display: "inline-block",
                          }}
                        />
                        Phase 1: Config, Manifest & Platform Entry Files
                      </h4>
                      <span style={{ fontSize: "11px", color: "var(--muted)" }}>
                        {inspected.phase1Files.length} files checked
                      </span>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fill, minmax(280px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      {inspected.phase1Files.map((file) => (
                        <div
                          key={file.path}
                          style={{
                            padding: "10px 12px",
                            background: "#090d16",
                            border: `1px solid ${
                              file.status === "scanned"
                                ? "rgba(56, 217, 159, 0.2)"
                                : "rgba(245, 158, 11, 0.2)"
                            }`,
                            borderRadius: "7px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "6px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "8px",
                            }}
                          >
                            <code
                              style={{
                                fontSize: "12px",
                                color:
                                  file.status === "scanned"
                                    ? "#f1f5f9"
                                    : "#94a3b8",
                                fontWeight: 500,
                                wordBreak: "break-all",
                              }}
                            >
                              {file.path}
                            </code>
                            <span
                              style={{
                                fontSize: "10px",
                                fontWeight: 600,
                                textTransform: "uppercase",
                                padding: "2px 6px",
                                borderRadius: "4px",
                                whiteSpace: "nowrap",
                                background:
                                  file.status === "scanned"
                                    ? "rgba(56, 217, 159, 0.15)"
                                    : "rgba(100, 116, 139, 0.2)",
                                color:
                                  file.status === "scanned"
                                    ? "#38d99f"
                                    : "#94a3b8",
                              }}
                            >
                              {file.status === "scanned"
                                ? "✓ Scanned"
                                : "— Missing"}
                            </span>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              flexWrap: "wrap",
                            }}
                          >
                            <span
                              style={{
                                fontSize: "10px",
                                padding: "1px 5px",
                                borderRadius: "3px",
                                background: "rgba(59, 130, 246, 0.15)",
                                color: "#93c5fd",
                                textTransform: "capitalize",
                              }}
                            >
                              {file.category}
                            </span>
                            {file.rulesChecked.slice(0, 2).map((rule) => (
                              <span
                                key={rule}
                                style={{
                                  fontSize: "9px",
                                  padding: "1px 5px",
                                  borderRadius: "3px",
                                  background: "#161f2e",
                                  color: "#768398",
                                  fontFamily: "DM Mono",
                                }}
                              >
                                {rule}
                              </span>
                            ))}
                            {file.rulesChecked.length > 2 && (
                              <span
                                style={{
                                  fontSize: "9px",
                                  color: "var(--muted)",
                                }}
                              >
                                +{file.rulesChecked.length - 2} more
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Phase 2 Breakdown */}
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: "10px",
                      }}
                    >
                      <h4
                        style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          color: "#cbd5e1",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <span
                          style={{
                            width: "8px",
                            height: "8px",
                            borderRadius: "50%",
                            background: "#a855f7",
                            display: "inline-block",
                          }}
                        />
                        Phase 2: Full Codebase AST Analysis
                      </h4>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <span
                          style={{ fontSize: "11px", color: "var(--muted)" }}
                        >
                          Extensions:
                        </span>
                        {inspected.phase2Summary.scannedExtensions.map(
                          (ext) => (
                            <span
                              key={ext}
                              style={{
                                fontSize: "10px",
                                fontFamily: "DM Mono",
                                padding: "1px 5px",
                                background: "#161f2e",
                                borderRadius: "3px",
                                color: "#cbd5e1",
                              }}
                            >
                              {ext}
                            </span>
                          ),
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        padding: "12px 14px",
                        background: "#090d16",
                        border: "1px solid #1a2332",
                        borderRadius: "7px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: "12px",
                        }}
                      >
                        <span style={{ color: "#94a3b8" }}>
                          Total source modules parsed:{" "}
                          <strong style={{ color: "#f1f5f9" }}>
                            {inspected.phase2Summary.totalSourceFilesScanned}
                          </strong>
                        </span>
                        {inspected.phase2Summary.scannedFileList.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSourceFilesExpanded((prev) => !prev)
                            }
                            style={{
                              background: "none",
                              border: "none",
                              color: "#60a5fa",
                              fontSize: "11px",
                              padding: "2px 6px",
                              cursor: "pointer",
                            }}
                          >
                            {sourceFilesExpanded
                              ? "Hide file list"
                              : `View all (${inspected.phase2Summary.scannedFileList.length} files)`}
                          </button>
                        )}
                      </div>

                      {sourceFilesExpanded && (
                        <div
                          style={{
                            marginTop: "10px",
                            maxHeight: "180px",
                            overflowY: "auto",
                            padding: "8px 10px",
                            background: "#060910",
                            borderRadius: "5px",
                            border: "1px solid #151d2a",
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                          }}
                        >
                          {inspected.phase2Summary.scannedFileList.map(
                            (filePath) => {
                              const hasIssue =
                                inspected.phase2Summary.filesWithIssues.includes(
                                  filePath,
                                )
                              return (
                                <div
                                  key={filePath}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    fontSize: "11px",
                                    fontFamily: "DM Mono",
                                    color: hasIssue ? "#f87171" : "#94a3b8",
                                  }}
                                >
                                  <span>{filePath}</span>
                                  {hasIssue && (
                                    <span
                                      style={{
                                        fontSize: "9px",
                                        padding: "1px 4px",
                                        borderRadius: "3px",
                                        background: "rgba(239, 68, 68, 0.15)",
                                        color: "#f87171",
                                      }}
                                    >
                                      issue reported
                                    </span>
                                  )}
                                </div>
                              )
                            },
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Findings & Fix Plan */}
          <div className="findings-section">
            <div className="findings-header">
              <div>
                <p className="eyebrow">Predicted issues</p>
                <h2>Deployment Findings & Fix Plan ({rawFindings.length})</h2>
              </div>
              {rawFindings.length > 0 && (
                <div className="filter-pills-bar">
                  <button
                    className={`filter-pill-button ${
                      severityFilter === "all" ? "active" : ""
                    }`}
                    onClick={() => setSeverityFilter("all")}
                  >
                    All ({rawFindings.length})
                  </button>
                  <button
                    className={`filter-pill-button ${
                      severityFilter === "blocker" ? "active" : ""
                    }`}
                    onClick={() => setSeverityFilter("blocker")}
                  >
                    Blockers ({blockerCount})
                  </button>
                  <button
                    className={`filter-pill-button ${
                      severityFilter === "warning" ? "active" : ""
                    }`}
                    onClick={() => setSeverityFilter("warning")}
                  >
                    Warnings ({warningCount})
                  </button>
                  <button
                    className={`filter-pill-button ${
                      severityFilter === "info" ? "active" : ""
                    }`}
                    onClick={() => setSeverityFilter("info")}
                  >
                    Info ({infoCount})
                  </button>
                </div>
              )}
            </div>

            {rawFindings.length === 0 ? (
              <div
                className="empty-state"
                style={{
                  padding: "48px 24px",
                  textAlign: "center",
                  border: "1px dashed #202a3a",
                  borderRadius: "10px",
                  background: "rgba(10, 15, 24, 0.4)",
                  margin: "16px 0",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    marginBottom: "14px",
                    color: "var(--lime)",
                  }}
                >
                  <Icon name="check" size={32} />
                </div>
                <h3
                  style={{
                    fontSize: "16px",
                    color: "#f2f5f9",
                    fontWeight: "600",
                  }}
                >
                  {deployScan?.status === "completed"
                    ? "Zero deployment blockers detected"
                    : "No deployment check executed yet"}
                </h3>
                <p
                  style={{
                    color: "#768398",
                    fontSize: "13px",
                    maxWidth: "420px",
                    margin: "8px auto 16px",
                    lineHeight: "1.5",
                  }}
                >
                  {deployScan?.status === "completed"
                    ? "All relative imports, ports, secrets, health checks, and build scripts strictly satisfy cloud deployment criteria."
                    : "Run a deployment check to statically scan your repo for port traps, casing mismatches, and cloud orchestrator pitfalls."}
                </p>
                {!deployRunning && (
                  <button
                    className="primary-button"
                    onClick={() => handleStartDeploymentScan()}
                  >
                    <Icon name="shield" />
                    Run check now
                  </button>
                )}
              </div>
            ) : filteredFindings.length === 0 ? (
              <div
                style={{
                  padding: "32px",
                  textAlign: "center",
                  color: "var(--muted)",
                  fontSize: "13px",
                }}
              >
                No findings match the selected filter.
              </div>
            ) : (
              <div className="findings-list">
                {filteredFindings.map(
                  (finding: DeploymentFinding, idx: number) => {
                    const findingId = `${finding.ruleId}-${finding.file}-${finding.line}-${idx}`
                    const hasPatch = Boolean(finding.fix?.patch)
                    const isPatchOpen = Boolean(expandedPatches[findingId])

                    return (
                      <article
                        key={findingId}
                        className={`finding-card ${finding.severity}`}
                      >
                        <div className="finding-top">
                          <div className="finding-meta">
                            <span
                              className={`deploy-badge ${finding.severity}`}
                            >
                              {finding.severity}
                            </span>
                            <span
                              className={`deploy-badge ${finding.confidence}`}
                            >
                              {finding.confidence}
                            </span>
                            <span className="finding-rule-id">
                              {finding.ruleId}
                            </span>
                            <span
                              style={{
                                fontSize: "10px",
                                padding: "2px 6px",
                                borderRadius: "4px",
                                background: "rgba(255,255,255,0.05)",
                                color: "var(--muted)",
                                textTransform: "uppercase",
                              }}
                            >
                              {finding.platform}
                            </span>
                          </div>
                          <span className="finding-file">
                            {finding.file}
                            {finding.line ? `:${finding.line}` : ""}
                          </span>
                        </div>

                        <div className="finding-message">{finding.message}</div>

                        {finding.snippet && (
                          <div className="finding-snippet">
                            <code>{finding.snippet}</code>
                          </div>
                        )}

                        {finding.fix && (
                          <div className="finding-fix">
                            <div className="finding-fix-header">
                              <span
                                style={{
                                  fontSize: "12px",
                                  fontWeight: "600",
                                  color: "var(--lime)",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "6px",
                                }}
                              >
                                <Icon name="check" size={14} />
                                Recommended Fix: {finding.fix.description}
                              </span>
                              {hasPatch && (
                                <div style={{ display: "flex", gap: "8px" }}>
                                  <button
                                    className="secondary-button"
                                    style={{
                                      padding: "4px 8px",
                                      fontSize: "11px",
                                    }}
                                    onClick={() =>
                                      copyPatchToClipboard(
                                        findingId,
                                        finding.fix!.patch,
                                      )
                                    }
                                  >
                                    {copiedPatchId === findingId
                                      ? "Copied!"
                                      : "Copy Patch"}
                                  </button>
                                  <button
                                    className="secondary-button"
                                    style={{
                                      padding: "4px 8px",
                                      fontSize: "11px",
                                    }}
                                    onClick={() => togglePatch(findingId)}
                                  >
                                    {isPatchOpen ? "Hide Diff" : "View Diff"}
                                  </button>
                                </div>
                              )}
                            </div>

                            {hasPatch && isPatchOpen && (
                              <pre className="diff-patch">
                                {finding.fix.patch
                                  .split("\n")
                                  .map((diffLine, lIdx) => {
                                    let lineClass = ""
                                    if (diffLine.startsWith("+"))
                                      lineClass = "diff-line-add"
                                    else if (diffLine.startsWith("-"))
                                      lineClass = "diff-line-del"
                                    else if (diffLine.startsWith("@"))
                                      lineClass = "diff-line-hdr"
                                    return (
                                      <span key={lIdx} className={lineClass}>
                                        {diffLine}
                                      </span>
                                    )
                                  })}
                              </pre>
                            )}
                          </div>
                        )}
                      </article>
                    )
                  },
                )}
              </div>
            )}
          </div>

          {/* Live Pipeline Execution Trace */}
          {deployScan?.logs && deployScan.logs.length > 0 && (
            <div className="pipeline-trace" style={{ marginTop: "32px" }}>
              <div
                className="pipeline-trace-header"
                onClick={() => setTraceOpen(!traceOpen)}
                style={{ cursor: "pointer" }}
              >
                <div className="pipeline-trace-title">
                  <span className="live-chip" style={{ marginRight: "10px" }}>
                    <i />
                    Live Trace
                  </span>
                  <strong style={{ fontSize: "13px", color: "var(--text)" }}>
                    Pipeline Execution Log ({deployScan.logs.length} events)
                  </strong>
                </div>
                <button
                  type="button"
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--muted)",
                    cursor: "pointer",
                    fontSize: "12px",
                  }}
                >
                  {traceOpen ? "Collapse ▴" : "Expand ▾"}
                </button>
              </div>

              {traceOpen && (
                <div className="pipeline-trace-body">
                  {deployScan.logs.map((log, index) => (
                    <div key={index} className="trace-log-line">
                      <span className="trace-timestamp">
                        {log.timestamp
                          ? new Date(log.timestamp).toLocaleTimeString()
                          : "--:--:--"}
                      </span>
                      <span className={`trace-stage-badge ${log.stage}`}>
                        {log.stage}
                      </span>
                      <span className={`trace-log-content ${log.level}`}>
                        {log.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <EditProjectModal
        project={editingProject}
        saving={savingEdit}
        error={editError}
        onClose={() => setEditingProject(null)}
        onSave={handleSaveEdit}
      />

      <DeleteProjectModal
        project={deletingProject}
        deleting={confirmingDelete}
        error={deleteError}
        onClose={() => setDeletingProject(null)}
        onConfirm={handleConfirmDelete}
      />
    </>
  )
}
