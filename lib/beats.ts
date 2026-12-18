/** Energy-flux transient detector. Hop is 10ms. Peaks closer than 0.28s collapse. */
export function detectBeats(samples: Float32Array, sampleRate: number): number[] {
  if (samples.length < sampleRate * 0.2 || sampleRate <= 0) return [];
  const hop = Math.max(1, Math.floor(sampleRate * 0.01));
  const energies: number[] = [];
  for (let index = 0; index + hop <= samples.length; index += hop) {
    let sum = 0;
    for (let offset = 0; offset < hop; offset += 1) {
      const sample = samples[index + offset];
      sum += sample * sample;
    }
    energies.push(Math.sqrt(sum / hop));
  }
  if (energies.length < 8) return [];
  const flux = energies.map((energy, index) => Math.max(0, energy - (index > 0 ? energies[index - 1] : energy)));
  const mean = flux.reduce((total, value) => total + value, 0) / flux.length;
  let variance = 0;
  for (const value of flux) variance += (value - mean) ** 2;
  const deviation = Math.sqrt(variance / flux.length);
  const threshold = mean + deviation * 1.05;
  const minGap = Math.floor(0.28 / 0.01);
  const beats: number[] = [];
  let last = -minGap;
  for (let index = 1; index < flux.length - 1; index += 1) {
    if (index - last < minGap) continue;
    const value = flux[index];
    if (value >= threshold && value >= flux[index - 1] && value >= flux[index + 1]) {
      beats.push(Math.round((index * hop * 1000) / sampleRate) / 1000);
      last = index;
    }
  }
  return beats;
}

export function waveformPeaks(samples: Float32Array, buckets: number): number[] {
  const count = Math.max(8, Math.floor(buckets));
  const size = Math.max(1, Math.floor(samples.length / count));
  const peaks: number[] = [];
  const stride = Math.max(1, Math.floor(size / 48));
  for (let bucket = 0; bucket < count; bucket += 1) {
    let peak = 0;
    const start = bucket * size;
    for (let index = 0; index < size; index += stride) {
      const sample = Math.abs(samples[start + index] ?? 0);
      if (sample > peak) peak = sample;
    }
    peaks.push(peak);
  }
  return peaks;
}
