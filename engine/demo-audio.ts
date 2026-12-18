import { detectBeats } from "@/lib/beats";

export async function synthesizeBeatBed(
  durationSec: number,
  bpm: number,
): Promise<{ buffer: AudioBuffer; beats: number[] }> {
  const sampleRate = 44100;
  const length = Math.ceil(sampleRate * durationSec);
  const context = new OfflineAudioContext(1, length, sampleRate);
  const interval = 60 / bpm;
  const authored: number[] = [];
  for (let time = 0; time < durationSec - 0.05; time += interval) {
    authored.push(Math.round(time * 1000) / 1000);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(148, time);
    oscillator.frequency.exponentialRampToValueAtTime(46, time + 0.11);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.9, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(time);
    oscillator.stop(time + 0.17);
  }
  const sub = context.createOscillator();
  const subGain = context.createGain();
  sub.frequency.value = 50;
  subGain.gain.value = 0.06;
  sub.connect(subGain).connect(context.destination);
  sub.start(0);
  sub.stop(durationSec);
  const rendered = await context.startRendering();
  const detected = detectBeats(rendered.getChannelData(0), rendered.sampleRate);
  return { buffer: rendered, beats: detected.length >= 6 ? detected : authored };
}
