"use client";
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { guides, href, anchor } from "./guides";
import { museQuote } from "@/lib/muse";

export function Finder() {
  const modal = useRef<HTMLDialogElement>(null);
  const [query, change] = useState("");
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        modal.current?.showModal();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const terms = query.toLowerCase().trim().split(/\s+/);
  const results = guides.flatMap((g) => {
    const found = g.sections.findIndex((s) =>
      terms.every((q) => (g.title + " " + s.join(" ")).toLowerCase().includes(q)),
    );
    return found < 0 ? [] : [{ g, found }];
  });
  return (
    <>
      <button className="docsearch" onClick={() => modal.current?.showModal()} aria-label="Search docs">
        <Search size={17} />
        <span>Search guides</span>
        <kbd>Ctrl K</kbd>
      </button>
      <dialog ref={modal} aria-label="Search guides" onClose={() => change("")}>
        <div>
          <Search size={18} />
          <input
            autoFocus
            placeholder="Search guides"
            aria-label="Search guides"
            value={query}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) {
                modal.current?.close();
                location.href = href(results[0].g.id) + "#" + anchor(results[0].found);
              }
            }}
            onChange={(e) => change(e.target.value)}
          />
          <button onClick={() => modal.current?.close()} aria-label="Close search">
            <X size={18} />
          </button>
        </div>
        {results.map(({ g, found }) => (
          <a key={g.id} onClick={() => modal.current?.close()} href={href(g.id) + "#" + anchor(found)}>
            {g.title}
            <span>{g.sections[found][0]}</span>
          </a>
        ))}
        {!results.length && <p>Try “credits”, “GIF” or “vertical”.</p>}
      </dialog>
    </>
  );
}

export function Calculator() {
  const [video, set] = useState(true),
    [out, length] = useState(5),
    [refs, input] = useState(0),
    [n, count] = useState(1);
  const quote = video ? museQuote("video", out, refs ? [refs] : []) : museQuote("image", n);
  return (
    <div className="doccalc">
      <div>
        <b>Muse estimate</b>
        <select
          value={video ? "video" : "image"}
          aria-label="Type"
          onChange={(e) => set(e.target.value === "video")}
        >
          <option value="video">Video</option>
          <option value="image">Images</option>
        </select>
      </div>
      {video ? (
        <>
          <label>
            Output · {out}s
            <input type="range" min={4} max={30} value={out} onChange={(e) => length(+e.target.value)} />
          </label>
          <label>
            Video input · {refs}s
            <select value={refs} onChange={(e) => input(+e.target.value)}>
              <option value={0}>None</option>
              {Array.from({ length: 27 }, (_, i) => (
                <option key={i} value={i + 4}>
                  {i + 4} seconds
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <label>
          {n} images
          <input type="range" min={1} max={10} value={n} onChange={(e) => count(+e.target.value)} />
        </label>
      )}
      <output>
        {quote.credits} paid {quote.credits === 1 ? "credit" : "credits"} with Studio
      </output>
      <small>Estimate only. No render or purchase.</small>
    </div>
  );
}
