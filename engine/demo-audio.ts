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
    gain.gain.exponentialRampToValueAtTime(0.36, time + 0.008);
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
  // Soft fifths and a filtered swell, one chord per shot.
  const air = context.createBuffer(1, length, sampleRate);
  const samples = air.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    last = last * 0.93 + (Math.random() - 0.5) * 0.07;
    samples[i] =
      last * (0.35 + 0.24 * Math.sin((i / sampleRate) * 2.1)) * Math.min(1, i / sampleRate, (length - i) / sampleRate);
  }
  const wind = context.createBufferSource();
  wind.buffer = air;
  wind.connect(context.destination);
  wind.start();
  for (const [i, root] of [146.83, 110, 130.81, 98].entries()) {
    for (const ratio of [1, 1.5, 2, 3.01]) {
      const o = context.createOscillator(),
        g = context.createGain();
      o.frequency.value = root * ratio;
      const t = i * 3;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.075 / Math.sqrt(ratio), t + 0.45);
      g.gain.linearRampToValueAtTime(0, Math.min(durationSec, t + 4.4));
      o.connect(g).connect(context.destination);
      o.start(t);
      o.stop(t + 4.4);
    }
  }
  const rendered = await context.startRendering();
  const detected = detectBeats(rendered.getChannelData(0), rendered.sampleRate);
  return { buffer: rendered, beats: detected.length >= 6 ? detected : authored };
}
