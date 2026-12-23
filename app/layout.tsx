import "@fontsource-variable/big-shoulders/index.css";
import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./globals.css";

export const metadata = {
  title: "DollarGIF Studio | Muse Video 2 and video editor",
  icons: { apple: "/brand/dollargif/apple-icon.png" },
  description: "Generate a shot with Muse Video 2 or edit Pacific Drift, a real Muse render. Make vertical cuts, captions and covers in your browser.",
};
export const viewport = { themeColor: "#03040a" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
