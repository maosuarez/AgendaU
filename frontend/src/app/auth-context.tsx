"use client"

import type React from "react"
import { createContext, useContext, useState, useEffect } from "react"
import { getApiUrl } from "@/lib/api-client"

interface User {
  id: string
  email: string
  name: string
  role: "creator" | "viewer"
  bio?: string
}

interface AuthContextType {
  user: User | null
  isLoading: boolean
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string, name: string) => Promise<void>
  logout: () => void
  updateProfile: (data: Partial<User>) => Promise<void>
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>
  deleteAccount: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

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
  
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- session check on mount; also ends loading immediately when there is no token (nothing external to wait for)
    checkAuth()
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
    if (!response.ok) throw new Error("Login failed");

    const data = await response.json();
    localStorage.setItem("authToken", data.access_token); // FastAPI usually returns 'access_token'
    setUser(data.user); // If your backend returns user info

    // Key call: forces real update of global state
    await checkAuth()
  };


  const signup = async (email: string, password: string, name: string) => {
    const response = await fetch(getApiUrl("/auth/signup"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name }),
    })
    if (!response.ok) throw new Error("Signup failed")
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
    if (!response.ok) throw new Error("Update failed")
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
      body: JSON.stringify({ oldPassword, newPassword }),
    })
    if (!response.ok) throw new Error("Password change failed")
  }

  const deleteAccount = async () => {
    const response = await fetch(getApiUrl("/auth/profile"), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${localStorage.getItem("authToken")}` },
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.detail || "Delete failed")
    }
    localStorage.removeItem("authToken")
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{ user, isLoading, login, signup, logout, updateProfile, changePassword, deleteAccount }}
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
