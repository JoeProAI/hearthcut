"use client";
import { useRef, useState } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";

const shots = [
  ["8150552", "Cape light"],
  ["8677886", "First steps"],
  ["4440999", "Whitewater"],
  ["4873241", "Afterglow"],
];

export function ReelPreview({ open }: { open: () => void }) {
  const [index, select] = useState(0);
  const [playing, play] = useState(false);
  const [fraction, seek] = useState(0);
  const [error, report] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  function jump(i: number) {
    seek(0);
    report(false);
    if (i === index && video.current) {
      if (video.current.error) video.current.load();
      else video.current.currentTime = 0;
    }
    select(i);
  }
  return (
    <div className="reel-preview" role="group" aria-label="Pacific Drift sample reel">
      <video
        key={index}
        ref={video}
        playsInline
        muted
        preload="auto"
        src={"/reel/" + shots[index][0] + ".webm"}
        autoPlay={playing}
        onPlay={() => play(true)}
        onTimeUpdate={(e) => seek(Math.min(1, e.currentTarget.currentTime / 3))}
        onEnded={() => {
          if (index === 3) play(false);
          else jump(index + 1);
        }}
        onError={() => {
          report(true);
          play(false);
        }}
      />
      <div className="reel-control">
        {error ? (
          <button onClick={() => jump(index)}>Reload sample</button>
        ) : (
          <button
            className="previewToggle"
            aria-label={playing ? "Pause sample" : "Play sample"}
            onClick={() => {
              const el = video.current;
              if (!el) return;
              if (playing) {
                el.pause();
                play(false);
              } else if (el.ended && index === 3) {
                play(true);
                jump(0);
              } else void el.play().catch(() => report(true));
            }}
          >
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
        )}
        <div className="reel-name">
          <small>STOCK FOOTAGE</small>
          <strong>Pacific Drift</strong>
        </div>
        <button className="try-reel" onClick={open}>
          Edit sample <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="chapter-bar">
        {shots.map(([, name], i) => (
          <button
            key={name}
            aria-label={"Shot " + (i + 1) + " · " + name}
            aria-pressed={index === i}
            title={name}
            onClick={() => jump(i)}
          >
            <span>
              <i style={{ width: (i < index ? 100 : i === index ? Math.max(5, 100 * fraction) : 0) + "%" }} />
            </span>
          </button>
        ))}
        <time>{"0:" + String(Math.floor(index * 3 + fraction * 3)).padStart(2, "0")} / 0:12</time>
      </div>
    </div>
  );
}
