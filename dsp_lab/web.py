"""Translate experiment results into data for the browser interface."""

import asyncio
from base64 import b64encode
from pathlib import Path

import cv2
import numpy as np
from tornado.web import Application, HTTPError, RequestHandler, StaticFileHandler

from .audio import analyze_audio, read_wav, wav_bytes
from .images import analyze_photo, read_photo
from .signals import run_experiments

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
SAMPLES = {"audio": ROOT / "audio.wav", "image": ROOT / "image.png"}
MAX_UPLOAD_BYTES = 20 * 1024 * 1024


def data_url(mime, contents):
    return f"data:{mime};base64,{b64encode(contents).decode('ascii')}"


def spectrum_plot(analysis, upper_hz=None):
    frequencies = analysis.frequencies
    length = len(frequencies) if upper_hz is None else np.searchsorted(frequencies, upper_hz, side="right")
    values = {label: amplitudes[:length] for label, amplitudes in analysis.spectra.items()}
    if length > 850:
        # Pick the strongest bins in each bucket so narrow spectral peaks survive.
        strongest = np.maximum.reduce(list(values.values()))
        edges = np.linspace(0, length, 426, dtype=int)
        peaks = [lo + np.argmax(strongest[lo:hi]) for lo, hi in zip(edges[:-1], edges[1:])]
        midpoints = (edges[:-1] + edges[1:] - 1) // 2
        indices = np.unique(np.r_[0, peaks, midpoints, length - 1])
    else:
        indices = np.arange(length)
    return {
        "x": frequencies[indices].round(3).tolist(),
        "series": {name: data[indices].round(7).tolist() for name, data in values.items()},
    }


def audio_payload(contents, simulate_hum, sample):
    rate, samples = read_wav(contents)
    analysis = analyze_audio(rate, samples, simulate_hum, match_notebook=sample)
    clips = {"Original": analysis.original}
    if analysis.with_hum is not None:
        clips["With hum"] = analysis.with_hum
    clips["Filtered"] = analysis.filtered

    # The same playback gain preserves relative loudness without clipping.
    gain = 1 / max(1, *(np.max(np.abs(clip)) for clip in clips.values()))
    end = min(len(samples), round(rate * 0.05))
    indices = np.linspace(0, end - 1, min(end, 700), dtype=int)
    return {
        "sample_rate": rate,
        "duration": len(samples) / rate,
        "peak_hz": analysis.peak_hz,
        "notch_hz": analysis.notch_hz,
        "tone_reduction_db": analysis.tone_reduction_db,
        "noisy_snr_db": analysis.noisy_snr_db,
        "filtered_snr_db": analysis.filtered_snr_db,
        "waveform": {
            "x": (1000 * indices / rate).round(4).tolist(),
            "series": {name: clip[indices].round(5).tolist() for name, clip in clips.items()},
        },
        "hum_spectrum": spectrum_plot(analysis, 300),
        "full_spectrum": spectrum_plot(analysis),
        "response": {
            "x": analysis.response_hz.round(4).tolist(),
            "series": {"Notch response": analysis.response_db.round(3).tolist()},
        },
        "clips": {name: data_url("audio/wav", wav_bytes(rate, clip, gain)) for name, clip in clips.items()},
    }


def png_preview(values, *, stretch=False, spots=(), radius=0):
    if stretch:
        values = cv2.normalize(values, None, 0, 255, cv2.NORM_MINMAX)
    pixels = np.rint(np.clip(values, 0, 255)).astype(np.uint8)
    if spots:
        pixels = cv2.cvtColor(pixels, cv2.COLOR_GRAY2BGR)
        for location in spots:
            cv2.circle(pixels, location, radius + 2, (83, 192, 253), 1, cv2.LINE_AA)
    return data_url("image/png", cv2.imencode(".png", pixels)[1].tobytes())


def image_payload(contents):
    result = analyze_photo(read_photo(contents))
    return {
        "original": png_preview(result["original"]),
        "spectrum": png_preview(result["spectrum"], stretch=True),
        "low_pass": {cutoff: png_preview(values) for cutoff, values in result["low_pass"].items()},
        "high_pass": {cutoff: png_preview(values, stretch=True) for cutoff, values in result["high_pass"].items()},
        "noisy": png_preview(result["noisy"]),
        "noisy_spectrum": png_preview(
            result["noisy_spectrum"], stretch=True, spots=result["spots"], radius=result["spot_radius"]
        ),
        "notch_mask": png_preview(result["notch_mask"]),
        "restored": png_preview(result["restored"]),
        "noisy_quality": result["noisy_quality"],
        "restored_quality": result["restored_quality"],
    }


class IndexHandler(RequestHandler):
    def get(self):
        self.xsrf_token  # Set the cookie used by the browser's upload requests.
        self.set_header("Content-Type", "text/html; charset=UTF-8")
        self.set_header("Content-Security-Policy", (
            "default-src 'self'; img-src 'self' data: blob:; media-src blob:; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
        ))
        self.set_header("Cache-Control", "no-store")
        self.finish((WEB / "index.html").read_bytes())


class ExperimentHandler(RequestHandler):
    async def get(self, kind):
        if kind == "signals":
            self.finish(await asyncio.to_thread(run_experiments))
        else:
            await self.analyze(kind, SAMPLES[kind].read_bytes(), sample=True)

    async def post(self, kind):
        if kind == "signals":
            raise HTTPError(405)
        if not self.request.body:
            raise HTTPError(400, reason="Choose a file to analyze.")
        await self.analyze(kind, self.request.body, sample=False)

    async def analyze(self, kind, contents, *, sample):
        try:
            if kind == "audio":
                simulate = self.get_query_argument("hum", "1" if sample else "0") == "1"
                result = await asyncio.to_thread(audio_payload, contents, simulate, sample)
            else:
                result = await asyncio.to_thread(image_payload, contents)
        except ValueError as error:
            raise HTTPError(400, reason=str(error)) from error
        self.set_header("Cache-Control", "no-store")
        self.finish(result)

    def write_error(self, status_code, **kwargs):
        message = self._reason if status_code < 500 else "The analysis failed. Try again with a different file."
        self.finish({"error": message})


def make_app():
    return Application(
        [
            (r"/", IndexHandler),
            (r"/api/(audio|image|signals)", ExperimentHandler),
            (r"/assets/(app\.css|app\.js|charts\.js|media\.js)", StaticFileHandler, {"path": str(WEB)}),
        ],
        xsrf_cookies=True,
        xsrf_cookie_kwargs={"samesite": "Strict"},
        compress_response=True,
    )
