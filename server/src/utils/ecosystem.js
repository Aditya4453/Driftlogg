/**
 * Shared ecosystem detection helper for identifying unsupported languages
 * (Python, Go, Java, Rust) and returning structured "Coming Soon" metadata.
 */

export const UNSUPPORTED_ECOSYSTEMS = [
  {
    ecosystem: "Python",
    manifests: ["requirements.txt", "pyproject.toml", "pipfile", "setup.py"],
  },
  {
    ecosystem: "Go",
    manifests: ["go.mod"],
  },
  {
    ecosystem: "Java",
    manifests: ["pom.xml", "build.gradle", "build.gradle.kts"],
  },
  {
    ecosystem: "Rust",
    manifests: ["cargo.toml"],
  },
]

/**
 * Inspects a Git tree (array of `{ path }` or strings) for non-Node ecosystems.
 * Returns structured "Coming Soon" status object if Python, Go, Java, or Rust
 * is detected, or null otherwise.
 *
 * @param {Array<{ path?: string } | string>} treeEntries
 * @returns {{
 *   status: "coming_soon",
 *   label: "Coming Soon",
 *   supported: false,
 *   ecosystem: string,
 *   manifest: string,
 *   message: string,
 * } | null}
 */
export function detectUnsupportedEcosystem(treeEntries = []) {
  if (!Array.isArray(treeEntries) || treeEntries.length === 0) return null

  const paths = treeEntries
    .map((entry) => (typeof entry === "string" ? entry : entry?.path))
    .filter((p) => typeof p === "string" && p.length > 0)

  for (const rule of UNSUPPORTED_ECOSYSTEMS) {
    for (const filePath of paths) {
      if (
        filePath.includes("node_modules/") ||
        filePath.includes("vendor/") ||
        filePath.includes("target/") ||
        filePath.includes(".venv/")
      ) {
        continue
      }
      const base = filePath.split("/").pop().toLowerCase()
      if (rule.manifests.includes(base)) {
        return {
          status: "coming_soon",
          label: "Coming Soon",
          supported: false,
          ecosystem: rule.ecosystem,
          manifest: filePath,
          message: `${rule.ecosystem} repository analysis (${filePath}) is Coming Soon. DriftLogg currently supports Node.js / JavaScript (package.json) repositories.`,
        }
      }
    }
  }

  return null
}

