"use client";
import { PRACTICE_SHOTS } from "@/lib/practice";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play, Volume2, VolumeX } from "lucide-react";

export function ReelPreview({ open, practice }: {open:()=>void; practice: boolean}) {
  const [chapter, setChapter] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, play] = useState(false);
  const [muted, mute] = useState(true);
  const [time, seek] = useState(0);
  const [error, warn] = useState("");
  function jump(i: number) {
    const el = video.current;
    if (!el) return;
    if (practice) {
      setChapter(i);
      el.currentTime = 0;
      seek(i * 3);
    } else el.currentTime = i * 3;
  }
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) video.current?.pause();
    else
      void video.current?.play().catch(()=>play(false));
  },[chapter]);
  return (
    <div className="reel-preview" role="group" aria-label={practice ? "Pacific Drift practice reel" : "Pacific Drift generated with Muse Video 2"}>
      <video ref={video} poster={practice ? undefined : "/reel/pacific-drift-poster.jpg"} playsInline muted={muted} loop={!practice} preload="auto"
        src={practice ? PRACTICE_SHOTS[chapter].url : "/reel/pacific-drift-preview.mp4"}
        onEnded={() => { if (practice) jump((chapter + 1) % 4); }}
        onError={() => warn("The sample reel could not load. Try refreshing the page.")}
        onPlay={()=>play(true)} onPause={()=>play(false)}
        onTimeUpdate={event=>seek(chapter * 3 + event.currentTarget.currentTime)} />
      {error && <p role="alert">{error}</p>}
      <div className="reel-control">
        <button className="previewToggle" aria-label={playing?"Pause reel":"Play reel"}
          onClick={()=>{const el=video.current;if(el) { if(playing) el.pause(); else void el.play().catch(()=>play(false)); }}}>
          {playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}
        </button>
        <div className="reel-name"><small>{practice ? "PRACTICE REEL" : "MUSE VIDEO 2"}</small><strong>Pacific Drift</strong></div>
        {!practice && <button className="previewToggle" aria-label={muted?"Hear surf":"Mute surf"} onClick={()=>mute(!muted)}>
          {muted?<VolumeX/>:<Volume2/>}
        </button>}
        <button className="try-reel" onClick={open}>Edit reel <ArrowUpRight size={17}/></button>
      </div>
      <div className="chapter-bar">
        {PRACTICE_SHOTS.map(({name: title},i)=>(
          <button key={title} title={title} aria-label={`Jump to ${title}`}
            aria-pressed={Math.min(3,Math.floor(time/3))===i}
            onClick={()=>jump(i)}>
            <span style={{display:"block"}}><i style={{width:Math.max(0,Math.min(100,(time-i*3)*100/3))+"%"}}/></span>
          </button>
        ))}
        <time>0:{String(Math.floor(time)).padStart(2,"0")} / 0:12</time>
      </div>
    </div>
  );
}
