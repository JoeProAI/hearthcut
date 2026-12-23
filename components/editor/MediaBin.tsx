"use client";

import { Film, Music, Trash2, Upload } from "lucide-react";
import type { EditorController } from "./use-editor";

export function MediaBin({ api }: { api: EditorController }) {
  return (
    <aside className="bin" aria-label="Media bin">
      <header className="panel-title">
        <span>MEDIA BIN</span>
        <span className="count">{String(api.assets.length).padStart(2, "0")}</span>
      </header>
      <div className="bin-actions">
        <button
          type="button"
          className="btn btn-cyan"
          onClick={() => api.fileRef.current?.click()}
          disabled={api.busy !== null}
        >
          <Upload size={16} strokeWidth={1.75} />
          Import
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          data-testid="load-demo"
          onClick={() => void api.loadDemo()}
          disabled={api.busy !== null}
        >
          {api.busy === "demo" ? "CUTTING" : "Load demo"}
        </button>
      </div>
      <input
        ref={api.fileRef}
        className="file-input"
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mov,audio/mpeg,audio/wav,audio/x-wav,.mp3,.wav"
        multiple
        onChange={(event) => {
          const list = event.target.files;
          if (list?.length) {
            if (
              api.demo &&
              window.confirm("Replace the sample reel with your files? Choose Cancel to append them instead.")
            )
              api.clearProject();
            void api.addFiles(list);
          }
          event.target.value = "";
        }}
      />
      {api.assets.length === 0 ? (
        <div className="bin-empty">
          <p>NO REELS IN THE BIN</p>
          <p>MP4, WebM, MOV, MP3, or WAV. The demo reel needs nothing from disk.</p>
        </div>
      ) : (
        <ul className="bin-list">
          {api.assets.map((asset) => (
            <li key={asset.id} className={`bin-item kind-${asset.kind}`}>
              {asset.kind === "video" ? <Film size={16} strokeWidth={1.75} /> : <Music size={16} strokeWidth={1.75} />}
              <span>
                <strong>{asset.name}</strong>
                <em>{asset.kind === "video" ? "PICTURE" : "AUDIO"}</em>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${asset.name}`}
                onClick={() => api.removeAsset(asset.id)}
              >
                <Trash2 size={15} strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="bin-note">Editing stays local. Shot renders upload the selected source files.</p>
      <div className="proof">
        <header className="panel-title">Sample renders · 5s</header>
        <p>Time and cost for each sample</p>
        {process.env.NEXT_PUBLIC_BENCHMARK_ORIGIN && (
          <section className="specs">
            {(["720p", "1080p", "combined"] as const).map((name) => (
              <button
                key={name}
                style={name === "combined" ? { gridColumn: "1 / -1" } : undefined}
                className="mini"
                disabled={!!api.busy}
                onClick={() => void api.loadBenchmark(name)}
              >
                {name === "combined" ? "Compare 2× upscale + 60 fps · 65 MB" : "Load " + name}
              </button>
            ))}
          </section>
        )}
        {[
          "LTX 720p|43.15s|$0.0353",
          "LTX 1080p|64.03s|$0.0524",
          "RIFE 60|6.52s|$0.0046",
          "SeedVR2|436.47s|$0.3092",
        ].map((row) => (
          <div key={row}>
            {row.split("|").map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );
}
