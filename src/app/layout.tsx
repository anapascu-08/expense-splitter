import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/app/site-header";
import { THEME_COLOR } from "@/lib/theme";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Expense Splitter",
  description: "Împarte cheltuielile cu prietenii, fără bătăi de cap.",
};

// Runs before first paint so the resolved theme (a manual choice, or the OS
// when the choice is "system") is on <html> before any CSS applies — no flash.
// It also creates <meta name="theme-color">, so the mobile browser bar matches
// the theme actually shown. That can't be `viewport.themeColor`, which only
// knows the OS preference; and React must not render the tag, because it would
// add a second one on hydration once the script had changed its content.
const themeScript = `(function(){var d=false;try{var t=localStorage.getItem('theme')||'system';d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);}catch(e){}document.documentElement.dataset.theme=d?'dark':'light';var m=document.createElement('meta');m.name='theme-color';m.content=d?'${THEME_COLOR.dark}':'${THEME_COLOR.light}';document.head.appendChild(m);})();`;

// Explicit type rather than Next's generated `LayoutProps` global, which only
// exists after `next dev`/`next build` writes .next/types — so `tsc` in CI
// (which runs before the build) can't see it.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ro"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
