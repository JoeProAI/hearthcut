"use client";
import { useState, useEffect } from "react";
import type { SavedRender } from "@/lib/progress";

export function MyRenders() {
  const [files, set] = useState<SavedRender[]>([]);
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>,
      version = 0;
    async function refresh() {
      const current = ++version;
      clearTimeout(timer);
      try {
        const res = await fetch("/api/renders", { cache: "no-store" });
        if (!res.ok) throw Error();
        const { renders } = await res.json();
        if (!active || current !== version) return;
        set(renders);
        fail(false);
        if (renders.some((f: SavedRender) => !["Ready", "Failed"].includes(f.stage)))
          timer = setTimeout(refresh, 8000);
      } catch {
        if (active && current === version) fail(true);
      }
    }
    void refresh();
    window.addEventListener("studio-render", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("studio-render", refresh);
    };
  }, []);
  return (
    <details className="myRenders">
      <summary>My renders · {files.length}</summary>
      {error ? (
        <p>Could not refresh your renders. Reload to try again.</p>
      ) : !files.length ? (
        <p>Your latest 20 renders will appear here.</p>
      ) : (
        files.map((file) => (
          <div key={file.id}>
            <span>
              {file.action.replace(/([a-z])([A-Z])/g, "$1 $2")} · {new Date(file.created).toLocaleString()}
            </span>
            {file.url ? (
              <a href={file.url} target="_blank" rel="noreferrer">
                Open file ↗
              </a>
            ) : (
              <span>{file.stage === "Failed" ? file.error || "Failed · Check balance" : "In progress"}</span>
            )}
          </div>
        ))
      )}
    </details>
  );
}
