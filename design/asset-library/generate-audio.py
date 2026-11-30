"""Generate an original, quiet, seamless chamber chime loop for demo previews."""
import math
import struct
import wave
from pathlib import Path

RATE = 16_000
SECONDS = 8
NOTES = [261.626, 329.628, 391.995, 440, 391.995, 329.628]
STARTS = [0.25, 1.15, 2.05, 3.25, 4.65, 5.65]

destination = Path(__file__).resolve().parents[2] / 'public/audio/studio-chimes.wav'
destination.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(destination), 'wb') as audio:
    audio.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
    samples = bytearray()
    for frame in range(RATE * SECONDS):
        time = frame / RATE
        value = 0.0
        for start, frequency in zip(STARTS, NOTES):
            age = time - start
            if 0 <= age <= 2.0:
                envelope = min(age / .045, 1) * math.exp(-age * 2.65) * min((2 - age) / .2, 1)
                tone = math.sin(math.tau * frequency * age) + .22 * math.sin(math.tau * (frequency * 2) * age)
                value += .13 * envelope * tone
        samples.extend(struct.pack('<h', round(value * 32767)))
    audio.writeframes(samples)
