import crypto from "node:crypto"
import { DEV_JWT_SECRET, isProduction } from "../config/env.js"

const ALGORITHM = "aes-256-gcm"
const IV_BYTES = 12
const ENCRYPTED_PREFIX = "enc:v1:"

/**
 * Derives a 32-byte AES-256 key from GITHUB_TOKEN_ENCRYPTION_KEY.
 * In development/test, falls back to a deterministic dev-only key if unset.
 * In production, requires GITHUB_TOKEN_ENCRYPTION_KEY to be explicitly configured.
 */
function getEncryptionKey() {
  const configured = (process.env.GITHUB_TOKEN_ENCRYPTION_KEY || "").trim()
  if (configured) {
    return crypto.createHash("sha256").update(configured, "utf8").digest()
  }

  if (isProduction()) {
    throw new Error(
      "GITHUB_TOKEN_ENCRYPTION_KEY must be set in production to encrypt GitHub tokens",
    )
  }

  const devBase =
    (process.env.JWT_SECRET || "").trim() || `${DEV_JWT_SECRET}:pat-dev-key`
  return crypto.createHash("sha256").update(devBase, "utf8").digest()
}

/**
 * Encrypts a sensitive string at rest using AES-256-GCM.
 * Format: enc:v1:<ivHex>:<authTagHex>:<ciphertextHex>
 */
export function encryptSecret(plaintext) {
  if (typeof plaintext !== "string" || !plaintext.length) {
    throw new Error("Cannot encrypt empty secret")
  }

  const key = getEncryptionKey()
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const authTag = cipher.getAuthTag()

  return `${ENCRYPTED_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`
}

/**
 * Decrypts a secret encrypted with encryptSecret().
 * Returns null if the input is empty or cannot be decrypted safely.
 */
export function decryptSecret(storedValue) {
  if (typeof storedValue !== "string" || !storedValue.startsWith(ENCRYPTED_PREFIX)) {
    return null
  }

  const parts = storedValue.slice(ENCRYPTED_PREFIX.length).split(":")
  if (parts.length !== 3) return null

  const [ivHex, authTagHex, cipherHex] = parts
  try {
    const key = getEncryptionKey()
    const iv = Buffer.from(ivHex, "hex")
    const authTag = Buffer.from(authTagHex, "hex")
    const ciphertext = Buffer.from(cipherHex, "hex")

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
    decipher.setAuthTag(authTag)

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ])
    return decrypted.toString("utf8")
  } catch {
    return null
  }
}

