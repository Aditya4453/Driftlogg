/**
 * Deployment Error Pipeline - Report & Inspection Stage
 *
 * Compiles a structured breakdown of Phase 1 configuration/entrypoint files
 * and Phase 2 full codebase AST source file coverage.
 */

const SOURCE_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
])

/**
 * Builds the structured inspectedFiles breakdown.
 *
 * @param {import("./repo-snapshot.js").RepoSnapshot} snapshot
 * @param {Array<object>} findings
 * @returns {{ phase1Files: Array<object>, phase2Summary: object }}
 */
export function buildInspectedFilesSummary(snapshot, findings = []) {
  const treePaths = new Set(
    (snapshot?.tree || [])
      .map((e) => (typeof e === "string" ? e : e?.path))
      .filter(Boolean),
  )

  const hasPath = (p) => {
    if (!p) return false
    const clean = p.replace(/^\.\//, "").replace(/^\/+/, "")
    return (
      treePaths.has(clean) ||
      (snapshot?.files && snapshot.files.has(clean))
    )
  }

  // Standard Phase 1 Candidates
  const phase1Candidates = [
    // Manifests
    {
      category: "manifest",
      path: "package.json",
      rulesChecked: [
        "CONFIG_PACKAGE_JSON_MISSING",
        "CONFIG_ENGINES_NODE_MISSING",
        "BOOT_START_SCRIPT_MISSING",
      ],
    },
    {
      category: "manifest",
      path: "package-lock.json",
      rulesChecked: ["CONFIG_PACKAGE_LOCK_MISSING", "INGEST_LOCKFILE_ABSENT"],
    },
    // Environment files
    {
      category: "env",
      path: ".env",
      rulesChecked: ["CONFIG_ENV_COMMITTED", "CONFIG_CLIENT_SECRET_LEAK"],
    },
    {
      category: "env",
      path: ".env.example",
      rulesChecked: [
        "CONFIG_MISSING_REQUIRED_VARS",
        "CONFIG_ENV_EXAMPLE_ABSENT",
      ],
    },
    // Platform configurations
    {
      category: "platform",
      path: "render.yaml",
      rulesChecked: ["BOOT_HEALTHCHECK_MISMATCH", "CONFIG_RENDER_YAML_INVALID"],
    },
    {
      category: "platform",
      path: "vercel.json",
      rulesChecked: [
        "BOOT_VERCEL_SPA_REWRITE_MISSING",
        "CONFIG_VERCEL_CONFIG_INVALID",
      ],
    },
    {
      category: "platform",
      path: "Dockerfile",
      rulesChecked: ["BOOT_DOCKERFILE_MISSING"],
    },
    {
      category: "platform",
      path: ".dockerignore",
      rulesChecked: ["BOOT_DOCKERIGNORE_MISSING"],
    },
    {
      category: "platform",
      path: ".gitignore",
      rulesChecked: ["CONFIG_GITIGNORE_MISSING", "CONFIG_ENV_COMMITTED"],
    },
    {
      category: "platform",
      path: "vite.config.ts",
      rulesChecked: ["CONFIG_BUNDLER_OUTDIR", "BOOT_CLIENT_PORT"],
    },
    // Entrypoints
    {
      category: "entrypoint",
      path: "server.js",
      rulesChecked: [
        "BOOT_ENTRY_UNRESOLVED",
        "CODE_LISTEN_PORT",
        "CODE_CORS_WILDCARD",
      ],
    },
    {
      category: "entrypoint",
      path: "index.html",
      rulesChecked: [
        "BOOT_ENTRY_UNRESOLVED",
        "BOOT_VERCEL_SPA_REWRITE_MISSING",
      ],
    },
  ]

  // Add sub-service candidates dynamically from discovered services
  if (Array.isArray(snapshot?.services)) {
    for (const s of snapshot.services) {
      if (s.rootDir && s.rootDir !== "") {
        phase1Candidates.push({
          category: "manifest",
          path: `${s.rootDir}/package.json`,
          rulesChecked: [
            "CONFIG_PACKAGE_JSON_MISSING",
            "BOOT_START_SCRIPT_MISSING",
          ],
        })
        phase1Candidates.push({
          category: "env",
          path: `${s.rootDir}/.env.example`,
          rulesChecked: ["CONFIG_MISSING_REQUIRED_VARS"],
        })
        phase1Candidates.push({
          category: "platform",
          path: `${s.rootDir}/Dockerfile`,
          rulesChecked: ["BOOT_DOCKERFILE_MISSING"],
        })
        phase1Candidates.push({
          category: "platform",
          path: `${s.rootDir}/vite.config.ts`,
          rulesChecked: ["CONFIG_BUNDLER_OUTDIR"],
        })
      }
    }
  }

  // Also include any actual manifest, env, platform config, or entrypoint file in the tree
  for (const treePath of treePaths) {
    const base = treePath.split("/").pop()
    if (
      base === "package.json" ||
      base === "package-lock.json" ||
      base === "pnpm-lock.yaml" ||
      base === "yarn.lock"
    ) {
      phase1Candidates.push({
        category: "manifest",
        path: treePath,
        rulesChecked: ["CONFIG_PACKAGE_JSON_MISSING"],
      })
    } else if (base.startsWith(".env")) {
      phase1Candidates.push({
        category: "env",
        path: treePath,
        rulesChecked: ["CONFIG_ENV_COMMITTED", "CONFIG_CLIENT_SECRET_LEAK"],
      })
    } else if (
      base === "Dockerfile" ||
      base === ".dockerignore" ||
      base === "render.yaml" ||
      base === "vercel.json" ||
      base.includes("vite.config") ||
      base.includes("next.config")
    ) {
      phase1Candidates.push({
        category: "platform",
        path: treePath,
        rulesChecked: ["CONFIG_PLATFORM_RULES"],
      })
    } else if (
      base === "server.js" ||
      base === "app.js" ||
      base === "main.tsx" ||
      base === "main.jsx" ||
      base === "index.html"
    ) {
      phase1Candidates.push({
        category: "entrypoint",
        path: treePath,
        rulesChecked: ["BOOT_ENTRY_UNRESOLVED", "CODE_LISTEN_PORT"],
      })
    }
  }

  // Deduplicate and resolve status
  const seenPaths = new Set()
  const phase1Files = []

  for (const item of phase1Candidates) {
    if (seenPaths.has(item.path)) continue
    seenPaths.add(item.path)

    const isPresent = hasPath(item.path)
    phase1Files.push({
      path: item.path,
      category: item.category,
      status: isPresent ? "scanned" : "missing",
      rulesChecked: item.rulesChecked || [],
    })
  }

  // Sort phase1Files: scanned first, then by category
  const categoryOrder = { manifest: 1, env: 2, platform: 3, entrypoint: 4 }
  phase1Files.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === "scanned" ? -1 : 1
    }
    return (categoryOrder[a.category] || 9) - (categoryOrder[b.category] || 9)
  })

  // Phase 2: Full Codebase AST Source Files
  const scannedFileList = []
  if (snapshot?.files && snapshot.files instanceof Map) {
    for (const [filePath, fileData] of snapshot.files.entries()) {
      const dotIdx = filePath.lastIndexOf(".")
      if (dotIdx !== -1) {
        const ext = filePath.slice(dotIdx).toLowerCase()
        if (SOURCE_EXTENSIONS.has(ext) && fileData.status === "ok") {
          scannedFileList.push(filePath)
        }
      }
    }
  }

  // Fallback to tree source files if filesMap had no content
  if (scannedFileList.length === 0) {
    for (const treePath of treePaths) {
      const dotIdx = treePath.lastIndexOf(".")
      if (dotIdx !== -1) {
        const ext = treePath.slice(dotIdx).toLowerCase()
        if (SOURCE_EXTENSIONS.has(ext)) {
          scannedFileList.push(treePath)
        }
      }
    }
  }

  scannedFileList.sort()

  const filesWithIssuesSet = new Set()
  for (const f of findings) {
    if (f.file && f.file !== "repo") {
      filesWithIssuesSet.add(f.file)
    }
  }
  const filesWithIssues = Array.from(filesWithIssuesSet)

  const phase2Summary = {
    totalSourceFilesScanned: scannedFileList.length,
    filesWithIssues,
    scannedExtensions: [".js", ".jsx", ".ts", ".tsx"],
    scannedFileList,
  }

  return {
    phase1Files,
    phase2Summary,
  }
}

