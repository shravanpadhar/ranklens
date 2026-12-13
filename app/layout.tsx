import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
const GITHUB = process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "RankLens: explainable two-stage search", template: "%s · RankLens" },
  description:
    "Type a question and watch it go through embedding, hybrid retrieval, candidate generation and learned ranking. Every score is shown and every stage is measured.",
  openGraph: {
    title: "RankLens: explainable two-stage search and ranking",
    description: "Hybrid retrieval (e5 embeddings + BM25) and LightGBM LambdaMART on MS MARCO, with every score and stage visible.",
    type: "website",
    url: SITE,
  },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F6F2" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1013" },
  ],
};

const NAV = [
  { href: "/", label: "Search" },
  { href: "/compare", label: "Compare" },
  { href: "/metrics", label: "Metrics" },
  { href: "/how-it-works", label: "How it works" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh flex flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[8px] focus:bg-surface focus:px-4 focus:py-2 focus:shadow"
        >
          Skip to content
        </a>
        <header className="border-b border-line bg-bg/95">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="font-mono text-[20px] font-semibold tracking-tight">
              Rank<span className="text-accent">Lens</span>
            </Link>
            <nav aria-label="Main" className="order-3 w-full sm:order-none sm:w-auto">
              <ul className="flex flex-wrap gap-1 text-[14px]">
                {NAV.map((n) => (
                  <li key={n.href}>
                    <Link href={n.href} className="inline-flex min-h-11 items-center rounded-[8px] px-3 text-muted hover:bg-surface hover:text-ink">
                      {n.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <a href={GITHUB} className="ml-auto inline-flex min-h-11 items-center text-[14px] text-muted hover:text-ink" rel="noopener noreferrer">
              GitHub ↗
            </a>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          {children}
        </main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap gap-x-4 gap-y-1 px-4 py-6 text-[14px] text-muted">
            <span>Built by Shravan · MS MARCO v1.1 subset · Free-tier stack</span>
            <Link href="/how-it-works" className="underline-offset-2 hover:underline">Architecture</Link>
            <Link href="/metrics" className="underline-offset-2 hover:underline">Results</Link>
            <a href={GITHUB} className="underline-offset-2 hover:underline" rel="noopener noreferrer">Source</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
