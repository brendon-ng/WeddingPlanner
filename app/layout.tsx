import type { Metadata } from "next";
import { Geist } from "next/font/google";

import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "The Cutoff · Guest list ranker", template: "%s · The Cutoff" },
  description: "Rank your wedding guest list one question at a time, and see where the line falls for any venue size.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} min-h-screen antialiased`}>
        <header className="border-b border-stone-200 dark:border-stone-800">
          <div className="mx-auto max-w-4xl px-4 py-4">
            <span className="font-serif text-lg font-semibold">The Cutoff</span>
            <span className="ml-2 text-sm text-stone-500 dark:text-stone-400">guest list ranker</span>
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6 sm:py-8">{children}</main>
      </body>
    </html>
  );
}
