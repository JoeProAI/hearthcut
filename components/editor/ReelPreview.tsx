"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play, Volume2, VolumeX } from "lucide-react";

export function ReelPreview({ open }: {open:()=>void}) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, play] = useState(false);
  const [muted, mute] = useState(true);
  const [time, seek] = useState(0);
  useEffect(() => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      void video.current?.play().catch(()=>play(false));
  },[]);
  return (
    <div className="reel-preview" role="group" aria-label="Pacific Drift generated with Muse Video 2">
      <video ref={video} playsInline muted={muted} loop preload="auto" src="/reel/pacific-drift-muse-2.mp4"
        onPlay={()=>play(true)} onPause={()=>play(false)}
        onTimeUpdate={event=>seek(event.currentTarget.currentTime)} />
      <div className="reel-control">
        <button className="previewToggle" aria-label={playing?"Pause shot":"Play shot"}
          onClick={()=>{const el=video.current;if(el) { if(playing) el.pause(); else void el.play().catch(()=>play(false)); }}}>
          {playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}
        </button>
        <div className="reel-name"><small>MUSE VIDEO 2</small><strong>Pacific Drift</strong></div>
        <button className="previewToggle" aria-label={muted?"Hear surf":"Mute surf"} onClick={()=>mute(!muted)}>
          {muted?<VolumeX/>:<Volume2/>}
        </button>
        <button className="try-reel" onClick={open}>Edit shot <ArrowUpRight size={17}/></button>
      </div>
      <div className="chapter-bar">
        <progress aria-label="Shot playback" value={time} max={5} style={{width:"100%",height:5,accentColor:"#95e8ff"}}/>
        <time>0:0{Math.min(5,Math.floor(time))} / 0:05</time>
      </div>
    </div>
  );
}
