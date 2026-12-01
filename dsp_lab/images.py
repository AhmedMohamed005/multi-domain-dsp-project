"""Run the notebook's 2D frequency filters on a grayscale photo."""

from io import BytesIO

import cv2
import numpy as np
from PIL import Image, UnidentifiedImageError

IMAGE_SIZE = 256
MAX_PIXELS = 25_000_000
CUTOFFS = (10, 30, 60)


def read_photo(contents):
    """Read a JPEG, PNG, or WebP and resize its grayscale version."""
    try:
        with Image.open(BytesIO(contents), formats=("JPEG", "PNG", "WEBP")) as photo:
            if photo.width * photo.height > MAX_PIXELS:
                raise ValueError("Choose a photo with no more than 25 megapixels.")
    except Image.DecompressionBombError as error:
        raise ValueError("Choose a photo with no more than 25 megapixels.") from error
    except (UnidentifiedImageError, OSError, SyntaxError) as error:
        raise ValueError("Choose a valid JPEG, PNG, or WebP photo.") from error
    try:
        grayscale = cv2.imdecode(np.frombuffer(contents, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    except cv2.error as error:
        raise ValueError("The photo could not be decoded.") from error
    if grayscale is None:
        raise ValueError("The photo could not be decoded.")
    return cv2.resize(grayscale, (IMAGE_SIZE, IMAGE_SIZE)).astype(np.float64)


def inverse_spectrum(centred):
    """Turn a centred spectrum back into real spatial data."""
    return np.fft.ifft2(np.fft.ifftshift(centred)).real


def image_quality(reference, comparison):
    """Measure mean squared error and peak signal-to-noise ratio at 8-bit scale."""
    mse = float(np.mean((reference - np.clip(comparison, 0, 255)) ** 2))
    psnr = float(10 * np.log10(255 ** 2 / mse)) if mse > 0 else None
    return {"mse": mse, "psnr": psnr}


def analyze_photo(original):
    """Separate spatial frequencies, then remove a simulated stripe pattern."""
    rows, columns = original.shape
    yy, xx = np.ogrid[:rows, :columns]
    centred = np.fft.fftshift(np.fft.fft2(original))
    distance = np.hypot(yy - rows // 2, xx - columns // 2)

    low_pass = {}
    high_pass = {}
    for cutoff in CUTOFFS:
        low_mask = distance <= cutoff
        low_pass[str(cutoff)] = inverse_spectrum(centred * low_mask)
        high_pass[str(cutoff)] = np.abs(inverse_spectrum(centred * ~low_mask))

    # A real sinusoid produces a symmetric pair of frequency spikes.
    u, v, amplitude, radius = 30, 20, 40, 5
    noisy = original + amplitude * np.sin(2 * np.pi * (u * xx / columns + v * yy / rows))
    noisy_spectrum = np.fft.fftshift(np.fft.fft2(noisy))
    notch_mask = np.ones_like(original, dtype=bool)
    spots = []
    for sign in (-1, 1):
        x, y = columns // 2 + sign * u, rows // 2 + sign * v
        spots.append((x, y))
        notch_mask[(xx - x) ** 2 + (yy - y) ** 2 <= radius ** 2] = False
    restored = inverse_spectrum(noisy_spectrum * notch_mask)
    return {
        "original": original,
        "spectrum": np.log1p(np.abs(centred)),
        "low_pass": low_pass,
        "high_pass": high_pass,
        "noisy": noisy,
        "noisy_spectrum": np.log1p(np.abs(noisy_spectrum)),
        "notch_mask": 255 * notch_mask,
        "restored": restored,
        "spots": spots,
        "spot_radius": radius,
        "noisy_quality": image_quality(original, noisy),
        "restored_quality": image_quality(original, restored),
    }
