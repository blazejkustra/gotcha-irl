import math
import random
import struct
import wave
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets" / "sounds"
RATE = 44100
PEAK = 10 ** (-6 / 20)
NOTE_OFFSETS = {"C": -9, "D": -7, "E": -5, "F": -4, "G": -2, "A": 0, "B": 2}


def note(name):
    letter, rest = name[0], name[1:]
    shift = rest.count("#") - rest.count("b")
    octave = int(rest.strip("#b"))
    semitones = NOTE_OFFSETS[letter] + shift + (octave - 4) * 12
    return 440.0 * 2 ** (semitones / 12)


def square(phase, duty):
    return 1.0 if phase % 1.0 < duty else -1.0


def triangle(phase, _duty):
    p = phase % 1.0
    return 4 * p - 1 if p < 0.5 else 3 - 4 * p


WAVES = {"square": square, "triangle": triangle}


def envelope(i, length, attack, release):
    a = max(1, int(attack * RATE))
    r = max(1, int(release * RATE))
    if i < a:
        return i / a
    if i > length - r:
        return max(0.0, (length - i) / r)
    return 1.0


class Track:
    def __init__(self, seconds):
        self.samples = [0.0] * int(seconds * RATE)

    def add(self, start, values):
        offset = int(start * RATE)
        for i, value in enumerate(values):
            if offset + i < len(self.samples):
                self.samples[offset + i] += value

    def tone(self, start, duration, freq, wave="square", volume=0.5, duty=0.5,
             attack=0.004, release=0.03, slide_to=None, vibrato=0.0):
        length = int(duration * RATE)
        shape = WAVES[wave]
        phase = 0.0
        values = []
        for i in range(length):
            t = i / length
            current = freq if slide_to is None else freq * (slide_to / freq) ** t
            if vibrato:
                current *= 1 + vibrato * math.sin(2 * math.pi * 6 * i / RATE) * min(1.0, t * 3)
            phase += current / RATE
            values.append(shape(phase, duty) * volume * envelope(i, length, attack, release))
        self.add(start, values)

    def notes(self, start, step, names, gap=0.0, **options):
        for index, name in enumerate(names):
            if name:
                self.tone(start + index * step, step - gap, note(name), **options)

    def noise(self, start, duration, volume=0.4, rate=8000, attack=0.002, release=0.05,
              rate_to=None, seed=7):
        rng = random.Random(seed)
        length = int(duration * RATE)
        held, counter = 0.0, 0.0
        values = []
        for i in range(length):
            current = rate if rate_to is None else rate * (rate_to / rate) ** (i / length)
            counter += current / RATE
            if counter >= 1.0:
                counter -= int(counter)
                held = rng.uniform(-1.0, 1.0)
            values.append(held * volume * envelope(i, length, attack, release))
        self.add(start, values)


def one_pole(samples, alpha):
    out, state = [], 0.0
    for value in samples:
        state += alpha * (value - state)
        out.append(state)
    return out


def lowpass(samples, cutoff):
    alpha = 1 - math.exp(-2 * math.pi * cutoff / RATE)
    return one_pole(one_pole(samples, alpha), alpha)


def write(name, track, cutoff=6000, loop=False):
    samples = lowpass(track.samples, cutoff)
    if loop:
        samples = lowpass(track.samples + track.samples, cutoff)[len(track.samples):]
    peak = max(abs(v) for v in samples) or 1.0
    frames = b"".join(struct.pack("<h", int(v / peak * PEAK * 32767)) for v in samples)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(frames)


def tap():
    track = Track(0.04)
    track.tone(0, 0.04, note("D6"), duty=0.25, attack=0.002, release=0.02, slide_to=note("A6"))
    return track


def back():
    track = Track(0.07)
    track.tone(0, 0.07, note("A5"), duty=0.25, attack=0.002, release=0.03, slide_to=note("D5"))
    return track


def toggle():
    track = Track(0.09)
    track.tone(0, 0.04, note("E5"), duty=0.25, release=0.01)
    track.tone(0.045, 0.045, note("B5"), duty=0.25, release=0.025)
    return track


def scan_tick():
    track = Track(0.022)
    track.tone(0, 0.022, note("E7"), wave="triangle", attack=0.001, release=0.015)
    track.tone(0, 0.012, note("E6"), duty=0.125, volume=0.25, attack=0.001, release=0.008)
    return track


def scan_complete():
    track = Track(0.62)
    track.notes(0, 0.07, ["C5", "E5", "G5", "C6", "E6"], gap=0.01, duty=0.25, volume=0.45)
    track.tone(0.35, 0.27, note("G6"), duty=0.25, volume=0.4, release=0.2, vibrato=0.01)
    track.notes(0, 0.14, ["C4", "G4"], wave="triangle", volume=0.5)
    track.tone(0.28, 0.34, note("C4"), wave="triangle", volume=0.5, release=0.25)
    return track


def processing_loop():
    step = 0.125
    track = Track(16 * step)
    bass = ["A2", None, "A3", None, "F2", None, "F3", None, "C3", None, "C4", None, "G2", None, "G3", None]
    lead = ["E5", "A5", "C6", "A5", "C5", "F5", "A5", "F5", "E5", "G5", "C6", "G5", "D5", "G5", "B5", "G5"]
    track.notes(0, step, bass, gap=0.02, wave="triangle", volume=0.55, release=0.04)
    track.notes(0, step, lead, gap=0.03, duty=0.125, volume=0.16, release=0.05)
    return track


def fanfare(seconds, lead, step, chord, bass, duty=0.25, shimmer=None, sparkle=False):
    track = Track(seconds)
    track.notes(0, step, lead, gap=0.015, duty=duty, volume=0.42)
    hold_start = len(lead) * step
    hold = seconds - hold_start
    for index, name in enumerate(chord):
        track.tone(hold_start, hold, note(name), duty=duty if index == 0 else 0.5,
                   volume=0.36 if index == 0 else 0.16, release=hold * 0.7, vibrato=0.008)
    track.tone(0, hold_start, note(bass), wave="triangle", volume=0.5, release=0.02)
    track.tone(hold_start, hold, note(bass), wave="triangle", volume=0.55, release=hold * 0.6)
    if shimmer:
        track.notes(hold_start, 0.05, shimmer, gap=0.01, wave="triangle", volume=0.22, release=0.03)
    if sparkle:
        track.noise(hold_start, 0.35, volume=0.08, rate=16000, release=0.3)
    return track


def reveal_common():
    return fanfare(0.6, ["G5"], 0.1, ["C6"], "C4")


def reveal_uncommon():
    return fanfare(0.8, ["C5", "E5", "G5"], 0.08, ["C6", "G5"], "C4")


def reveal_rare():
    return fanfare(1.1, ["C5", "E5", "G5", "C6", "E6"], 0.075, ["G6", "E6"], "C4",
                   shimmer=["C7", "G6", "E7"])


def reveal_epic():
    return fanfare(1.5, ["A4", "C5", "E5", "A5", "C6", "E6"], 0.08, ["A6", "E6", "C6"], "A3",
                   duty=0.125, shimmer=["E7", "C7", "A6", "E7", "A7"])


def reveal_legendary():
    track = fanfare(1.9, ["G5", "G5", "G5", "C6", None, "E6", "D6"], 0.1, ["G6", "D6", "B5"], "G3",
                    shimmer=["D7", "B6", "G6", "D7", "G7", "B7"], sparkle=True)
    track.notes(0, 0.1, ["G3", "G3", "G3", "C4", None, "E4", "D4"], wave="triangle", volume=0.3)
    return track


def reveal_mythic():
    lead = ["C5", "E5", "G5", "B5", "D6", "F#6", "A6", None, "G6", "B6"]
    track = fanfare(2.2, lead, 0.075, ["D7", "A6", "F#6", "D6"], "D3", duty=0.125,
                    shimmer=["A7", "F#7", "D7", "A6", "F#7", "A7", "D7", "F#7", "A7", "D8"],
                    sparkle=True)
    track.tone(0, 0.75, note("D2"), wave="triangle", volume=0.3, slide_to=note("D3"))
    return track


def card_flip():
    track = Track(0.22)
    track.noise(0, 0.18, volume=0.45, rate=3000, rate_to=14000, attack=0.08, release=0.09)
    track.tone(0.19, 0.03, note("C7"), duty=0.25, volume=0.35, attack=0.001, release=0.02)
    track.noise(0.19, 0.02, volume=0.3, rate=20000, attack=0.001, release=0.015, seed=3)
    return track


def error():
    track = Track(0.32)
    track.tone(0, 0.13, note("E4"), duty=0.5, volume=0.4, release=0.03)
    track.tone(0, 0.13, note("E4") * 1.006, duty=0.25, volume=0.15, release=0.03)
    track.tone(0.15, 0.17, note("B3"), duty=0.5, volume=0.4, release=0.08)
    track.tone(0.15, 0.17, note("B3") * 1.006, duty=0.25, volume=0.15, release=0.08)
    return track


def delete():
    track = Track(0.3)
    track.tone(0, 0.28, note("E5"), duty=0.25, volume=0.4, release=0.1, slide_to=note("E2"))
    track.noise(0.05, 0.25, volume=0.2, rate=6000, rate_to=1200, release=0.15)
    return track


def shutter():
    track = Track(0.16)
    track.noise(0, 0.035, volume=0.5, rate=18000, attack=0.001, release=0.025, seed=11)
    track.tone(0, 0.012, note("A6"), duty=0.25, volume=0.25, attack=0.001, release=0.008)
    track.noise(0.07, 0.07, volume=0.4, rate=12000, rate_to=5000, attack=0.001, release=0.05, seed=12)
    return track


SOUNDS = {
    "tap": tap,
    "back": back,
    "toggle": toggle,
    "scan-tick": scan_tick,
    "scan-complete": scan_complete,
    "reveal-common": reveal_common,
    "reveal-uncommon": reveal_uncommon,
    "reveal-rare": reveal_rare,
    "reveal-epic": reveal_epic,
    "reveal-legendary": reveal_legendary,
    "reveal-mythic": reveal_mythic,
    "card-flip": card_flip,
    "error": error,
    "delete": delete,
    "shutter": shutter,
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, build in SOUNDS.items():
        write(name, build())
    write("processing-loop", processing_loop(), cutoff=4000, loop=True)


if __name__ == "__main__":
    main()
