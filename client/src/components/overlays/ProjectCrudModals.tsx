import { useEffect, useState } from "react"
import { Icon } from "../common"
import type { Project } from "../../types"

export interface ProjectEditPayload {
  name: string
  repositoryUrl?: string
}

interface EditProjectModalProps {
  project: Project | null
  saving?: boolean
  error?: string | null
  onClose: () => void
  onSave: (projectId: string, payload: ProjectEditPayload) => Promise<void> | void
}

export function EditProjectModal({
  project,
  saving = false,
  error = null,
  onClose,
  onSave,
}: EditProjectModalProps) {
  const [name, setName] = useState("")
  const [repositoryUrl, setRepositoryUrl] = useState("")
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (project) {
      setName(project.name || "")
      setRepositoryUrl(project.repositoryUrl || project.repoUrl || "")
      setLocalError(null)
    }
  }, [project])

  if (!project) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setLocalError("Project name is required.")
      return
    }
    setLocalError(null)
    await onSave(project._id, {
      name: trimmedName,
      repositoryUrl: repositoryUrl.trim(),
    })
  }

  const displayError = localError || error

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Edit project"
      onClick={onClose}
    >
      <div className="scan-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="eyebrow">Project configuration</p>
            <h2>Edit Project</h2>
            <p>Rename this project or update its linked GitHub repository URL.</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close edit modal"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-area" style={{ minHeight: "auto", paddingBottom: "22px" }}>
            <div style={{ display: "grid", gap: "14px" }}>
              <label style={{ display: "grid", gap: "6px" }}>
                <span style={{ fontSize: "12px", color: "#cbd5e1", fontWeight: 500 }}>
                  Project Name
                </span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    setLocalError(null)
                  }}
                  placeholder="my-awesome-service"
                  disabled={saving}
                  required
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    background: "#080c14",
                    border: "1px solid #263246",
                    borderRadius: "7px",
                    color: "#f2f5f9",
                    fontSize: "13px",
                  }}
                />
              </label>

              <label style={{ display: "grid", gap: "6px" }}>
                <span style={{ fontSize: "12px", color: "#cbd5e1", fontWeight: 500 }}>
                  GitHub Repository URL
                </span>
                <input
                  type="url"
                  value={repositoryUrl}
                  onChange={(e) => {
                    setRepositoryUrl(e.target.value)
                    setLocalError(null)
                  }}
                  placeholder="https://github.com/owner/repo"
                  disabled={saving}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    background: "#080c14",
                    border: "1px solid #263246",
                    borderRadius: "7px",
                    color: "#f2f5f9",
                    fontSize: "13px",
                  }}
                />
                <small style={{ color: "#768398", fontSize: "11px" }}>
                  Leave blank for package.json-only projects, or enter a GitHub URL to enable Deployment Readiness checks.
                </small>
              </label>

              {displayError && (
                <div
                  role="alert"
                  style={{
                    padding: "9px 12px",
                    borderRadius: "6px",
                    border: "1px solid rgba(239, 68, 68, 0.4)",
                    background: "rgba(127, 29, 29, 0.25)",
                    color: "#fca5a5",
                    fontSize: "12px",
                  }}
                >
                  {displayError}
                </div>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface DeleteProjectModalProps {
  project: Project | null
  deleting?: boolean
  error?: string | null
  onClose: () => void
  onConfirm: (projectId: string) => Promise<void> | void
}

export function DeleteProjectModal({
  project,
  deleting = false,
  error = null,
  onClose,
  onConfirm,
}: DeleteProjectModalProps) {
  if (!project) return null

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm delete project"
      onClick={onClose}
    >
      <div className="scan-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="eyebrow" style={{ color: "#f87171" }}>
              Permanent cascade delete
            </p>
            <h2>Delete &ldquo;{project.name}&rdquo;?</h2>
            <p>
              This permanently removes the project and cascades deletion across all
              associated dependency scans, risk reports, and deployment readiness scans.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close delete modal"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        {error && (
          <div style={{ padding: "0 25px 16px" }}>
            <div
              role="alert"
              style={{
                padding: "9px 12px",
                borderRadius: "6px",
                border: "1px solid rgba(239, 68, 68, 0.4)",
                background: "rgba(127, 29, 29, 0.25)",
                color: "#fca5a5",
                fontSize: "12px",
              }}
            >
              {error}
            </div>
          </div>
        )}

        <div className="modal-footer">
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={deleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => onConfirm(project._id)}
            disabled={deleting}
            style={{
              background: "linear-gradient(180deg, #dc2626, #b91c1c)",
              borderColor: "#ef4444",
            }}
          >
            {deleting ? "Deleting..." : "Delete Project"}
          </button>
        </div>
      </div>
    </div>
  )
}

