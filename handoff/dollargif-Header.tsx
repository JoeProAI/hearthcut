import Link from 'next/link'
import type { GuidePath } from '@/lib/gif-guides'

const GUIDE_LINKS: Record<GuidePath, string> = {
  '/video-to-gif': 'Cut a video to GIF',
  '/add-text-to-gif': 'Add text to a GIF',
  '/meme-gif-maker': 'Make a meme GIF',
  '/ai-gif-generator': 'Make a GIF from words',
  '/photo-to-gif': 'Turn a photo into a GIF',
}

type HeaderProps = {
  current?: 'free' | 'library' | 'mine' | 'terms'
  board?: { line: string; word: string }
}

export const Header = ({
  current,
  board = { line: 'Screen 1 / Now running', word: 'ON AIR' },
}: HeaderProps = {}) => (
  <header className="marquee">
    <Link href="/" className="mark" aria-label="dollargif home">
      dollar<i>gif</i>
    </Link>
    <div className="board" aria-hidden="true">
      <small>{board.line}</small>
      <div className="tiles">
        {Array.from(board.word, (letter, index) =>
          letter === ' ' ? <i key={index} /> : <b key={index}>{letter}</b>,
        )}
      </div>
    </div>
    <nav className="nav" aria-label="Site">
      <Link className="free" href="/free" aria-current={current === 'free' ? 'page' : undefined}>Free maker</Link>
      <Link href="/library" aria-current={current === 'library' ? 'page' : undefined}>Library</Link>
      <Link className="paid" href="/#maker">Make one</Link>
      <Link className="hide-s" href="/mine" aria-current={current === 'mine' ? 'page' : undefined}>Your GIFs</Link>
      <Link className="hide-s" href="/terms" aria-current={current === 'terms' ? 'page' : undefined}>Rules</Link>
    </nav>
  </header>
)

export const Footer = ({ currentGuide }: { currentGuide?: GuidePath } = {}) => (
  <footer className="credits">
    <nav aria-label="Credits">
      <Link href="/#maker">Screen 1 / $1 lab</Link>
      <Link href="/library">Screen 3 / GIF library</Link>
      <Link href="/free">Screen 2 / Free maker</Link>
      <Link href="/mine">Your GIFs</Link>
      <Link href="/terms">House rules and refunds</Link>
      <Link href="/agents">Screen 4 / GIF API for agents</Link>
    </nav>
    <nav aria-label="Booth guides">
      {Object.entries(GUIDE_LINKS).map(([href, label]) => (
        <Link key={href} href={href} aria-current={currentGuide === href ? 'page' : undefined} prefetch={false}>{label}</Link>
      ))}
    </nav>
    <p>Six seconds. 480 wide. One palette per clip, encoded here.</p>
  </footer>
)
