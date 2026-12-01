/**
 * OpenAPI 3.0.3 specification for the DriftLogg backend REST API.
 * Documents every mounted route across health, auth, projects, scans,
 * deployment scans, and admin endpoints.
 */
export const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "DriftLogg API",
    version: "1.0.0",
    description:
      "REST API for DriftLogg — a MERN-based software supply-chain dependency risk intelligence and deployment readiness platform. Protected endpoints authenticate via an httpOnly `token` cookie set on login or registration.",
  },
  servers: [
    {
      url: "/",
      description: "Current API server",
    },
    {
      url: "http://localhost:5000",
      description: "Local development server",
    },
  ],
  tags: [
    { name: "Health", description: "Server and MongoDB readiness checks" },
    { name: "Auth", description: "Registration, login, profile, and GitHub PAT configuration" },
    { name: "Projects", description: "Monitored GitHub repositories and package.json projects" },
    { name: "Scans", description: "4-stage dependency risk analysis scans and risk reports" },
    { name: "Deployment Scans", description: "5-stage deployment readiness checks and fix plans" },
    { name: "Admin", description: "Super Admin platform metrics, users, and projects" },
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "token",
        description: "httpOnly JWT cookie issued by POST /api/auth/login or POST /api/auth/register",
      },
    },
    parameters: {
      ProjectIdParam: {
        name: "projectId",
        in: "path",
        required: true,
        description: "24-character MongoDB ObjectId of the project",
        schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
        example: "65e23910f1a2b3c4d5e6f7a8",
      },
      ScanIdParam: {
        name: "scanId",
        in: "path",
        required: true,
        description: "24-character MongoDB ObjectId of the scan",
        schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
        example: "65e23910f1a2b3c4d5e6f7b9",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          message: { type: "string", example: "Authentication required. No token found." },
          errors: {
            type: "array",
            items: { type: "string" },
            description: "Optional field-level validation error messages",
          },
        },
        required: ["message"],
      },
      HealthResponse: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["ok", "degraded"], example: "ok" },
          database: {
            type: "string",
            enum: ["connected", "disconnected", "unreachable"],
            example: "connected",
          },
        },
      },
      User: {
        type: "object",
        properties: {
          _id: { type: "string", example: "65e23910f1a2b3c4d5e6f7a8" },
          name: { type: "string", example: "Alex Mercer" },
          email: { type: "string", format: "email", example: "alex@example.com" },
          role: { type: "string", enum: ["user", "admin"], example: "user" },
          isActive: { type: "boolean", example: true },
          timezone: { type: "string", example: "UTC" },
          twoFactorEnabled: { type: "boolean", example: false },
          hasGithubToken: {
            type: "boolean",
            example: false,
            description: "Indicates whether a personal GitHub PAT is stored (token value is never returned)",
          },
          lastLoginAt: { type: "string", format: "date-time" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      UserSummary: {
        type: "object",
        properties: {
          totalProjects: { type: "integer", example: 3 },
          totalScansRun: { type: "integer", example: 12 },
          monthlyScansUsed: { type: "integer", example: 4 },
          monthlyScanLimit: { type: "integer", example: 25 },
          daysUntilReset: { type: "integer", example: 14 },
          risksResolved: { type: "integer", example: 5 },
          memberSince: { type: "string", format: "date-time" },
          user: { $ref: "#/components/schemas/User" },
        },
      },
      RiskSummary: {
        type: "object",
        properties: {
          totalDependencies: { type: "integer", example: 18 },
          high: { type: "integer", example: 2 },
          medium: { type: "integer", example: 4 },
          low: { type: "integer", example: 12 },
          averageRiskScore: { type: "number", example: 27.5 },
        },
      },
      Project: {
        type: "object",
        properties: {
          _id: { type: "string", example: "65e23910f1a2b3c4d5e6f7a8" },
          name: { type: "string", example: "checkout-api" },
          description: { type: "string", example: "Core checkout service" },
          user: { type: "string", example: "65e23910f1a2b3c4d5e6f701" },
          workspace: { type: "string", example: "65e23910f1a2b3c4d5e6f702" },
          sourceType: { type: "string", enum: ["package_json", "github_repo"], example: "github_repo" },
          repositoryUrl: { type: "string", example: "https://github.com/acme/checkout-api" },
          status: { type: "string", enum: ["pending", "analyzing", "completed", "failed"], example: "completed" },
          latestScan: { type: "string", example: "65e23910f1a2b3c4d5e6f7b9" },
          lastScannedAt: { type: "string", format: "date-time" },
          summary: { $ref: "#/components/schemas/RiskSummary" },
          isArchived: { type: "boolean", example: false },
          source: { type: "string", enum: ["GitHub", "package.json"], example: "GitHub" },
          detail: { type: "string", example: "acme/checkout-api" },
          deps: { type: "integer", example: 18 },
          high: { type: "integer", example: 2 },
          medium: { type: "integer", example: 4 },
          low: { type: "integer", example: 12 },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      ScanLogEntry: {
        type: "object",
        properties: {
          timestamp: { type: "string", format: "date-time" },
          stage: { type: "string", example: "security" },
          level: { type: "string", enum: ["info", "warn", "error"], example: "info" },
          message: { type: "string", example: "Security sweep stage completed" },
          meta: { type: "object", additionalProperties: true },
        },
      },
      Scan: {
        type: "object",
        properties: {
          _id: { type: "string", example: "65e23910f1a2b3c4d5e6f7b9" },
          project: { type: "string", example: "65e23910f1a2b3c4d5e6f7a8" },
          workspace: { type: "string" },
          triggeredBy: { type: "string" },
          scanNumber: { type: "integer", example: 1 },
          status: { type: "string", enum: ["queued", "processing", "completed", "failed"], example: "completed" },
          sourceType: { type: "string", enum: ["package_json", "github_repo"] },
          repositoryUrl: { type: "string" },
          startedAt: { type: "string", format: "date-time" },
          completedAt: { type: "string", format: "date-time" },
          durationMs: { type: "integer", example: 1420 },
          summary: { $ref: "#/components/schemas/RiskSummary" },
          verdict: { type: "string", enum: ["ready", "review", "blocked"], example: "review" },
          overallScore: { type: "number", example: 78 },
          sourcesUnavailable: { type: "array", items: { type: "string" } },
          ruleVersion: { type: "string", example: "2026.11.1" },
          bypassCache: { type: "boolean", example: false },
          cacheStats: {
            type: "object",
            properties: {
              hits: { type: "integer", example: 8 },
              misses: { type: "integer", example: 4 },
            },
          },
          errorMessage: { type: "string" },
          logs: { type: "array", items: { $ref: "#/components/schemas/ScanLogEntry" } },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      RiskReport: {
        type: "object",
        properties: {
          _id: { type: "string" },
          scan: { type: "string" },
          dependency: { type: "string" },
          project: { type: "string" },
          workspace: { type: "string" },
          packageName: { type: "string", example: "lodash" },
          version: { type: "string", example: "4.17.15" },
          riskLevel: { type: "string", enum: ["low", "medium", "high"], example: "high" },
          riskScore: { type: "number", minimum: 0, maximum: 100, example: 80 },
          reasons: { type: "array", items: { type: "string" } },
          signals: {
            type: "object",
            properties: {
              lastCommit: { type: "string" },
              openIssues: { type: "number" },
              lastRelease: { type: "string" },
              weeklyDownloads: { type: "number" },
              deprecated: { type: "boolean" },
              libyears: { type: "number" },
              scorecard: { type: "number" },
              hasInstallScript: { type: "boolean" },
              isUnpinned: { type: "boolean" },
            },
          },
          evidence: { type: "array", items: { type: "object", additionalProperties: true } },
          replacement: {
            type: "object",
            properties: {
              name: { type: "string" },
              reason: { type: "string" },
              source: { type: "string" },
            },
          },
          suggestion: { type: "string" },
          ruleVersion: { type: "string" },
          verdict: { type: "string", enum: ["ready", "review", "blocked"] },
          isDirect: { type: "boolean" },
          dependencyType: { type: "string", example: "dependencies" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      DeploymentFinding: {
        type: "object",
        properties: {
          ruleId: { type: "string", example: "RENDER_LISTEN_HARDCODED_PORT" },
          stage: { type: "string", enum: ["ingest", "config", "code", "boot", "scoring"] },
          severity: { type: "string", enum: ["blocker", "warning", "info"] },
          confidence: { type: "string", enum: ["confirmed", "likely", "advisory"] },
          file: { type: "string", example: "server.js" },
          line: { type: "integer", example: 12 },
          snippet: { type: "string" },
          platform: { type: "string", example: "render" },
          message: { type: "string" },
          fix: {
            type: "object",
            nullable: true,
            properties: {
              description: { type: "string" },
              patch: { type: "string" },
            },
          },
        },
      },
      DeploymentFixPlan: {
        type: "object",
        nullable: true,
        properties: {
          summary: { type: "string" },
          files: {
            type: "array",
            items: {
              type: "object",
              properties: {
                file: { type: "string" },
                patches: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      ruleId: { type: "string" },
                      description: { type: "string" },
                      patch: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      DeploymentScan: {
        type: "object",
        properties: {
          _id: { type: "string" },
          projectId: { type: "string" },
          triggeredBy: { type: "string" },
          status: { type: "string", enum: ["queued", "processing", "completed", "failed"] },
          target: { type: "string", example: "render" },
          commitSha: { type: "string" },
          appShape: { type: "string", example: "backend-api" },
          packageManager: { type: "string", example: "npm" },
          score: { type: "number", nullable: true, example: 85 },
          verdict: {
            type: "string",
            nullable: true,
            enum: ["ready", "needs-fixes", "will-fail"],
          },
          coverage: { type: "number", example: 100 },
          findings: { type: "array", items: { $ref: "#/components/schemas/DeploymentFinding" } },
          fixPlan: { $ref: "#/components/schemas/DeploymentFixPlan" },
          logs: { type: "array", items: { $ref: "#/components/schemas/ScanLogEntry" } },
          errorMessage: { type: "string", nullable: true },
          startedAt: { type: "string", format: "date-time", nullable: true },
          completedAt: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      SystemStats: {
        type: "object",
        properties: {
          totalUsers: { type: "integer", example: 14 },
          totalTeams: { type: "integer", example: 3 },
          totalProjects: { type: "integer", example: 22 },
          totalScans: { type: "integer", example: 57 },
          highRiskCount: { type: "integer", example: 9 },
          verdictCounts: {
            type: "object",
            properties: {
              ready: { type: "integer", example: 30 },
              review: { type: "integer", example: 18 },
              blocked: { type: "integer", example: 9 },
            },
          },
          cacheStats: {
            type: "object",
            properties: {
              hits: { type: "integer", example: 120 },
              misses: { type: "integer", example: 45 },
              hitRate: { type: "integer", example: 73 },
              activeEntries: { type: "integer", example: 42 },
              totalEntries: { type: "integer", example: 45 },
            },
          },
        },
      },
    },
  },
  paths: {
    "/api/health": {
      get: {
        tags: ["Health"],
        summary: "Check API and MongoDB connectivity",
        description: "Checks Mongoose readyState and runs an admin ping against MongoDB. Also mounted at /health.",
        responses: {
          200: {
            description: "API and database are connected",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/HealthResponse" },
                example: { status: "ok", database: "connected" },
              },
            },
          },
          503: {
            description: "Database is disconnected or unreachable",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/HealthResponse" },
                example: { status: "degraded", database: "disconnected" },
              },
            },
          },
        },
      },
    },
    "/api/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new user account",
        description:
          "Creates a Developer user, hashes password with bcrypt, provisions a personal workspace, and sets the httpOnly `token` cookie. Rate-limited (20 req / 15 min per IP).",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "email", "password"],
                properties: {
                  name: { type: "string", example: "Alex Mercer" },
                  email: { type: "string", format: "email", example: "alex@example.com" },
                  password: { type: "string", format: "password", example: "Password123!" },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "User created and token cookie set",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/User" } },
            },
          },
          400: {
            description: "Missing fields, invalid email, or email already registered",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
          },
          429: {
            description: "Too many authentication attempts",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
          },
          503: { description: "Database unavailable" },
        },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Log in with email and password",
        description:
          "Verifies credentials, updates `lastLoginAt`, and sets the httpOnly `token` cookie (7-day expiry). Rate-limited (20 req / 15 min per IP).",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email", example: "alex@example.com" },
                  password: { type: "string", format: "password", example: "Password123!" },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Authenticated user and token cookie set",
            content: { "application/json": { schema: { $ref: "#/components/schemas/User" } } },
          },
          401: {
            description: "Invalid email or password",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
          },
          429: { description: "Too many authentication attempts" },
          503: { description: "Database unavailable" },
        },
      },
    },
    "/api/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Log out and clear the auth cookie",
        description: "Clears the httpOnly `token` cookie. Works even if MongoDB is temporarily unavailable.",
        responses: {
          200: {
            description: "Logged out successfully",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { message: { type: "string", example: "Logged out successfully" } },
                },
              },
            },
          },
        },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get the currently authenticated user",
        description: "Returns the logged-in user profile and `hasGithubToken` status without exposing password hashes or tokens.",
        security: [{ cookieAuth: [] }],
        responses: {
          200: {
            description: "Authenticated user profile",
            content: { "application/json": { schema: { $ref: "#/components/schemas/User" } } },
          },
          401: {
            description: "Missing, invalid, or expired JWT cookie",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
          },
          503: { description: "Database unavailable" },
        },
      },
    },
    "/api/auth/summary": {
      get: {
        tags: ["Auth"],
        summary: "Get account and workspace usage summary",
        description: "Returns project count, total scans, monthly scan usage against the 25-scan limit, and risks resolved.",
        security: [{ cookieAuth: [] }],
        responses: {
          200: {
            description: "Live user summary metrics",
            content: { "application/json": { schema: { $ref: "#/components/schemas/UserSummary" } } },
          },
          401: { description: "Unauthorized" },
          503: { description: "Database unavailable" },
        },
      },
    },
    "/api/auth/profile": {
      patch: {
        tags: ["Auth"],
        summary: "Update profile fields or personal GitHub PAT",
        description:
          "Updates `name`, `timezone`, and/or personal `githubToken`. Pass a non-empty token string to save/update (stored AES-256-GCM encrypted), or pass `null` or `\"\"` to remove the saved token. Never returns the raw token.",
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string", example: "Alex Mercer" },
                  timezone: { type: "string", example: "America/New_York" },
                  githubToken: {
                    type: "string",
                    nullable: true,
                    description: "GitHub Personal Access Token to save, or null/empty string to remove",
                    example: "ghp_exampleTokenValue1234567890",
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Updated user profile with `hasGithubToken` boolean",
            content: { "application/json": { schema: { $ref: "#/components/schemas/User" } } },
          },
          400: {
            description: "No valid profile fields provided or invalid GitHub token format",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
          },
          401: { description: "Unauthorized" },
          503: { description: "Database unavailable" },
        },
      },
    },
    "/api/projects": {
      get: {
        tags: ["Projects"],
        summary: "List accessible projects",
        description: "Returns non-archived projects owned by the user or belonging to workspaces where the user is an active member (or all projects for Super Admins).",
        security: [{ cookieAuth: [] }],
        responses: {
          200: {
            description: "Array of projects",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Project" } },
              },
            },
          },
          401: { description: "Unauthorized" },
          503: { description: "Database unavailable" },
        },
      },
      post: {
        tags: ["Projects"],
        summary: "Create a new project",
        description: "Creates a project from a GitHub repository URL (`github`/`github_repo`) or uploaded manifest (`upload`/`package_json`). Defaults to the user's personal workspace.",
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "sourceType"],
                properties: {
                  name: { type: "string", example: "checkout-api" },
                  description: { type: "string", example: "Backend API service" },
                  sourceType: { type: "string", enum: ["github", "github_repo", "upload", "package_json"], example: "github_repo" },
                  repositoryUrl: { type: "string", example: "https://github.com/acme/checkout-api" },
                  workspaceId: { type: "string" },
                  packageJson: { type: "object", additionalProperties: true },
                  packageLockJson: { type: "object", additionalProperties: true },
                  bypassCache: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Project created",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Project" } } },
          },
          400: { description: "Validation error or invalid GitHub repository URL" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden for target workspace" },
          409: { description: "Duplicate project name inside workspace" },
          503: { description: "Database unavailable" },
        },
      },
    },
    "/api/projects/{projectId}": {
      get: {
        tags: ["Projects"],
        summary: "Get a single project by ID",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        responses: {
          200: {
            description: "Project details",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Project" } } },
          },
          400: { description: "Invalid projectId" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
        },
      },
      patch: {
        tags: ["Projects"],
        summary: "Update project name or linked GitHub repository URL",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  description: { type: "string" },
                  repositoryUrl: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Updated project",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Project" } } },
          },
          400: { description: "Validation error or invalid GitHub URL" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
        },
      },
      delete: {
        tags: ["Projects"],
        summary: "Delete a project and its scan history",
        description: "Permanently deletes the project along with its associated Scan, Dependency, and RiskReport documents.",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        responses: {
          200: {
            description: "Project deleted successfully",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { message: { type: "string", example: "Project deleted successfully" } },
                },
              },
            },
          },
          400: { description: "Invalid projectId" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
        },
      },
    },
    "/api/projects/{projectId}/analyze": {
      post: {
        tags: ["Scans"],
        summary: "Trigger a 4-stage dependency risk scan",
        description:
          "Queues a dependency scan and executes the 4-stage analyzer asynchronously in the background (using the user's personal GitHub PAT if configured, falling back to server GITHUB_TOKEN). Rate-limited to 15 scans / 15 min per user.",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  sourceType: { type: "string", enum: ["github", "github_repo", "upload", "package_json"] },
                  repositoryUrl: { type: "string", example: "https://github.com/acme/checkout-api" },
                  packageJson: { type: "object", additionalProperties: true },
                  packageLockJson: { type: "object", additionalProperties: true },
                  bypassCache: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Scan queued for background execution",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Scan" } } },
          },
          400: { description: "Invalid projectId or oversized package payload" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
          429: { description: "Scan rate limit exceeded" },
        },
      },
    },
    "/api/projects/{projectId}/scans": {
      post: {
        tags: ["Scans"],
        summary: "Trigger a dependency risk scan (alias for /analyze)",
        description: "Creates a queued Scan and starts the 4-stage dependency analyzer in the background.",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  sourceType: { type: "string", enum: ["github", "github_repo", "upload", "package_json"] },
                  repositoryUrl: { type: "string" },
                  packageJson: { type: "object", additionalProperties: true },
                  packageLockJson: { type: "object", additionalProperties: true },
                  bypassCache: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Scan queued",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Scan" } } },
          },
          400: { description: "Invalid request" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          429: { description: "Scan rate limit exceeded" },
        },
      },
      get: {
        tags: ["Scans"],
        summary: "List dependency scans for a project",
        security: [{ cookieAuth: [] }],
        parameters: [
          { $ref: "#/components/parameters/ProjectIdParam" },
          { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 200 } },
          { name: "skip", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: {
          200: {
            description: "Project scan history newest first",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Scan" } },
              },
            },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
        },
      },
    },
    "/api/scans/{scanId}": {
      get: {
        tags: ["Scans"],
        summary: "Get a dependency scan by ID (polling)",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ScanIdParam" }],
        responses: {
          200: {
            description: "Scan status, summary, and logs",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Scan" } } },
          },
          400: { description: "Invalid scanId" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Scan not found" },
        },
      },
    },
    "/api/projects/{projectId}/report": {
      get: {
        tags: ["Scans"],
        summary: "Get latest completed risk report for a project",
        description: "Returns RiskReport records from the newest completed dependency scan, ordered by highest risk score.",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        responses: {
          200: {
            description: "Array of RiskReport items (empty array if no completed scan exists)",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/RiskReport" } },
              },
            },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
        },
      },
    },
    "/api/projects/{projectId}/deployment-scan": {
      post: {
        tags: ["Deployment Scans"],
        summary: "Trigger a 5-stage deployment readiness scan",
        description:
          "Queues a DeploymentScan and executes the 5-stage static deployment error pipeline (ingest, config, AST code traps, boot simulation, gated scoring & unified diff fix plan) in the background.",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  target: { type: "string", enum: ["auto", "render", "vercel", "docker"], default: "auto" },
                  files: {
                    type: "object",
                    additionalProperties: { type: "string" },
                    description: "Optional inline file map for static analysis",
                  },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Deployment scan queued",
            content: { "application/json": { schema: { $ref: "#/components/schemas/DeploymentScan" } } },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
          429: { description: "Scan rate limit exceeded" },
        },
      },
    },
    "/api/deployment-scans/{scanId}": {
      get: {
        tags: ["Deployment Scans"],
        summary: "Get a deployment scan by ID (polling)",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ScanIdParam" }],
        responses: {
          200: {
            description: "DeploymentScan status, findings, fixPlan, and trace logs",
            content: { "application/json": { schema: { $ref: "#/components/schemas/DeploymentScan" } } },
          },
          400: { description: "Invalid scanId" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Deployment scan not found" },
        },
      },
    },
    "/api/projects/{projectId}/deployment-report": {
      get: {
        tags: ["Deployment Scans"],
        summary: "Get latest completed deployment report for a project",
        security: [{ cookieAuth: [] }],
        parameters: [{ $ref: "#/components/parameters/ProjectIdParam" }],
        responses: {
          200: {
            description: "Latest completed DeploymentScan, or null if none completed",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/DeploymentScan" },
              },
            },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden" },
          404: { description: "Project not found" },
        },
      },
    },
    "/api/admin/stats": {
      get: {
        tags: ["Admin"],
        summary: "Get global platform statistics",
        description: "Super Admin only (`role === \"admin\"`).",
        security: [{ cookieAuth: [] }],
        responses: {
          200: {
            description: "Platform-wide aggregate counts",
            content: { "application/json": { schema: { $ref: "#/components/schemas/SystemStats" } } },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden. Admin privileges required." },
        },
      },
    },
    "/api/admin/users": {
      get: {
        tags: ["Admin"],
        summary: "List all registered users",
        description: "Super Admin only. Never exposes password hashes or GitHub PATs.",
        security: [{ cookieAuth: [] }],
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer", default: 100, maximum: 500 } },
          { name: "skip", in: "query", schema: { type: "integer", default: 0 } },
        ],
        responses: {
          200: {
            description: "Array of users",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/User" } },
              },
            },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden. Admin privileges required." },
        },
      },
    },
    "/api/admin/users/{userId}/role": {
      patch: {
        tags: ["Admin"],
        summary: "Update a user's platform role",
        description: "Super Admin only (`role === \"admin\"`). Allows promoting or demoting between `user` and `admin`.",
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: "userId",
            in: "path",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["role"],
                properties: {
                  role: { type: "string", enum: ["user", "admin"] },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Updated user",
            content: { "application/json": { schema: { $ref: "#/components/schemas/User" } } },
          },
          400: { description: "Invalid userId, invalid role, or self-demotion" },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden. Admin privileges required." },
          404: { description: "User not found" },
        },
      },
    },
    "/api/admin/cache": {
      delete: {
        tags: ["Admin"],
        summary: "Clear all PackageCache entries",
        description: "Super Admin only. Purges cached npm/deps.dev enrichment records.",
        security: [{ cookieAuth: [] }],
        responses: {
          200: {
            description: "Cache purged",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    message: { type: "string", example: "Package cache cleared" },
                    deletedCount: { type: "integer", example: 24 },
                  },
                },
              },
            },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden. Admin privileges required." },
        },
      },
    },
    "/api/admin/projects": {
      get: {
        tags: ["Admin"],
        summary: "List all projects across all workspaces",
        description: "Super Admin only.",
        security: [{ cookieAuth: [] }],
        responses: {
          200: {
            description: "Array of all projects with populated workspace and owner details",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Project" } },
              },
            },
          },
          401: { description: "Unauthorized" },
          403: { description: "Forbidden. Admin privileges required." },
        },
      },
    },
  },
}

export default swaggerSpec

