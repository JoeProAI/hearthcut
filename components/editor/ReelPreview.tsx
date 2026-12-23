"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play, Volume2, VolumeX } from "lucide-react";

export function ReelPreview({ open }: {open:()=>void}) {
  const chapters = ["Cape light","First steps","Whitewater","Afterglow"];
  const video = useRef<HTMLVideoElement>(null);
  const [playing, play] = useState(false);
  const [muted, mute] = useState(true);
  const [time, seek] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) video.current?.pause();
    else
      void video.current?.play().catch(()=>play(false));
  },[]);
  return (
    <div className="reel-preview" role="group" aria-label="Pacific Drift generated with Muse Video 2">
      <video ref={video} poster="/reel/pacific-drift-poster.jpg" autoPlay playsInline muted={muted} loop preload="auto" src="/reel/pacific-drift-preview.mp4"
        onPlay={()=>play(true)} onPause={()=>play(false)}
        onTimeUpdate={event=>seek(event.currentTarget.currentTime)} />
      <div className="reel-control">
        <button className="previewToggle" aria-label={playing?"Pause reel":"Play reel"}
          onClick={()=>{const el=video.current;if(el) { if(playing) el.pause(); else void el.play().catch(()=>play(false)); }}}>
          {playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}
        </button>
        <div className="reel-name"><small>MUSE VIDEO 2</small><strong>Pacific Drift</strong></div>
        <button className="previewToggle" aria-label={muted?"Hear surf":"Mute surf"} onClick={()=>mute(!muted)}>
          {muted?<VolumeX/>:<Volume2/>}
        </button>
        <button className="try-reel" onClick={open}>Edit reel <ArrowUpRight size={17}/></button>
      </div>
      <div className="chapter-bar">
        {chapters.map((title,i)=>(
          <button key={title} title={title} aria-label={`Jump to ${title}`}
            aria-pressed={Math.min(3,Math.floor(time/3))===i}
            onClick={()=>{if(video.current) video.current.currentTime=i*3;}}>
            <span style={{display:"block"}}><i style={{width:Math.max(0,Math.min(100,(time-i*3)*100/3))+"%"}}/></span>
          </button>
        ))}
        <time>0:{String(Math.floor(time)).padStart(2,"0")} / 0:12</time>
      </div>
    </div>
  );
}
