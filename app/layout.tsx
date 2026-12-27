import type { Metadata, Viewport } from "next";
import { Inter, Dancing_Script } from "next/font/google";
import VercelAnalytics from "@/components/VercelAnalytics";
import InstallPrompt from "@/components/InstallPrompt";
import PostHogProvider from "@/components/PostHogProvider";
import AppShell from "@/components/AppShell";
import "./globals.css";

// Variable Inter (no fixed weight list) so headings can use heavy weights
// like the 850 page-title weight. Syne (the wide display face), Bebas Neue
// and Outfit were dropped in the 2026-12 redesign.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const dancingScript = Dancing_Script({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-script",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Find Your Night",
  description: "AI-powered nightlife and experience discovery for tonight.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Find Your Night",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#09090F",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${dancingScript.variable}`}>
      <body className="font-body antialiased">
        <PostHogProvider>
          <AppShell>{children}</AppShell>
          <InstallPrompt />
          <VercelAnalytics />
        </PostHogProvider>
      </body>
    </html>
  );
}
