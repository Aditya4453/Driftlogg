import apiClient from "./apiClient"

import type { User, Project } from "../types"

export interface SystemStats {
  totalUsers: number

  totalTeams?: number

  totalProjects: number

  totalScans: number

  highRiskCount: number

  verdictCounts?: {
    ready: number
    review: number
    blocked: number
  }

  cacheStats?: {
    hits: number
    misses: number
    hitRate: number
    activeEntries: number
    totalEntries: number
  }
}

export const adminService = {
  async getSystemStats(): Promise<SystemStats> {
    const response = await apiClient.get<SystemStats>("/admin/stats")

    return (
      response.data || {
        totalUsers: 0,
        totalProjects: 0,
        totalScans: 0,
        highRiskCount: 0,
      }
    )
  },

  async getAllUsers(): Promise<User[]> {
    const response = await apiClient.get<User[]>("/admin/users")

    return response.data || []
  },

  async updateUserRole(
    userId: string,
    role: "user" | "admin",
  ): Promise<User> {
    const response = await apiClient.patch<User>(
      `/admin/users/${userId}/role`,
      { role },
    )

    return response.data
  },

  async getAllProjects(): Promise<Project[]> {
    const response = await apiClient.get<Project[]>("/admin/projects")

    return response.data || []
  },

  async clearPackageCache(): Promise<{
    message: string
    deletedCount: number
  }> {
    const response = await apiClient.delete<{
      message: string
      deletedCount: number
    }>("/admin/cache")

    return response.data
  },
}

export default adminService
