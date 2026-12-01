import { Icon } from "../common"
import { API_BASE_URL } from "../../services/apiClient"
import type { Page, User } from "../../types"

const SWAGGER_DOCS_URL = `${API_BASE_URL.replace(/\/api\/?$/, "")}/api-docs`

interface SidebarProps {
  page: Page
  menuOpen: boolean
  currentUser?: User | null
  projectCount?: number
  isAdmin?: boolean
  monthlyScansUsed?: number
  monthlyScanLimit?: number
  daysUntilReset?: number
  onNavigate: (targetPage: Page) => void
}

export function Sidebar({
  page,
  menuOpen,
  currentUser,
  projectCount = 0,
  isAdmin = false,
  monthlyScansUsed = 0,
  monthlyScanLimit = 25,
  daysUntilReset = 30,
  onNavigate,
}: SidebarProps) {
  const scanPercent = Math.min(
    100,
    Math.round((monthlyScansUsed / (monthlyScanLimit || 1)) * 100),
  )
  const roleLabel = currentUser?.role === "admin" ? "ADMIN" : "USER"
  const showAdminGovernance = Boolean(
    currentUser ? currentUser.role === "admin" : isAdmin,
  )

  return (
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <nav>
        {currentUser && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              padding: "8px 10px",
              marginBottom: "8px",
              borderRadius: "6px",
              border: "1px solid var(--line)",
              background: "var(--surface-1)",
              fontSize: "11px",
            }}
          >
            <span
              style={{
                color: "var(--text-2)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={currentUser.email}
            >
              {currentUser.name || currentUser.email}
            </span>
            <span
              data-testid="sidebar-role-badge"
              style={{
                padding: "2px 6px",
                borderRadius: "4px",
                fontSize: "10px",
                fontWeight: 700,
                fontFamily: "'DM Mono', monospace",
                letterSpacing: "0.05em",
                background:
                  roleLabel === "ADMIN" ? "#2d1f4d" : "rgba(56, 189, 248, 0.14)",
                color: roleLabel === "ADMIN" ? "#c084fc" : "#7dd3fc",
                border: `1px solid ${
                  roleLabel === "ADMIN" ? "#6b21a8" : "#0284c7"
                }`,
              }}
            >
              {roleLabel}
            </span>
          </div>
        )}
        <button
          className={page === "dashboard" ? "active" : ""}
          onClick={() => onNavigate("dashboard")}
        >
          <Icon name="grid" />
          Overview
        </button>
        <button
          className={page === "projects" || page === "project" ? "active" : ""}
          onClick={() => onNavigate("projects")}
        >
          <Icon name="box" />
          Projects<span className="nav-count">{projectCount}</span>
        </button>
        <button
          className={page === "activity" ? "active" : ""}
          onClick={() => onNavigate("activity")}
        >
          <Icon name="activity" />
          Activity
        </button>
        {showAdminGovernance && (
          <button
            className={page === "admin" ? "active" : ""}
            onClick={() => onNavigate("admin")}
          >
            <Icon name="shield" />
            Admin Governance
          </button>
        )}
      </nav>
      <div className="sidebar-bottom">
        <div className="usage">
          <div>
            <span>Monthly scans</span>
            <strong>
              {monthlyScansUsed} / {monthlyScanLimit}
            </strong>
          </div>
          <div className="usage-track">
            <i style={{ width: `${scanPercent}%` }} />
          </div>
          <small>
            Resets in {daysUntilReset} {daysUntilReset === 1 ? "day" : "days"}
          </small>
        </div>
        <button
          className={page === "settings" ? "active" : ""}
          onClick={() => onNavigate("settings")}
        >
          <Icon name="settings" />
          Settings
        </button>
        <button
          className={page === "docs" ? "active" : ""}
          onClick={() => onNavigate("docs")}
        >
          <Icon name="code" />
          Documentation
          <Icon name="arrow" size={14} />
        </button>
        <a
          className="sidebar-link"
          href={SWAGGER_DOCS_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="file" />
          API Docs (Swagger)
          <Icon name="arrow" size={14} />
        </a>
      </div>
    </aside>
  )
}
