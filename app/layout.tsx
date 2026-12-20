import "@fontsource-variable/big-shoulders/index.css";
import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./globals.css";

export const metadata = {
  title: "DollarGIF Studio | Video editor, GIF maker and AI images",
  icons: { apple: "/brand/dollargif/apple-icon.png" },
  description: "Edit clips, add captions and export GIFs for free. Generate images and videos from prompts with Muse.",
};
export const viewport = { themeColor: "#03040a" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
