"""Beat grid helper. Standard library only. Optional librosa is used when present."""
import json
import math
import struct
import sys
import wave
from pathlib import Path


def read_wav(path):
    with wave.open(path, "rb") as handle:
        channels = handle.getnchannels()
        rate = handle.getframerate()
        width = handle.getsampwidth()
        frames = handle.readframes(handle.getnframes())
    if width != 2:
        raise SystemExit("WAV must be 16-bit PCM")
    samples = []
    step = width * channels
    for index in range(0, len(frames), step):
        value = struct.unpack_from("<h", frames, index)[0] / 32768.0
        samples.append(value)
    return samples, rate


def detect_beats(samples, rate):
    hop = max(1, int(rate * 0.01))
    energies = []
    for index in range(0, len(samples) - hop + 1, hop):
        window = samples[index : index + hop]
        energies.append(math.sqrt(sum(sample * sample for sample in window) / hop))
    if len(energies) < 8:
        return []
    flux = [max(0.0, energy - (energies[i - 1] if i else energy)) for i, energy in enumerate(energies)]
    mean = sum(flux) / len(flux)
    variance = sum((value - mean) ** 2 for value in flux) / len(flux)
    threshold = mean + math.sqrt(variance) * 1.05
    min_gap = int(0.28 / 0.01)
    beats = []
    last = -min_gap
    for index in range(1, len(flux) - 1):
        if index - last < min_gap:
            continue
        value = flux[index]
        if value >= threshold and value >= flux[index - 1] and value >= flux[index + 1]:
            beats.append(round(index * hop / rate, 3))
            last = index
    return beats


def estimate_bpm(beats, fallback=120):
    gaps = [beats[i] - beats[i - 1] for i in range(1, len(beats)) if 0.28 <= beats[i] - beats[i - 1] <= 1.2]
    if not gaps:
        return fallback
    gaps.sort()
    bpm = 60.0 / gaps[len(gaps) // 2]
    while bpm < 70:
        bpm *= 2
    while bpm > 180:
        bpm /= 2
    return int(round(bpm))


def maybe_librosa(path):
    try:
        import librosa  # type: ignore
    except Exception:
        return None
    audio, rate = librosa.load(path, sr=22050, mono=True)
    tempo, frames = librosa.beat.beat_track(y=audio, sr=rate)
    beats = [round(float(time), 3) for time in librosa.frames_to_time(frames, sr=rate)]
    return {"bpm": int(round(float(tempo))), "beats": beats, "durationSec": round(len(audio) / rate, 3), "engine": "librosa"}


def analyze(path):
    rich = maybe_librosa(path)
    if rich:
        return rich
    samples, rate = read_wav(path)
    beats = detect_beats(samples, rate)
    return {
        "bpm": estimate_bpm(beats),
        "beats": beats,
        "durationSec": round(len(samples) / rate, 3),
        "engine": "stdlib",
    }


def main():
    if len(sys.argv) < 3:
        raise SystemExit("usage: beat_analyze.py input.wav output.json")
    result = analyze(sys.argv[1])
    Path(sys.argv[2]).write_text(json.dumps(result), encoding="utf8")


if __name__ == "__main__":
    main()
