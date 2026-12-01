import { useEffect, useState } from "react"

import { Icon } from "../../components/common"
import authService from "../../services/auth.service"
import type { SettingsSection, User } from "../../types"

interface SettingsPageProps {
  currentUser?: User | null
  onUserUpdated?: (user: User) => void
}

export function SettingsPage({
  currentUser,
  onUserUpdated,
}: SettingsPageProps) {
  const [section, setSection] = useState<SettingsSection>("Risk policy")

  const [security, setSecurity] = useState(true)
  const [archive, setArchive] = useState(true)
  const [saved, setSaved] = useState(false)

  // GitHub PAT integration state
  const [hasGithubToken, setHasGithubToken] = useState<boolean>(
    Boolean(currentUser?.hasGithubToken),
  )
  const [patInput, setPatInput] = useState("")
  const [patLoading, setPatLoading] = useState(false)
  const [patStatusLoading, setPatStatusLoading] = useState(false)
  const [patFeedback, setPatFeedback] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  useEffect(() => {
    if (currentUser !== undefined) {
      setHasGithubToken(Boolean(currentUser?.hasGithubToken))
      return
    }

    let mounted = true
    setPatStatusLoading(true)
    authService
      .getMe()
      .then((user) => {
        if (mounted && user) {
          setHasGithubToken(Boolean(user.hasGithubToken))
        }
      })
      .finally(() => {
        if (mounted) setPatStatusLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [currentUser])

  const handleSaveGithubToken = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = patInput.trim()
    if (!trimmed) {
      setPatFeedback({
        type: "error",
        message: "Please enter a valid GitHub Personal Access Token.",
      })
      return
    }

    setPatLoading(true)
    setPatFeedback(null)
    try {
      const updated = await authService.updateProfile({ githubToken: trimmed })
      setHasGithubToken(Boolean(updated.hasGithubToken))
      setPatInput("")
      setSaved(true)
      setPatFeedback({
        type: "success",
        message:
          "GitHub Personal Access Token saved and encrypted securely. Private repository scans will now use your token.",
      })
      onUserUpdated?.(updated)
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to save GitHub Personal Access Token."
      setPatFeedback({ type: "error", message })
    } finally {
      setPatLoading(false)
    }
  }

  const handleRemoveGithubToken = async () => {
    setPatLoading(true)
    setPatFeedback(null)
    try {
      const updated = await authService.updateProfile({ githubToken: null })
      setHasGithubToken(Boolean(updated.hasGithubToken))
      setPatInput("")
      setSaved(true)
      setPatFeedback({
        type: "success",
        message:
          "GitHub Personal Access Token removed. Public repositories remain scannable.",
      })
      onUserUpdated?.(updated)
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to remove GitHub Personal Access Token."
      setPatFeedback({ type: "error", message })
    } finally {
      setPatLoading(false)
    }
  }

  const sections: SettingsSection[] = [
    "Risk policy",
    "Notifications",
    "Integrations",
    "Workspace",
  ]

  return (
    <section className="product-page settings-page">
      <div className="page-heading command-heading compact">
        <div>
          <p className="eyebrow">Workspace configuration</p>
          <h1>
            Make DriftLogg
            <br />
            <em>work your way.</em>
          </h1>
          <p>
            Set the thresholds and integrations that turn package evidence into
            release decisions.
          </p>
        </div>
      </div>
      <div className="settings-layout">
        <aside className="settings-index">
          {sections.map((item, index) => (
            <button
              key={item}
              className={section === item ? "active" : ""}
              onClick={() => {
                setSection(item)
                setSaved(false)
              }}
            >
              0{index + 1} · {item}
            </button>
          ))}
        </aside>
        <div className="settings-content">
          <div className="setting-heading">
            <div>
              <p className="eyebrow">Configuration / {section}</p>
              <h2>
                {section === "Risk policy"
                  ? "Deployment thresholds"
                  : section === "Integrations"
                    ? "GitHub Personal Access Token"
                    : section}
              </h2>
              <p>
                {section === "Risk policy"
                  ? "Control how DriftLogg classifies dependencies across this workspace."
                  : section === "Integrations"
                    ? "Connect a personal GitHub PAT (encrypted at rest with AES-256-GCM) to scan private repositories."
                    : `Manage workspace ${section.toLowerCase()} and delivery preferences.`}
              </p>
            </div>
            <span>{saved ? "Changes saved" : "Ready"}</span>
          </div>
          {section === "Risk policy" ? (
            <>
              <div className="setting-row">
                <div>
                  <strong>Block deployment at</strong>
                  <p>Packages at or above this score are marked high risk.</p>
                </div>
                <label className="number-field">
                  <input defaultValue="80" />
                  <span>/ 100</span>
                </label>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Inactive package window</strong>
                  <p>
                    Flag packages with no release activity during this period.
                  </p>
                </div>
                <select defaultValue="730">
                  <option value="365">1 year</option>
                  <option value="730">2 years</option>
                  <option value="1095">3 years</option>
                </select>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Security advisories</strong>
                  <p>
                    Always escalate packages with unresolved critical
                    advisories.
                  </p>
                </div>
                <button
                  aria-label="Toggle security advisories"
                  onClick={() => setSecurity(!security)}
                  className={`toggle ${security ? "active" : ""}`}
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Archive detection</strong>
                  <p>
                    Flag packages whose source repository has been archived.
                  </p>
                </div>
                <button
                  aria-label="Toggle archive detection"
                  onClick={() => setArchive(!archive)}
                  className={`toggle ${archive ? "active" : ""}`}
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Private GitHub repository access</strong>
                  <p>
                    {hasGithubToken
                      ? "Personal GitHub PAT is connected for private repository scans."
                      : "Optional: connect a GitHub PAT in Integrations to scan private repositories."}
                  </p>
                </div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setSection("Integrations")}
                >
                  <Icon name="github" size={15} />
                  {hasGithubToken ? "Manage PAT" : "Connect PAT"}
                </button>
              </div>
            </>
          ) : section === "Integrations" ? (
            <form onSubmit={handleSaveGithubToken}>
              <div className="setting-row">
                <div>
                  <strong>Connection status</strong>
                  <p>
                    {patStatusLoading
                      ? "Checking GitHub token status..."
                      : hasGithubToken
                        ? "A personal GitHub token is encrypted and stored on your account. For security, the saved token is never displayed."
                        : "No personal GitHub token configured. Public repositories can still be scanned using the default server integration."}
                  </p>
                </div>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    padding: "6px 11px",
                    borderRadius: "20px",
                    border: hasGithubToken
                      ? "1px solid rgba(212, 255, 0, 0.35)"
                      : "1px solid var(--line)",
                    background: hasGithubToken
                      ? "rgba(212, 255, 0, 0.08)"
                      : "var(--surface-2)",
                    color: hasGithubToken ? "var(--lime)" : "var(--text-2)",
                    fontSize: "11px",
                    fontFamily: "'DM Mono', monospace",
                    whiteSpace: "nowrap",
                  }}
                >
                  <i
                    style={{
                      width: "7px",
                      height: "7px",
                      borderRadius: "50%",
                      background: hasGithubToken
                        ? "var(--lime)"
                        : "var(--muted)",
                    }}
                  />
                  {patStatusLoading
                    ? "Checking..."
                    : hasGithubToken
                      ? "Connected"
                      : "Not connected"}
                </span>
              </div>

              <div className="setting-row" style={{ alignItems: "flex-end" }}>
                <div style={{ flex: 1, minWidth: "240px" }}>
                  <label
                    htmlFor="github-pat-input"
                    style={{ display: "block" }}
                  >
                    <strong>GitHub Personal Access Token</strong>
                    <p style={{ marginBottom: "10px" }}>
                      Requires read-only <code>repo</code> scope (or fine-grained
                      Contents read access) for private repositories.
                    </p>
                  </label>
                  <input
                    id="github-pat-input"
                    type="password"
                    autoComplete="new-password"
                    value={patInput}
                    disabled={patLoading}
                    onChange={(e) => {
                      setPatInput(e.target.value)
                      if (patFeedback) setPatFeedback(null)
                    }}
                    placeholder={
                      hasGithubToken
                        ? "Enter a new token to replace saved PAT"
                        : "ghp_... or github_pat_..."
                    }
                    style={{
                      width: "100%",
                      height: "38px",
                      padding: "0 12px",
                      borderRadius: "7px",
                      border: "1px solid var(--line)",
                      background: "var(--base)",
                      color: "var(--text)",
                      fontSize: "12px",
                      fontFamily: "'DM Mono', monospace",
                      outline: "none",
                    }}
                  />
                </div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={patLoading || !patInput.trim()}
                  >
                    <Icon name="check" size={15} />
                    {patLoading
                      ? "Saving..."
                      : hasGithubToken
                        ? "Update token"
                        : "Save token"}
                  </button>
                  {hasGithubToken && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={patLoading}
                      onClick={handleRemoveGithubToken}
                      style={{
                        color: "#ef525e",
                        borderColor: "rgba(239, 82, 94, 0.4)",
                      }}
                    >
                      {patLoading ? "Removing..." : "Remove token"}
                    </button>
                  )}
                </div>
              </div>

              {patFeedback && (
                <div
                  role="status"
                  style={{
                    margin: "0 27px 20px",
                    padding: "11px 14px",
                    borderRadius: "7px",
                    fontSize: "12px",
                    border:
                      patFeedback.type === "success"
                        ? "1px solid rgba(212, 255, 0, 0.35)"
                        : "1px solid rgba(239, 82, 94, 0.45)",
                    background:
                      patFeedback.type === "success"
                        ? "rgba(212, 255, 0, 0.06)"
                        : "rgba(239, 82, 94, 0.08)",
                    color:
                      patFeedback.type === "success" ? "var(--lime)" : "#ef525e",
                  }}
                >
                  {patFeedback.message}
                </div>
              )}
            </form>
          ) : (
            <div className="setting-placeholder">
              <span>0{sections.indexOf(section) + 1}</span>
              <Icon
                name={section === "Notifications" ? "activity" : "settings"}
                size={26}
              />
              <h3>{section} controls</h3>
              <p>
                This workspace is using the recommended defaults. Add custom
                rules when your team is ready.
              </p>
              <button className="secondary-button">
                Configure {section.toLowerCase()}
              </button>
            </div>
          )}
          {section === "Risk policy" && (
            <div className="setting-footer">
              <button
                className="secondary-button"
                onClick={() => {
                  setSecurity(true)
                  setArchive(true)
                }}
              >
                Restore defaults
              </button>
              <button
                className="primary-button"
                onClick={() => setSaved(true)}
              >
                Save changes
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
