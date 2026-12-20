import "@fontsource-variable/big-shoulders/index.css";
import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./globals.css";

export const metadata = {
  title: "DollarGIF Studio | Free video cuts, GIFs and covers",
  icons: { apple: "/brand/dollargif/apple-icon.png" },
  description: "Cut a reel, retake a beat and finish a loop in your browser.",
};
export const viewport = { themeColor: "#03040a" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
