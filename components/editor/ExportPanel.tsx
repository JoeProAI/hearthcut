"use client";

import { DOLLAR_GIF_LABEL, DOLLAR_GIF_NOTE, DOLLAR_GIF_URL } from "@/lib/gif-script";
import { Copy, Download } from "lucide-react";
import { useState } from "react";
import type { EditorController } from "./use-editor";

const LENGTHS = [1, 2, 3, 4, 5, 6] as const;

export function ExportPanel({ api, videoFirst = false }: { api: EditorController; videoFirst?: boolean }) {
  const [mode, setMode] = useState<"webm" | "gif">(videoFirst ? "webm" : "gif");
  const [seconds, setSeconds] = useState<(typeof LENGTHS)[number]>(3);
  const [top, setTop] = useState("");
  const [bottom, setBottom] = useState("");
  const [script, setScript] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const exporting = api.busy === "export";

  async function runGif() {
    const command = await api.exportGif({ seconds, top, bottom });
    if (command) {
      setScript(command);
      setCopied(false);
      setCopyError("");
    }
  }

  function downloadScript() {
    const blob = new Blob([script], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "hearthcut-loop.sh";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="slate export-bay" data-testid="export-panel">
      <header className="panel-title">
        <span>Browser export</span>
        <span>FREE</span>
      </header>
      <div className="tabbar" role="tablist" aria-label="Export kind">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "webm"}
          className={`tab ${mode === "webm" ? "is-on" : ""}`}
          onClick={() => setMode("webm")}
        >
          Video
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "gif"}
          className={`tab ${mode === "gif" ? "is-on" : ""}`}
          onClick={() => setMode("gif")}
        >
          Reaction GIF
        </button>
      </div>
      <p className="export-note" role="status">{exporting ? `Rendering ${Math.round(api.exportProgress * 100)}%` : api.status}</p>
      <p className="export-note">Transitions, film looks and captions are included. Guides stay off.</p>
      {mode === "webm" ? (
        <>
          <button
            className="btn btn-cyan"
            disabled={api.busy !== null || !api.videoClips.length}
            onClick={() => void api.exportWebm(true)}
          >
            Export MP4 · Free
          </button>
          <p className="export-note">Includes audio. Keep this tab visible. If MP4 conversion fails, Studio saves WebM.</p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void api.exportWebm()}
            disabled={api.videoClips.length === 0 || api.busy !== null}
          >
            {exporting ? `EXPORT ${Math.round(api.exportProgress * 100)}%` : "Export WebM · Free"}
          </button>
        </>
      ) : (
        <>
          <div className="gif-seconds" role="group" aria-label="Loop length">
            {LENGTHS.map((length) => (
              <button
                key={length}
                type="button"
                className={seconds === length ? "is-on" : ""}
                aria-pressed={seconds === length}
                onClick={() => setSeconds(length)}
              >
                {length}s
              </button>
            ))}
          </div>
          <label className="field">
            <span>TOP LINE</span>
            <input value={top} maxLength={80} placeholder="Optional" onChange={(event) => setTop(event.target.value)} />
          </label>
          <label className="field">
            <span>BOTTOM LINE</span>
            <input
              value={bottom}
              maxLength={80}
              placeholder="Optional"
              onChange={(event) => setBottom(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-ghost"
            data-testid="export-gif"
            onClick={() => void runGif()}
            disabled={api.videoClips.length === 0 || api.busy !== null}
          >
            {exporting ? `GIF ${Math.round(api.exportProgress * 100)}%` : "Download GIF"}
          </button>
          <p className="export-note">
            Starts at the playhead. If the tail is shorter than the length, the slice slides back. 12 fps, looping.
          </p>
          {script ? (
            <>
              <p className="export-note">Optional script for the source clip only. The downloaded GIF includes your edits.</p>
              <div className="slate-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(script);
                      setCopied(true);
                      setCopyError("");
                    } catch {
                      setCopyError("Could not copy. Download the script instead.");
                    }
                  }}
                >
                  <Copy size={15} strokeWidth={1.75} />
                  {copied ? "COPIED" : "Copy script"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={downloadScript}>
                  <Download size={15} strokeWidth={1.75} />
                  SCRIPT
                </button>
              </div>
              {copyError && <p role="alert">{copyError}</p>}
              <pre className="code-well" data-testid="gif-script">
                {script}
              </pre>
            </>
          ) : null}
          <button
            className="btn btn-cyan"
            disabled={!!api.busy || !api.videoClips.length}
            onClick={() => {
              window.open(DOLLAR_GIF_URL, "_blank", "noopener,noreferrer");
              void runGif();
            }}
          >
            Send clip to DollarGIF
          </button>
          <p className="export-note">Downloads the loop and opens the darkroom. Choose the saved GIF there.</p>
          <a className="darkroom-link" href={DOLLAR_GIF_URL} target="_blank" rel="noreferrer" data-testid="dollar-gif">
            {DOLLAR_GIF_LABEL}
          </a>
          <p className="export-note">{DOLLAR_GIF_NOTE}</p>
        </>
      )}
    </section>
  );
}
