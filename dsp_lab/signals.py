"""Generate the notebook's discrete-time signal experiments."""

import numpy as np


def manual_dtft(samples, frequencies):
    """Evaluate the DTFT definition at each angular frequency (rad/sample)."""
    spectrum = np.zeros(len(frequencies), dtype=complex)
    for k, frequency in enumerate(frequencies):
        for n, sample in enumerate(samples):
            spectrum[k] += sample * np.exp(-1j * frequency * n)
    return spectrum


def first_order_system(samples, feedback):
    """Implement y[n] = x[n] + feedback * y[n-1] with zero initial state."""
    output = np.empty_like(samples, dtype=float)
    previous = 0.0
    for n, sample in enumerate(samples):
        previous = sample + feedback * previous
        output[n] = previous
    return output


def run_experiments():
    """Return reproducible results for DTFT, convolution, and feedback."""
    # Match the notebook's seeded sequence of Gaussian noise.
    rng = np.random.RandomState(0)
    n = np.arange(64)
    tones = (0.10, 0.25)
    samples = (
        np.sin(2 * np.pi * tones[0] * n)
        + 0.5 * np.sin(2 * np.pi * tones[1] * n)
        + 0.3 * rng.standard_normal(len(n))
    )
    frequencies = np.linspace(-np.pi, np.pi, 512)
    dtft = manual_dtft(samples, frequencies)
    fft_bins = 2 * np.pi * n / len(n)

    n2 = np.arange(50)
    noisy = np.sin(2 * np.pi * 0.05 * n2) + 0.4 * rng.standard_normal(len(n2))
    kernel = np.ones(5) / 5
    linear = np.convolve(noisy, kernel)

    # Padding to N + M - 1 prevents the tail from wrapping to the start.
    length = len(linear)
    padded = np.fft.ifft(np.fft.fft(noisy, length) * np.fft.fft(kernel, length)).real
    circular = np.fft.ifft(np.fft.fft(noisy) * np.fft.fft(kernel, len(noisy))).real
    wrap_error = linear[:len(noisy)] - circular

    feedback = 0.8
    impulse = np.zeros(30)
    impulse[0] = 1
    return {
        "dtft": {
            "samples": samples.tolist(),
            "frequencies": frequencies.tolist(),
            "magnitude": np.abs(dtft).tolist(),
            "phase": np.angle(dtft).tolist(),
            "tones": list(tones),
            "matches_fft": bool(np.allclose(manual_dtft(samples, fft_bins), np.fft.fft(samples))),
        },
        "convolution": {
            "linear": linear.tolist(),
            "padded": padded.tolist(),
            "wrap_error": wrap_error.tolist(),
            "max_error": float(np.max(np.abs(wrap_error))),
            "matches_linear": bool(np.allclose(linear, padded)),
        },
        "feedback": {
            "input": noisy.tolist(),
            "output": first_order_system(noisy, feedback).tolist(),
            "matches_impulse": bool(
                np.allclose(first_order_system(impulse, feedback), feedback ** np.arange(len(impulse)))
            ),
        },
    }
