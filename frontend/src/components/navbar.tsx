"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as DropdownMenu from "@radix-ui/react-dropdown-menu"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import type { LucideIcon } from "lucide-react"
import { Menu, X, LogOut, User, BookOpen, Settings, Users, Share2, Bookmark, CalendarRange, ChevronDown, Compass, GraduationCap } from "lucide-react"
import { useAuth } from "@/app/auth-context"
import { Button } from "@/components/ui/button"
import { LogoMark } from "@/components/logo"
import { cn } from "@/lib/utils"

type NavItem = { href: string; label: string; icon: LucideIcon }

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?"
}

export function Navbar() {
  const { user, logout, authDisabled } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const pathname = usePathname()
  // Close the drawer on any navigation, including the browser's back button
  const [menuPath, setMenuPath] = useState(pathname)
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

  // Primary destinations. Account things (profile, settings, log out) live in the account menu.
  const items: NavItem[] = user
    ? [
        { href: "/dashboard", label: "Generate", icon: CalendarRange },
        { href: "/explore", label: "Explore", icon: Compass },
        { href: "/saved-schedules", label: "Saved", icon: Bookmark },
        { href: "/shared-schedules", label: "Shared", icon: Share2 },
        ...(user.role === "creator" ? [{ href: "/courses", label: "Courses", icon: BookOpen }] : []),
        ...(user.role === "creator" ? [{ href: "/admin/study-plans", label: "Plans", icon: GraduationCap }] : []),
        ...(user.role === "creator" && !authDisabled ? [{ href: "/admin/users", label: "Users", icon: Users }] : []),
      ]
    : []

  const accountItems: NavItem[] = [
    { href: "/profile", label: "Profile", icon: User },
    { href: "/settings", label: "Settings", icon: Settings },
  ]

  const linkCls = (href: string) =>
    cn(
      "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      isActive(href) ? "bg-primary/10 text-primary" : "text-foreground/70 hover:bg-muted hover:text-foreground",
    )

  return (
    <nav aria-label="Main" className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-sm">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between gap-4">
          {/* Logo + local mode badge */}
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={user ? "/dashboard" : "/"}
              className="group flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="AgendaU — go to home"
            >
              <LogoMark />
              <span className="text-base font-semibold text-foreground transition-colors group-hover:text-primary">AgendaU</span>
            </Link>
            {authDisabled && (
              <span
                className="select-none rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[0.6875rem] text-muted-foreground"
                title="Authentication is disabled: this instance runs locally as a single user"
              >
                local mode
              </span>
            )}
          </div>

          {/* Desktop: six links + the account menu need ~900px */}
          <div className="hidden items-center gap-1 lg:flex">
            {user ? (
              <>
                {items.map(({ href, label, icon: Icon }) => (
                  <Link key={href} href={href} className={linkCls(href)} aria-current={isActive(href) ? "page" : undefined}>
                    <Icon size={15} aria-hidden="true" />
                    {label}
                  </Link>
                ))}

                <span aria-hidden="true" className="mx-2 h-6 w-px bg-border" />

                <DropdownMenu.Root modal={false}>
                  <DropdownMenu.Trigger
                    className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card pl-1 pr-2.5 text-sm text-foreground transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-primary/60"
                    aria-label={`Account menu for ${user.name}`}
                  >
                    <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-full bg-primary/15 font-mono text-[0.6875rem] font-semibold text-primary">
                      {initials(user.name)}
                    </span>
                    <span className="hidden max-w-[10rem] truncate font-medium xl:inline">{user.name}</span>
                    <ChevronDown size={14} aria-hidden="true" className="text-muted-foreground" />
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content
                      align="end"
                      sideOffset={8}
                      className="z-[60] min-w-52 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
                    >
                      <div className="px-2.5 pb-2 pt-1.5">
                        <p className="truncate text-sm font-semibold">{user.name}</p>
                        <p className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">{user.role}</p>
                      </div>
                      <DropdownMenu.Separator className="my-1 h-px bg-border" />
                      {accountItems.map(({ href, label, icon: Icon }) => (
                        <DropdownMenu.Item key={href} asChild>
                          <Link
                            href={href}
                            className={cn(
                              "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-muted",
                              isActive(href) && "text-primary",
                            )}
                          >
                            <Icon size={15} aria-hidden="true" />
                            {label}
                          </Link>
                        </DropdownMenu.Item>
                      ))}
                      {!authDisabled && (
                        <>
                          <DropdownMenu.Separator className="my-1 h-px bg-border" />
                          <DropdownMenu.Item
                            onSelect={logout}
                            className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm text-destructive outline-none data-[highlighted]:bg-destructive/10"
                          >
                            <LogOut size={15} aria-hidden="true" />
                            Log out
                          </DropdownMenu.Item>
                        </>
                      )}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              </>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="ghost" size="sm">Log in</Button>
                </Link>
                <Link href="/signup">
                  <Button size="sm" className="ml-1">Sign up</Button>
                </Link>
              </>
            )}
          </div>

          {/* Mobile: drawer from the right (focus trap, scroll lock, closes on outside tap / Esc / navigation) */}
          <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <DialogPrimitive.Trigger
              className="flex size-10 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
              aria-label="Open menu"
            >
              <Menu size={20} aria-hidden="true" />
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 lg:hidden" />
              <DialogPrimitive.Content
                id="mobile-nav"
                className="fixed inset-y-0 right-0 z-[60] flex w-[min(20rem,85vw)] flex-col border-l border-border bg-background shadow-xl outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right lg:hidden"
              >
                <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
                  <DialogPrimitive.Title className="flex items-center gap-2 text-base font-semibold">
                    <LogoMark />
                    AgendaU
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="sr-only">Main navigation</DialogPrimitive.Description>
                  <DialogPrimitive.Close
                    className="flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Close menu"
                  >
                    <X size={20} aria-hidden="true" />
                  </DialogPrimitive.Close>
                </div>

                <nav aria-label="Mobile" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                  {user ? (
                    <>
                      <div className="flex items-center gap-2.5 px-3 pb-3 pt-1">
                        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-semibold text-primary">
                          {initials(user.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{user.name}</p>
                          <p className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground">{user.role}</p>
                        </div>
                      </div>
                      {items.map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setMenuOpen(false)}
                          className={cn(linkCls(href), "h-11 w-full shrink-0 justify-start gap-2.5")}
                          aria-current={isActive(href) ? "page" : undefined}
                        >
                          <Icon size={17} aria-hidden="true" />
                          {label}
                        </Link>
                      ))}
                      <span aria-hidden="true" className="my-2 h-px shrink-0 bg-border" />
                      {accountItems.map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setMenuOpen(false)}
                          className={cn(linkCls(href), "h-11 w-full shrink-0 justify-start gap-2.5")}
                          aria-current={isActive(href) ? "page" : undefined}
                        >
                          <Icon size={17} aria-hidden="true" />
                          {label}
                        </Link>
                      ))}
                      {!authDisabled && (
                        <button
                          onClick={() => { setMenuOpen(false); logout() }}
                          className="mt-auto flex h-11 shrink-0 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <LogOut size={17} aria-hidden="true" />
                          Log out
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <Link href="/login" onClick={() => setMenuOpen(false)}>
                        <Button variant="ghost" className="h-11 w-full justify-start">Log in</Button>
                      </Link>
                      <Link href="/signup" onClick={() => setMenuOpen(false)}>
                        <Button className="h-11 w-full">Sign up</Button>
                      </Link>
                    </>
                  )}
                </nav>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>
        </div>
      </div>
    </nav>
  )
}
