"""Read WAV audio, analyze its spectrum, and apply a narrow hum filter."""

from dataclasses import dataclass
from io import BytesIO

import numpy as np
from scipy import signal
from scipy.io import wavfile

HUM_HZ = 50
NOTCH_BANDWIDTH_HZ = 10
MAX_DURATION = 60
MIN_DURATION = 0.25


@dataclass
class AudioAnalysis:
    rate: int
    original: np.ndarray
    with_hum: np.ndarray | None
    filtered: np.ndarray
    frequencies: np.ndarray
    spectra: dict[str, np.ndarray]
    peak_hz: float | None
    notch_hz: float
    tone_reduction_db: float | None
    noisy_snr_db: float | None
    filtered_snr_db: float | None
    response_hz: np.ndarray
    response_db: np.ndarray


def read_wav(contents):
    """Decode PCM or float WAV and peak-normalize its mono mix."""
    try:
        rate, samples = wavfile.read(BytesIO(contents))
    except (ValueError, EOFError, OSError) as error:
        raise ValueError("Choose a valid PCM or float WAV file.") from error
    if not 1_000 <= rate <= 192_000:
        raise ValueError("Audio must use a sample rate from 1,000 to 192,000 Hz.")
    if not MIN_DURATION <= len(samples) / rate <= MAX_DURATION:
        raise ValueError("Audio must be between 0.25 and 60 seconds long.")
    if samples.ndim == 2 and not 1 <= samples.shape[1] <= 8:
        raise ValueError("Audio must have between one and eight channels.")

    audio = samples.astype(np.float64)
    if samples.dtype == np.uint8:
        audio -= 128
    if not np.isfinite(audio).all():
        raise ValueError("The audio contains invalid sample values.")
    peak = np.max(np.abs(audio))
    if peak:
        # Scale before averaging so large floating-point values cannot overflow.
        audio /= peak
    if audio.ndim == 2:
        audio = audio.mean(axis=1)
        peak = np.max(np.abs(audio))
        if peak:
            audio /= peak
    return rate, audio


def wav_bytes(rate, samples, gain=1):
    """Encode a mono 16-bit WAV using a gain shared with the comparison clips."""
    output = BytesIO()
    wavfile.write(output, rate, np.rint(np.clip(samples * gain, -1, 1) * 32767).astype(np.int16))
    return output.getvalue()


def amplitude_spectrum(samples):
    """Return the one-sided FFT magnitude in normalized amplitude units."""
    amplitudes = 2 * np.abs(np.fft.rfft(samples)) / len(samples)
    amplitudes[0] /= 2
    if len(samples) % 2 == 0:
        amplitudes[-1] /= 2
    return amplitudes


def notch_coefficients(rate, centre):
    """Place conjugate zeros on the unit circle and stable poles just inside it."""
    radius = 1 - np.pi * NOTCH_BANDWIDTH_HZ / rate
    cosine = np.cos(2 * np.pi * centre / rate)
    b = np.array([1, -2 * cosine, 1])
    a = np.array([1, -2 * radius * cosine, radius ** 2])
    return b * (a.sum() / b.sum()), a  # Unity gain at DC.


def snr_db(reference, comparison):
    """Return SNR when both reference and error have nonzero energy."""
    reference_power = np.sum(reference ** 2)
    error_power = np.sum((reference - comparison) ** 2)
    if reference_power == 0 or error_power == 0:
        return None
    return float(10 * np.log10(reference_power / error_power))


def analyze_audio(rate, original, simulate_hum, *, match_notebook=False):
    """Compare the input and notch-filtered audio, with optional controlled hum."""
    frequencies = np.fft.rfftfreq(len(original), 1 / rate)
    with_hum = None
    if simulate_hum:
        radians_per_sample = 2 * np.pi * HUM_HZ / rate
        with_hum = original + 0.10 * np.sin(radians_per_sample * np.arange(len(original)))
    before = with_hum if with_hum is not None else original

    spectra = {"Original": amplitude_spectrum(original)}
    if simulate_hum:
        spectra["With hum"] = amplitude_spectrum(before)
    before_spectrum = spectra["With hum" if simulate_hum else "Original"]
    band = (frequencies >= 40) & (frequencies <= 70)
    peak_index = np.argmax(before_spectrum[band])
    peak_hz = float(frequencies[band][peak_index]) if before_spectrum[band][peak_index] > 1e-12 else None

    # The original experiment tuned the filter to its measured peak. For other
    # inputs, use the known 50 Hz target so speech peaks do not steer the notch.
    notch_hz = peak_hz if match_notebook and simulate_hum and peak_hz is not None else float(HUM_HZ)
    b, a = notch_coefficients(rate, notch_hz)
    filtered = signal.lfilter(b, a, before)
    spectra["Filtered"] = amplitude_spectrum(filtered)

    near_notch = np.abs(frequencies - notch_hz) <= 3
    tone_before = float(np.max(before_spectrum[near_notch]))
    tone_after = float(np.max(spectra["Filtered"][near_notch]))
    reduction = 20 * np.log10(tone_before / max(tone_after, 1e-12)) if tone_before > 1e-12 else None

    response_hz = np.unique(np.append(np.linspace(0, 300, 600), notch_hz))
    _, response = signal.freqz(b, a, worN=response_hz, fs=rate)
    return AudioAnalysis(
        rate=rate,
        original=original,
        with_hum=with_hum,
        filtered=filtered,
        frequencies=frequencies,
        spectra=spectra,
        peak_hz=peak_hz,
        notch_hz=notch_hz,
        tone_reduction_db=float(reduction) if reduction is not None else None,
        noisy_snr_db=snr_db(original, before) if simulate_hum else None,
        filtered_snr_db=snr_db(original, filtered) if simulate_hum else None,
        response_hz=response_hz,
        response_db=20 * np.log10(np.maximum(np.abs(response), 1e-6)),
    )
