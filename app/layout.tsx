import type { Metadata } from "next";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import Script from "next/script";
import { siteUrl } from "@/lib/config";

// Cookieless page analytics, only when NEXT_PUBLIC_PLAUSIBLE_DOMAIN is set. No consent banner needed.
const analyticsDomain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;

export const metadata: Metadata = {
  // absolute URLs for the share image and canonical links; SITE_URL is the production domain
  metadataBase: new URL(siteUrl()),
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.description,
  applicationName: BRAND.name,
  openGraph: { title: BRAND.name, description: BRAND.tagline, siteName: BRAND.name, type: "website" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full bg-bg text-fg">
        {children}
        {analyticsDomain && <Script src="https://plausible.io/js/script.js" data-domain={analyticsDomain} strategy="afterInteractive" />}
      </body>
    </html>
  );
}
