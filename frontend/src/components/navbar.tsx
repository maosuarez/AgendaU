"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useAuth } from "@/app/auth-context"
import { Button } from "@/components/ui/button"
import { LogoMark } from "@/components/logo"
import { Menu, X, LogOut, User, BookOpen, Settings, Users, Share2, Bookmark } from "lucide-react"

export function Navbar() {
  const { user, logout, authDisabled } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const pathname = usePathname()

  /**
   * Classes for nav items.
   * The shadcn ghost/outline variants have `hover:bg-accent hover:text-accent-foreground`
   * which twMerge resolves correctly when classes are passed afterwards (className prop).
   * We add explicit hover:text-primary in both states so the color
   * remains correct regardless of --accent value.
   */
  const navCls = (href: string) =>
    pathname === href
      ? "gap-1.5 text-sm bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary"
      : "gap-1.5 text-sm text-foreground/70 hover:bg-primary/10 hover:text-primary"

  return (
    <nav className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-14">

          {/* Logo + local mode badge */}
          <div className="flex items-center">
            <Link
              href={user ? "/dashboard" : "/"}
              className="flex items-center gap-2 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
              aria-label="AgendaU — go to home"
            >
              <LogoMark />
              <span className="font-semibold text-base text-foreground group-hover:text-primary transition-colors">
                AgendaU
              </span>
            </Link>

            {authDisabled && (
              <span
                className="ml-2 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground select-none"
                title="Authentication is disabled: this instance runs locally as a single user"
              >
                Local mode
              </span>
            )}
          </div>

          {/* Desktop menu */}
          <div className="hidden md:flex items-center gap-1">
            {user ? (
              <>
                <span className="text-sm text-muted-foreground px-2 select-none">
                  Hello, {user.name}
                </span>

                {user.role === "creator" && (
                  <Link href="/courses">
                    <Button variant="ghost" size="sm" className={navCls("/courses")}>
                      <BookOpen size={15} aria-hidden="true" />
                      Courses
                    </Button>
                  </Link>
                )}

                {user.role === "creator" && !authDisabled && (
                  <Link href="/admin/users">
                    <Button variant="ghost" size="sm" className={navCls("/admin/users")}>
                      <Users size={15} aria-hidden="true" />
                      Users
                    </Button>
                  </Link>
                )}

                <Link href="/saved-schedules">
                  <Button variant="ghost" size="sm" className={navCls("/saved-schedules")}>
                    <Bookmark size={15} aria-hidden="true" />
                    Saved
                  </Button>
                </Link>

                <Link href="/shared-schedules">
                  <Button variant="ghost" size="sm" className={navCls("/shared-schedules")}>
                    <Share2 size={15} aria-hidden="true" />
                    Shared
                  </Button>
                </Link>

                <Link href="/settings">
                  <Button variant="ghost" size="sm" className={navCls("/settings")}>
                    <Settings size={15} aria-hidden="true" />
                    Settings
                  </Button>
                </Link>

                <Link href="/profile">
                  <Button variant="ghost" size="sm" className={navCls("/profile")}>
                    <User size={15} aria-hidden="true" />
                    Profile
                  </Button>
                </Link>

                {!authDisabled && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={logout}
                    className="gap-1.5 text-sm text-destructive hover:text-destructive hover:bg-destructive/10 ml-1"
                  >
                    <LogOut size={15} aria-hidden="true" />
                    Log Out
                  </Button>
                )}
              </>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="ghost" size="sm">Log In</Button>
                </Link>
                <Link href="/signup">
                  <Button size="sm" className="ml-1">Sign Up</Button>
                </Link>
              </>
            )}
          </div>

          {/* Mobile menu button */}
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="md:hidden p-2 rounded-md text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Mobile menu */}
        {menuOpen && (
          <div
            className="md:hidden pb-3 border-t border-border pt-3 space-y-1"
            role="menu"
          >
            {user ? (
              <>
                <p className="px-3 py-1 text-sm text-muted-foreground">Hello, {user.name}</p>

                {user.role === "creator" && (
                  <Link href="/courses" onClick={() => setMenuOpen(false)}>
                    <Button variant="ghost" className={`w-full justify-start ${navCls("/courses")}`} role="menuitem">
                      <BookOpen size={15} /> Courses
                    </Button>
                  </Link>
                )}

                {user.role === "creator" && !authDisabled && (
                  <Link href="/admin/users" onClick={() => setMenuOpen(false)}>
                    <Button variant="ghost" className={`w-full justify-start ${navCls("/admin/users")}`} role="menuitem">
                      <Users size={15} /> Users
                    </Button>
                  </Link>
                )}

                <Link href="/saved-schedules" onClick={() => setMenuOpen(false)}>
                  <Button variant="ghost" className={`w-full justify-start ${navCls("/saved-schedules")}`} role="menuitem">
                    <Bookmark size={15} /> Saved
                  </Button>
                </Link>

                <Link href="/shared-schedules" onClick={() => setMenuOpen(false)}>
                  <Button variant="ghost" className={`w-full justify-start ${navCls("/shared-schedules")}`} role="menuitem">
                    <Share2 size={15} /> Shared
                  </Button>
                </Link>

                <Link href="/settings" onClick={() => setMenuOpen(false)}>
                  <Button variant="ghost" className={`w-full justify-start ${navCls("/settings")}`} role="menuitem">
                    <Settings size={15} /> Settings
                  </Button>
                </Link>

                <Link href="/profile" onClick={() => setMenuOpen(false)}>
                  <Button variant="ghost" className={`w-full justify-start ${navCls("/profile")}`} role="menuitem">
                    <User size={15} /> Profile
                  </Button>
                </Link>

                {!authDisabled && (
                  <Button
                    variant="ghost"
                    onClick={() => { logout(); setMenuOpen(false) }}
                    className="w-full justify-start gap-2 text-sm text-destructive hover:text-destructive hover:bg-destructive/10"
                    role="menuitem"
                  >
                    <LogOut size={15} /> Log Out
                  </Button>
                )}
              </>
            ) : (
              <>
                <Link href="/login" onClick={() => setMenuOpen(false)}>
                  <Button variant="ghost" className="w-full justify-start text-sm" role="menuitem">
                    Log In
                  </Button>
                </Link>
                <Link href="/signup" onClick={() => setMenuOpen(false)}>
                  <Button className="w-full text-sm" role="menuitem">
                    Sign Up
                  </Button>
                </Link>
              </>
            )}
          </div>
        )}
      </div>
    </nav>
  )
}
