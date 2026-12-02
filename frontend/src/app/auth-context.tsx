"use client"

import type React from "react"
import { createContext, useContext, useState, useEffect } from "react"
import { apiErrorMessage, getApiUrl } from "@/lib/api-client"

interface User {
  id: string
  email: string
  name: string
  role: "creator" | "viewer"
  bio?: string
  /** True right after logging in with the seeded local admin's default password */
  must_change_password?: boolean
}

interface AuthContextType {
  user: User | null
  isLoading: boolean
  /** True in local Docker no-auth mode: no login, every request acts as the local creator */
  authDisabled: boolean
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string, name: string, bio?: string) => Promise<void>
  logout: () => void
  updateProfile: (data: Partial<User>) => Promise<void>
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>
  deleteAccount: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [authDisabled, setAuthDisabled] = useState(false)

  const checkAuth = async () => {
    if (!localStorage.getItem("authToken")) {
      setIsLoading(false)
      return
    }
    try {
      const response = await fetch(getApiUrl("/auth/profile"), {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
      })
      if (response.ok) {
        const userData = await response.json()
        setUser(userData)
      } else {
        localStorage.removeItem("authToken")
      }
    } catch (error) {
      console.error("Auth check failed:", error)
      localStorage.removeItem("authToken")
    } finally {
      setIsLoading(false)
    }
  }
  
  // Asks the backend whether auth is disabled; any failure means normal (auth enabled) mode.
  const fetchAuthDisabled = async (): Promise<boolean> => {
    try {
      const response = await fetch(getApiUrl("/auth/mode"))
      if (!response.ok) return false
      const data = await response.json()
      return data.auth_disabled === true
    } catch {
      return false
    }
  }

  // No-auth mode: the backend resolves every request to the local creator, so no token is sent.
  const loadLocalUser = async () => {
    try {
      const response = await fetch(getApiUrl("/auth/profile"))
      if (response.ok) setUser(await response.json())
    } catch (error) {
      console.error("Local profile load failed:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const initialize = async () => {
    if (await fetchAuthDisabled()) {
      setAuthDisabled(true)
      await loadLocalUser()
    } else {
      await checkAuth()
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- session/mode check on mount; setState only runs after the awaited request
    initialize()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const login = async (email: string, password: string) => {
    const response = await fetch(getApiUrl("/auth/login"), {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        grant_type: "password",
        username: email,
        password: password
      }).toString()
    });
    if (!response.ok) {
      throw new Error(await apiErrorMessage(response, "Couldn't log you in. Try again.", {
        // Same message whether the email is unknown or the password is wrong,
        // so the login form can't be used to discover registered emails.
        401: "Incorrect email or password.",
      }))
    }

    const data = await response.json();
    localStorage.setItem("authToken", data.access_token); // FastAPI usually returns 'access_token'

    // Load the profile (it also reports must_change_password for the default local admin)
    await checkAuth()
  };


  const signup = async (email: string, password: string, name: string, bio?: string) => {
    const response = await fetch(getApiUrl("/auth/signup"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name, ...(bio ? { bio } : {}) }),
    })
    if (!response.ok) {
      // Surfaces the backend's message (e.g. "Email is already registered")
      throw new Error(await apiErrorMessage(response, "Couldn't create your account. Try again."))
    }
    // Backend returns ProfileResponse (201) — no token. Login to get one.
    await login(email, password)
  }

  const logout = () => {
    localStorage.removeItem("authToken")
    setUser(null)
  }

  const updateProfile = async (data: Partial<User>) => {
    const response = await fetch(getApiUrl("/auth/profile"), {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("authToken")}`,
      },
      body: JSON.stringify(data),
    })
    if (!response.ok) {
      throw new Error(await apiErrorMessage(response, "Couldn't update your profile."))
    }
    const updated = await response.json()
    setUser(updated)
  }

  const changePassword = async (oldPassword: string, newPassword: string) => {
    const response = await fetch(getApiUrl("/auth/profile/password"), {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("authToken")}`,
      },
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
    })
    if (!response.ok) {
      throw new Error(await apiErrorMessage(response, "Couldn't change your password."))
    }
  }

  const deleteAccount = async () => {
    const response = await fetch(getApiUrl("/auth/profile"), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    })
    if (!response.ok) {
      throw new Error(await apiErrorMessage(response, "Couldn't delete your account."))
    }
    localStorage.removeItem("authToken")
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{ user, isLoading, authDisabled, login, signup, logout, updateProfile, changePassword, deleteAccount }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error("useAuth must be used within AuthProvider")
  return context
}
