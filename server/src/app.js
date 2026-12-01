import express from "express"
import helmet from "helmet"
import cors from "cors"
import cookieParser from "cookie-parser"
import swaggerUi from "swagger-ui-express"
import { env, isProduction } from "./config/env.js"
import { swaggerSpec } from "./config/swagger.js"
import healthRoutes from "./routes/health.routes.js"
import authRoutes from "./routes/auth.routes.js"
import projectRoutes from "./routes/project.routes.js"
import scanRoutes from "./routes/scan.routes.js"
import deploymentRoutes from "./routes/deployment.routes.js"
import adminRoutes from "./routes/admin.routes.js"
import { errorHandler, requireDatabase } from "./middleware/database.js"
import { authLimiter } from "./middleware/security.js"

export function createApp() {
  const app = express()

  // Trust proxy for secure cookies and rate limiting behind reverse proxies (Render / Cloudflare)
  app.set("trust proxy", 1)

  // 1. CORS: Must be configured BEFORE helmet and all routes
  const allowedOrigins = [
    process.env.CLIENT_ORIGIN,
    process.env.CLIENT_URL,
    env.clientUrl,
    "https://driftlogg-gold.vercel.app",
    "http://localhost:8443",
    "http://localhost:5173",
  ]
    .filter(Boolean)
    .flatMap((url) => (typeof url === "string" ? url.split(",") : []))
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean)

  const corsOptions = {
    origin(origin, callback) {
      if (!origin) return callback(null, true)
      const cleanOrigin = origin.replace(/\/+$/, "")
      if (
        allowedOrigins.includes(cleanOrigin) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(cleanOrigin)
      ) {
        return callback(null, true)
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`))
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }

  app.use(cors(corsOptions))
  app.options("/{*path}", cors(corsOptions))

  // 2. Helmet for HTTP security headers (cross-origin resource policy enabled)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  )

  // 3. Body and cookie parsers
  app.use(express.json({ limit: "1mb" }))
  app.use(cookieParser())

  // 3. Security rate limiters for auth
  app.use("/api/auth/login", authLimiter)
  app.use("/api/auth/register", authLimiter)

  // 4. Base routes
  app.use("/health", healthRoutes)
  app.use("/api/health", healthRoutes)
  app.use("/api/auth", authRoutes)

  // 4a. Swagger / OpenAPI UI (adjust CSP solely for /api-docs so Swagger UI assets work)
  const defaultCspDirectives = helmet.contentSecurityPolicy.getDefaultDirectives()
  app.use(
    "/api-docs",
    helmet.contentSecurityPolicy({
      directives: {
        ...defaultCspDirectives,
        "script-src": ["'self'", "'unsafe-inline'"],
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": ["'self'", "data:", "https:"],
        ...(isProduction() ? {} : { "upgrade-insecure-requests": null }),
      },
    }),
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      customSiteTitle: "DriftLogg API Documentation",
    }),
  )

  // 5. Database-dependent feature routes (projects, scans, admin)
  // Protected with requireDatabase so they return a clean 503 if MongoDB is down.
  app.use("/api", requireDatabase)
  app.use("/api/projects", projectRoutes)
  app.use("/api", scanRoutes)
  app.use("/api", deploymentRoutes)
  app.use("/api/admin", adminRoutes)

  app.use("/api", (_req, res) =>
    res.status(404).json({ message: "Route not found" }),
  )
  app.use(errorHandler)
  return app
}
