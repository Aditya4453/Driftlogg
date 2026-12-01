import axios, { AxiosError } from "axios"

export const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost:5000/api"

export const RATE_LIMIT_EVENT = "driftlogg:rate-limit"

export interface RateLimitEventDetail {
  status: number
  message: string
  retryAfter?: string
}

export interface ApiErrorResponse {
  message?: string

  error?: string
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,

  headers: {
    "Content-Type": "application/json",
  },

  withCredentials: true,

  timeout: 10000,
})

// Enforce withCredentials: true on every request

apiClient.interceptors.request.use((config) => {
  config.withCredentials = true

  return config
})

apiClient.interceptors.response.use(
  (response) => response,

  (error: AxiosError<ApiErrorResponse>) => {
    let message = "An unexpected error occurred"

    if (error.response?.data?.message) {
      message = error.response.data.message
    } else if (error.response?.data?.error) {
      message = error.response.data.error
    } else if (error.message) {
      message = error.message
    }

    if (error.response?.status === 429 && typeof window !== "undefined") {
      const retryAfterHeader = error.response.headers?.["retry-after"]
      window.dispatchEvent(
        new CustomEvent<RateLimitEventDetail>(RATE_LIMIT_EVENT, {
          detail: {
            status: 429,
            message,
            retryAfter:
              typeof retryAfterHeader === "string"
                ? retryAfterHeader
                : undefined,
          },
        }),
      )
    }

    const normalizedError = new Error(message)
    ;(normalizedError as any).status = error.response?.status
    ;(normalizedError as any).code = error.code
    ;(normalizedError as any).response = error.response

    return Promise.reject(normalizedError)
  },
)

export default apiClient
