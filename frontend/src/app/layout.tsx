import type React from "react"
import type { Metadata } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import { Analytics } from "@vercel/analytics/next"
import "./globals.css"
import { Providers } from "./providers"
import { applySettings } from "@/lib/apply-settings"
import { DEFAULT_SETTINGS } from "@/types/settings"
import { COLOR_SCHEMES } from "@/config/color-schemes"

// Runs before first paint so the stored theme/accent/size never flashes the defaults.
const settingsInitScript = `(function(){try{var s=JSON.parse(localStorage.getItem('userSettings')||'null')||{};var d=${JSON.stringify(DEFAULT_SETTINGS)};for(var k in s){d[k]=s[k]}(${applySettings.toString()})(d,${JSON.stringify(COLOR_SCHEMES)})}catch(e){}})()`

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" })
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" })

export const metadata: Metadata = {
  title: "AgendaU",
  description: "Generate your perfectly optimized schedule",
  generator: "v0.app",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: settingsInitScript }} />
      </head>
      <body className={`font-sans antialiased bg-background`}>
        <Providers>{children}</Providers>
        <Analytics />
      </body>
    </html>
  )
}
