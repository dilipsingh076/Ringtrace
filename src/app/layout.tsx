import type { Metadata, Viewport } from "next";

import "./globals.css";

import { Providers } from "@/components/layout/Providers";
import { Header } from "@/components/layout/Header";
import { MobileNavOverlay } from "@/components/layout/MobileNav";
import { Sidebar } from "@/components/layout/Sidebar";
import { maxDepth } from "@/lib/config";
import { THEME_BOOTSTRAP_SCRIPT } from "@/store/ui";

export const metadata: Metadata = {
  title: {
    default: "Ringtrace",
    template: "%s · Ringtrace",
  },
  description:
    "Find money-laundering rings by following payments through a graph of accounts, devices and addresses.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The palette differs per theme, so the browser chrome should follow it.
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0d13" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/*
          Applies the saved theme before first paint so a light-mode user never
          sees a flash of the dark palette. This has to be a blocking inline
          script: any React-driven approach runs after hydration, which is too
          late — the wrong background would already have painted.

          `suppressHydrationWarning` on <html> is required because this script
          mutates the element that React is about to hydrate.
        */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>

        <Providers>
          <div className="shell">
            <Sidebar maxDepth={maxDepth()} />
            <div className="main">
              <Header />
              <main className="content" id="main">
                {children}
              </main>
            </div>
          </div>
          <MobileNavOverlay />
        </Providers>
      </body>
    </html>
  );
}
