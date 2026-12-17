"""Layer recorded CC0 transients, thunder and stone into two game one-shots."""
from hashlib import sha256
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy import signal


def render(root, recipe, name, rate=48000):
    layers = next(s["layers"] for s in recipe["sounds"] if s["id"] == name)
    sources = {s["id"]: s for s in recipe["sources"]}
    output = np.zeros(round(next(s["duration"] for s in recipe["sounds"] if s["id"] == name) * rate))
    for layer in layers:
        source = sources[layer["source"]]
        path = root / "source" / source["file"]
        if sha256(path.read_bytes()).hexdigest() != source["sha256"]:
            raise ValueError("Source mismatch " + str(path))
        data, sr = sf.read(path, always_2d=True)
        data = data.mean(axis=1)
        start, end = round(layer["start"] * sr), round(layer["end"] * sr)
        data = data[start:end]
        # Resampling changes the pitch and duration of the recorded material.
        length = round(len(data) * rate / sr / layer.get("speed", 1))
        data = signal.resample(data, length)
        if "band" in layer:
            sos = signal.butter(2, layer["band"], btype="bandpass", fs=rate, output="sos")
            data = signal.sosfilt(sos, data)
        peak = np.max(np.abs(data))
        if peak == 0:
            raise ValueError("Silent layer")
        data = data / peak * 10 ** (layer["db"] / 20)
        attack = min(len(data), round(layer.get("attack", 0.001) * rate))
        release = min(len(data), round(layer.get("release", 0.08) * rate))
        if attack:
            data[:attack] *= np.linspace(0, 1, attack)
        if release:
            data[-release:] *= np.linspace(1, 0, release) ** 2
        offset = round(layer["offset"] * rate)
        size = min(len(data), len(output) - offset)
        output[offset:offset + size] += data[:size]
    output *= 10 ** (-2 / 20) / np.max(np.abs(output))
    return output.astype("<f4").tobytes()
