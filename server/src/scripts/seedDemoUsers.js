import path from "node:path"
import { fileURLToPath } from "node:url"
import mongoose from "mongoose"
import {
  connectDatabase,
  connectionHint,
  disconnectDatabase,
} from "../config/db.js"
import { User, Workspace } from "../models/index.js"
import { registerUser } from "../services/user.service.js"
import { createWorkspace } from "../services/workspace.service.js"

export const DEMO_ACCOUNTS = [
  {
    name: "DriftLogg Admin",
    email: "admin@driftlogg.dev",
    password: process.env.DEMO_ADMIN_PASSWORD || "Admin@1234",
    role: "admin",
  },
  {
    name: "DriftLogg User",
    email: "user@driftlogg.dev",
    password: process.env.DEMO_USER_PASSWORD || "User@1234",
    role: "user",
  },
]

/**
 * Idempotently ensures the two RBAC evaluation accounts (admin & user) exist
 * with their expected roles and personal workspaces. Never prints credentials.
 */
export async function ensureDemoUsers({ accounts = DEMO_ACCOUNTS } = {}) {
  const results = []

  for (const account of accounts) {
    const email = account.email.trim().toLowerCase()
    let user = await User.findOne({ email })
    let created = false

    if (!user) {
      user = await registerUser({
        name: account.name,
        email,
        password: account.password,
      })
      created = true
    }

    let updated = false
    if (user.role !== account.role) {
      user.role = account.role
      updated = true
    }
    if (user.isActive === false) {
      user.isActive = true
      updated = true
    }
    if (updated) {
      await user.save()
    }

    const hasPersonalWorkspace = await Workspace.exists({
      owner: user._id,
      isPersonal: true,
    })
    if (!hasPersonalWorkspace) {
      await createWorkspace({
        name: `${user.name}'s workspace`,
        ownerId: user._id,
        isPersonal: true,
      })
    }

    results.push({
      email,
      role: user.role,
      status: created ? "created" : updated ? "updated" : "verified",
    })
  }

  return results
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  try {
    await connectDatabase()
    const summary = await ensureDemoUsers()
    for (const item of summary) {
      console.log(`[seed] ${item.email} (${item.role}): ${item.status}`)
    }
  } catch (error) {
    console.error(`[seed] Demo user seeding failed: ${error.message}`)
    console.error(`[seed] Hint: ${connectionHint(error)}`)
    process.exitCode = 1
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await disconnectDatabase()
    }
  }
}

