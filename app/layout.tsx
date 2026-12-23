import type { Metadata } from "next";
import { socialMetadata } from "./social";
import "@fontsource-variable/big-shoulders/index.css";
import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./globals.css";

const title = "DollarGIF Studio | Muse Video 2 and video editor";
const description = "Generate a shot with Muse Video 2 or edit Pacific Drift, a real Muse render. Make vertical cuts, captions and covers in your browser.";
const site = "https://studio.dollargif.com";

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || site),
  title,
  description,
  alternates: { canonical: "/" },
  ...socialMetadata(title, description, site),
  icons: {
    icon: [
      { url: "/brand/dollargif/favicon.ico", type: "image/x-icon", sizes: "16x16 32x32 48x48" },
      { url: "/brand/dollargif/icon.svg", type: "image/svg+xml", sizes: "any" },
    ],
    apple: { url: "/brand/dollargif/apple-icon.png", type: "image/png", sizes: "180x180" },
  },
} satisfies Metadata;

export const viewport = { themeColor: "#03040a" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
