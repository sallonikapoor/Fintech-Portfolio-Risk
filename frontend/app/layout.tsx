import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { Sidebar } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";
import { BreachBanner } from "@/components/shell/breach-banner";

export const metadata: Metadata = {
  title: "Portfolio Risk Room",
  description: "Risk and exposure dashboard for a fictional long/short equity fund",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <body className="flex min-h-full min-w-[1280px] bg-muted/40">
        <Providers>
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar />
            <BreachBanner />
            <main className="flex-1 px-6 py-5">{children}</main>
          </div>
        </Providers>
      </body>
    </html>
  );
}
