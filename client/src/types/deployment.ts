export type DeploymentSeverity = "blocker" | "warning" | "info"
export type DeploymentConfidence = "confirmed" | "likely" | "advisory"
export type DeploymentVerdict = "ready" | "needs-fixes" | "will-fail"
export type DeploymentStatus = "queued" | "processing" | "completed" | "failed"

export interface DeploymentFindingFix {
  description: string
  patch: string
}

export interface DeploymentFinding {
  ruleId: string
  stage: "ingest" | "config" | "code" | "boot" | "scoring"
  severity: DeploymentSeverity
  confidence: DeploymentConfidence
  file: string
  line: number
  snippet: string
  platform: string
  message: string
  fix: DeploymentFindingFix | null
}

export interface DeploymentFixFile {
  file: string
  patches: Array<{
    ruleId: string
    description: string
    patch: string
  }>
}

export interface DeploymentFixPlan {
  summary: string
  files: DeploymentFixFile[]
}

export interface DeploymentLog {
  timestamp: string
  stage: string
  level: "info" | "warn" | "error"
  message: string
  meta?: unknown
}

export interface Phase1File {
  path: string
  category: "manifest" | "env" | "platform" | "entrypoint"
  status: "scanned" | "missing"
  rulesChecked: string[]
}

export interface Phase2Summary {
  totalSourceFilesScanned: number
  filesWithIssues: string[]
  scannedExtensions: string[]
  scannedFileList: string[]
}

export interface InspectedFilesSummary {
  phase1Files: Phase1File[]
  phase2Summary: Phase2Summary
}

export interface UnsupportedEcosystemStatus {
  status: "coming_soon"
  label: string
  supported: false
  ecosystem: string
  manifest: string
  message: string
}

export interface DeploymentScan {
  _id: string
  projectId: string
  triggeredBy?: string
  status: DeploymentStatus
  target: string
  commitSha?: string
  appShape?: string
  packageManager?: string
  score?: number | null
  verdict?: DeploymentVerdict | null
  coverage?: number
  findings: DeploymentFinding[]
  fixPlan?: DeploymentFixPlan | null
  inspectedFiles?: InspectedFilesSummary | null
  unsupportedEcosystem?: UnsupportedEcosystemStatus | null
  logs: DeploymentLog[]
  errorMessage?: string | null
  startedAt?: string | null
  completedAt?: string | null
  createdAt: string
  updatedAt: string
}
