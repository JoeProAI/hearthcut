import { notFound } from "next/navigation";
import Link from "next/link";
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Play,
  Clapperboard,
  Wallet,
  Layers,
  SlidersHorizontal,
  Scissors,
  Film,
  KeyRound,
  WandSparkles,
  Download,
  CircleHelp,
} from "lucide-react";
import { guides, href, anchor } from "../guides";
import { socialMetadata } from "../../social";
import { Finder, Calculator } from "../tools";
import "../docs.css";

const icons = [
  Clapperboard,
  Wallet,
  Layers,
  SlidersHorizontal,
  Scissors,
  Film,
  KeyRound,
  WandSparkles,
  Download,
  CircleHelp,
];
type Props = { params: Promise<{ slug?: string[] }> };

// Pre-render the guides so even crawlers that don't handle streamed metadata get a full head.
export function generateStaticParams() {
  return guides.map(({ id }) => ({ slug: id ? id.split("/") : [] }));
}

async function pageIndex({ params }: Props) {
  const path = (await params).slug?.join("/") ?? "";
  const i = guides.findIndex((item) => item.id === path);
  if (i < 0) notFound();
  return i;
}
export async function generateMetadata(props: Props) {
  const item = guides[await pageIndex(props)];
  const title = item.title + " | DollarGIF Studio Docs";
  const url = href(item.id);
  return {
    title,
    description: item.summary,
    alternates: { canonical: url },
    ...socialMetadata(title, item.summary, url),
  };
}

export default async function Docs(props: Props) {
  const index = await pageIndex(props);
  const item = guides[index];
  const nav = (
    <>
      {guides.map((g, i) => {
        const Icon = icons[i];
        return (
          <div key={g.id}>
            {g.group !== guides[i - 1]?.group && <b>{g.group}</b>}
            <Link href={href(g.id)} aria-current={i === index ? "page" : undefined}>
              <Icon size={16} />
              {g.title}
            </Link>
          </div>
        );
      })}
    </>
  );
  return (
    <div className="manual">
      <header>
        <div>
          <Link href="/docs" className="docbrand">
            dollar<i>gif</i>
            <span>Studio Docs</span>
          </Link>
          <Finder />
          <Link href="/" className="docopen">
            Open Studio <ArrowUpRight size={16} />
          </Link>
        </div>
      </header>
      <details className="docmenu" key={item.id}>
        <summary>Browse guides</summary>
        <nav>{nav}</nav>
      </details>
      <div className="doclayout">
        <nav aria-label="Guides">{nav}</nav>
        <main>
          <div className="doctype">
            {item.group} <span>/</span> {String(index + 1).padStart(2, "0")}
          </div>
          <h1>{item.title}</h1>
          <p className="lead">{item.summary}</p>
          {!index && (
            <div className="docfilm">
              <video
                src="/reel/8150552.webm"
                autoPlay
                muted
                loop
                playsInline
                aria-label="Pacific Drift sample of waves at sunset"
              />
              <div>
                <small>STUDIO SAMPLE &nbsp; / &nbsp; 12 SEC</small>
                <strong>Pacific Drift</strong>
                <Link href="/takes">
                  <Play size={15} fill="currentColor" /> Try Six Takes
                </Link>
              </div>
            </div>
          )}
          {item.id === "credits" && <Calculator />}
          {item.sections.map(([title, ...body], i) => (
            <section key={title} id={anchor(i)}>
              <h2>
                <a href={"#" + anchor(i)}>{title}</a>
              </h2>
              {body.map((line) =>
                item.id === "director" && i === 1 ? <code key={line}>{line}</code> : <p key={line}>{line}</p>,
              )}
            </section>
          ))}
          <footer>
            {index > 0 && (
              <Link href={href(guides[index - 1].id)}>
                <ArrowLeft size={16} />
                {guides[index - 1].title}
              </Link>
            )}
            <Link href={href(guides[index + 1]?.id || "")}>
              {guides[index + 1]?.title || "Back to start"} <ArrowRight size={16} />
            </Link>
          </footer>
        </main>
        <aside>
          <b>On this page</b>
          {item.sections.map(([title], i) => (
            <a key={title} href={"#" + anchor(i)}>
              {title}
            </a>
          ))}
          <hr />
          <Link href="/docs/credits">Calculate credits</Link>
          <Link href="/docs/help">Get help</Link>
        </aside>
      </div>
    </div>
  );
}
