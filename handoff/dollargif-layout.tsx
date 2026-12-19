import type { Metadata, Viewport } from 'next'
import { Big_Shoulders, IBM_Plex_Mono, Instrument_Sans } from 'next/font/google'
import { JsonLd } from '@/components/JsonLd'
import { SITE_URL, siteSchema } from '@/lib/seo'
import './globals.css'

const shoulders = Big_Shoulders({
  subsets: ['latin'],
  weight: ['300', '700', '800', '900'],
  variable: '--font-shoulders',
  adjustFontFallback: false,
  display: 'swap',
})

const instrument = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-instrument',
  display: 'swap',
})

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-plex-mono',
  display: 'swap',
})

export const viewport: Viewport = { themeColor: '#03040a' }

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? SITE_URL),
  applicationName: 'dollargif',
  robots: { index: true, follow: true },
}

const RootLayout = ({ children }: { children: React.ReactNode }) => (
  <html lang="en" className={`${shoulders.variable} ${instrument.variable} ${plexMono.variable}`}>
    <body className="house min-h-dvh">
      <JsonLd data={siteSchema} />
      <a
        href="#main"
        className="focus-ring t-label sr-only text-paper focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-room focus:p-3"
      >
        Skip to content
      </a>
      <div className="relative z-10">{children}</div>
    </body>
  </html>
)

export default RootLayout
