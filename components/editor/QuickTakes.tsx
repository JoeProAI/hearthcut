"use client";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { Upload, Play, ArrowUpRight } from "lucide-react";
import type { EditorController } from "./use-editor";

const Board = dynamic(() => import("../takes/Board"), { loading: () => <p>Opening Six Takes…</p> });

export function QuickTakes({ api }: { api: EditorController }) {
  const picker = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<File | "demo" | null>(null);
  const selected = api.videoClips.find(c => c.id === api.selectedId);
  const file = selected && api.assetFor(selected.assetId)?.file;
  function launch(clip: File | "demo") {
    if (api.playing) api.togglePlay();
    setSource(clip);
  }
  return (
    <div className="quick debut">
      <span className="take-kicker">SIX TAKES &nbsp; / &nbsp; FREE PREVIEW</span>
      <h3>One clip. Six takes.</h3>
      <p>Find the hook. Try a montage, reply loop, vertical cut, caption story and cover.</p>
      <input hidden type="file" ref={picker} accept="video/*" aria-label="Choose footage for Six Takes"
        onChange={e => {
          const picked = e.target.files?.[0];
          if (picked) launch(picked);
          e.target.value = "";
        }} />
      <button className="btn btn-cyan" disabled={!!api.busy}
        onClick={() => file ? launch(file) : picker.current?.click()}>
        {file ? <ArrowUpRight size={17} /> : <Upload size={17} />}
        {file ? "Try selected source" : "Choose a clip"}
      </button>
      <small>2 to 30 seconds · Stays on your device</small>
      <button className="try-reel" onClick={() => file ? picker.current?.click() : launch("demo")}>
        <Play size={14} />{file ? "Choose different footage" : "Try the sample reel"}
      </button>
      {source && createPortal(
        <dialog className="takes-room" aria-label="Six Takes" ref={el => { if (el && !el.open) el.showModal(); }}
          onClose={() => setSource(null)}>
          <Board practice={api.practice} initialFile={source === "demo" ? undefined : source}
            onExit={() => setSource(null)}
            transferLabel={api.demo ? "Replace sample with cut" : "Append cut to timeline"}
            transfer={async (file, beats) => {
              if (!await api.appendTake(file, beats)) throw Error("Could not open this source in Studio.");
              setSource(null);
            }} />
        </dialog>, document.body)}
    </div>
  );
}
