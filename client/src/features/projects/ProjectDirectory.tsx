import { useEffect, useMemo, useState } from "react"
import { Icon } from "../../components/common"
import {
  DeleteProjectModal,
  EditProjectModal,
  type ProjectEditPayload,
} from "../../components/overlays"
import type { Project } from "../../types"

interface ProjectDirectoryProps {
  projects: Project[]
  onOpen: (projectId?: string) => void
  onScan: () => void
  onUpdateProject?: (
    projectId: string,
    payload: ProjectEditPayload,
  ) => Promise<Project | void>
  onDeleteProject?: (projectId: string) => Promise<void>
}

const PAGE_SIZE = 6

type VerdictFilter = "all" | "blocked" | "review" | "ready"

function getProjectVerdict(project: Project): "blocked" | "review" | "ready" {
  const high = project.high ?? 0
  const medium = project.medium ?? 0
  if (high > 0) return "blocked"
  if (medium > 0) return "review"
  return "ready"
}

export function ProjectDirectory({
  projects,
  onOpen,
  onScan,
  onUpdateProject,
  onDeleteProject,
}: ProjectDirectoryProps) {
  const [searchQuery, setSearchQuery] = useState("")
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>("all")
  const [currentPage, setCurrentPage] = useState(1)

  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  const [deletingProject, setDeletingProject] = useState<Project | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return projects.filter((project) => {
      if (verdictFilter !== "all") {
        if (getProjectVerdict(project) !== verdictFilter) return false
      }
      if (q) {
        const haystack = [
          project.name,
          project.repositoryUrl,
          project.detail,
          project.description,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [projects, searchQuery, verdictFilter])

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / PAGE_SIZE))

  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery, verdictFilter])

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const paginatedProjects = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE
    return filteredProjects.slice(start, start + PAGE_SIZE)
  }, [filteredProjects, currentPage])

  const handleSaveEdit = async (
    projectId: string,
    payload: ProjectEditPayload,
  ) => {
    if (!onUpdateProject) return
    setSavingEdit(true)
    setEditError(null)
    try {
      await onUpdateProject(projectId, payload)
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

  return (
    <section className="product-page">
      <div className="page-heading command-heading compact">
        <div>
          <p className="eyebrow">
            Project index / {String(projects.length).padStart(2, "0")} connected
          </p>
          <h1>
            Every codebase.
            <br />
            <em>One risk language.</em>
          </h1>
          <p>
            Compare deployment readiness across repositories without translating
            raw package data.
          </p>
        </div>
        <button className="primary-button" onClick={onScan}>
          <Icon name="plus" />
          Connect project
        </button>
      </div>

      {projects.length > 0 && (
        <div className="directory-toolbar">
          <div className="directory-controls">
            <label className="search-field" style={{ width: "260px" }}>
              <Icon name="search" size={16} />
              <input
                type="search"
                aria-label="Search projects"
                placeholder="Search projects or GitHub URL..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>

            <select
              aria-label="Filter projects by risk verdict"
              value={verdictFilter}
              onChange={(e) =>
                setVerdictFilter(e.target.value as VerdictFilter)
              }
              style={{
                height: "33px",
                padding: "0 10px",
                borderRadius: "7px",
                border: "1px solid #263246",
                background: "#0d141f",
                color: "#c5ceda",
                fontSize: "12px",
              }}
            >
              <option value="all">All Risk Verdicts ({projects.length})</option>
              <option value="blocked">Blocked (High Risk)</option>
              <option value="review">Needs Review (Medium Risk)</option>
              <option value="ready">Clear to Ship (Ready)</option>
            </select>
          </div>

          <span style={{ fontSize: "12px", color: "var(--muted)" }}>
            Showing {filteredProjects.length} of {projects.length} project
            {projects.length === 1 ? "" : "s"}
          </span>
        </div>
      )}

      {projects.length === 0 ? (
        <div
          className="empty-state"
          style={{
            padding: "56px 24px",
            textAlign: "center",
            border: "1px dashed #202a3a",
            borderRadius: "10px",
            background: "rgba(10, 15, 24, 0.4)",
            margin: "24px 0 32px",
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
            <Icon name="box" size={36} />
          </div>
          <h3 style={{ fontSize: "17px", color: "#f2f5f9", fontWeight: "600" }}>
            No projects monitored yet
          </h3>
          <p
            style={{
              color: "#768398",
              fontSize: "13px",
              maxWidth: "440px",
              margin: "8px auto 20px",
              lineHeight: "1.5",
            }}
          >
            Connect a GitHub repository or upload a manifest to run your first
            dependency risk scan.
          </p>
          <button className="primary-button" onClick={onScan}>
            <Icon name="plus" />
            Connect first project
          </button>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div
          className="empty-state"
          style={{
            padding: "40px 24px",
            textAlign: "center",
            border: "1px dashed #202a3a",
            borderRadius: "10px",
            background: "rgba(10, 15, 24, 0.4)",
            margin: "24px 0 32px",
          }}
        >
          <p style={{ color: "#94a3b8", fontSize: "13px", marginBottom: "12px" }}>
            No projects match your current search or verdict filter.
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setSearchQuery("")
              setVerdictFilter("all")
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="directory-map">
            <div className="directory-axis">
              <span>Priority</span>
              <span>Project / source</span>
              <span>Observed</span>
              <span>Release signal</span>
              <span style={{ textAlign: "right" }}>Actions</span>
            </div>
            {paginatedProjects.map((project, index) => {
              const high = project.high ?? 0
              const medium = project.medium ?? 0
              const ready = high === 0 && medium === 0
              const isGitHub =
                project.sourceType === "github_repo" ||
                project.source === "GitHub"
              const displayIndex = (currentPage - 1) * PAGE_SIZE + index + 1

              return (
                <div
                  role="button"
                  tabIndex={0}
                  className={`directory-row ${
                    ready ? "is-ready" : "needs-review"
                  }`}
                  onClick={() => onOpen(project._id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      onOpen(project._id)
                    }
                  }}
                  key={project._id || project.name}
                >
                  <span className="priority-code">
                    {high > 0
                      ? `P${displayIndex}`
                      : medium > 0
                        ? "REVIEW"
                        : "CLEAR"}
                  </span>
                  <div className="directory-name">
                    <span className="project-icon">
                      <Icon name={isGitHub ? "github" : "file"} />
                    </span>
                    <div>
                      <strong>{project.name}</strong>
                      <small>
                        {project.detail ||
                          project.description ||
                          project.repositoryUrl ||
                          "Connected repo"}
                      </small>
                    </div>
                  </div>
                  <div className="directory-observed">
                    <strong>{project.deps ?? 0}</strong>
                    <small>packages</small>
                  </div>
                  <div className="directory-signal">
                    <div>
                      <i
                        style={{
                          width: `${Math.max(4, Math.min(100, (high + medium) * 12))}%`,
                        }}
                      />
                      <span>
                        {high > 0
                          ? `${high} blockers`
                          : medium > 0
                            ? `${medium} review signals`
                            : "Clear to ship"}
                      </span>
                    </div>
                    <Icon name="arrow" size={16} />
                  </div>
                  <div
                    className="directory-actions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="directory-action-btn"
                      aria-label={`Edit ${project.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setEditError(null)
                        setEditingProject(project)
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="directory-action-btn danger"
                      aria-label={`Delete ${project.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setDeleteError(null)
                        setDeletingProject(project)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {totalPages > 1 && (
            <div className="directory-pagination">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ height: "30px", padding: "0 12px", fontSize: "11px" }}
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ height: "30px", padding: "0 12px", fontSize: "11px" }}
                  disabled={currentPage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <div className="directory-footnotes">
        <article>
          <span>01</span>
          <div>
            <strong>Continuously observed</strong>
            <p>
              Repository health is recalculated when package signals change.
            </p>
          </div>
        </article>
        <article>
          <span>02</span>
          <div>
            <strong>Deployment-focused</strong>
            <p>
              Risk is translated into a clear release decision for your team.
            </p>
          </div>
        </article>
        <article>
          <span>03</span>
          <div>
            <strong>Evidence attached</strong>
            <p>
              Every score links back to maintainership and security evidence.
            </p>
          </div>
        </article>
      </div>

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
    </section>
  )
}

export { ProjectDirectory as ProjectsPage }
