# DSP Lab

DSP Lab is a local browser app for learning digital signal processing (DSP). It brings the original project's six experiments together in three views. The original team voice recording and leaf photo load as the default inputs.

## Run the app

Install Python 3.11 or newer. From the project folder, create a virtual environment and install the dependencies.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

On Windows PowerShell, activate the environment with `.venv\Scripts\Activate.ps1`. On macOS or Linux, use `python3` to create the virtual environment if `python` is unavailable.

Open [DSP Lab in your browser](http://127.0.0.1:8000). To use a different port, run `python app.py --port 8080`. Press Ctrl+C in the terminal to stop the app.

## Try the experiments

| View | What to try | What to look for |
| --- | --- | --- |
| **Audio** | Start with the sample voice. Compare the original, the version with simulated 50 Hz hum, and the filtered result. | The hum appears as a narrow peak near 50 Hz. The notch filter attenuates that band. |
| **Images** | Start with the leaf photo. Change the cutoff between 10, 30, and 60 frequency bins, then compare the striped and restored images. | Low-pass filtering keeps smooth areas. High-pass filtering emphasizes edges. A pair of notches removes the simulated stripe frequencies. |
| **Signals** | Inspect the manual DTFT, the two convolution methods, and the difference equation. | The manual DTFT matches the FFT at its sample frequencies. Zero-padding prevents convolution wrap-around, and the impulse response decays as `0.8ⁿ`. |

### Use your own media

- **Audio** — Choose **Record voice**, allow microphone access in your browser, and choose **Stop recording** when finished. You can also choose **Upload audio** for a PCM or float WAV file, MP3, or another format your browser can decode. Audio must be between 0.25 and 60 seconds long and no larger than 20 MB. The app analyzes a peak-normalized mono mix.
- **Photo** — Choose **Upload photo** with a JPEG, PNG, or WebP. The app accepts files up to 20 MB and 25 megapixels. Each photo is resized to 256 × 256 grayscale for the frequency experiments.
- **Compare and download** — New recordings start with the hum simulation off so you can inspect the input as recorded and hear the effect of a 50 Hz notch. Turn on **Simulate 50 Hz hum** for a controlled comparison. The Audio and Images views offer downloads of the filtered WAV and restored PNG. Choose **Use original sample** to return to the built-in input.

The server runs on your computer and processes media in memory. The microphone requires browser permission and a [secure context](https://www.w3.org/TR/mediacapture-streams/#dom-mediadevices-getusermedia). Use the local URL printed by the server.

### Results from the original samples

| Experiment | Result |
| --- | --- |
| Voice recording | The strongest peak in the hum band is at 50.08 Hz. The peak level near the notch drops by 32.8 dB after filtering. SNR rises from 5.8 dB to 22.8 dB. |
| Leaf photo | Removing the simulated stripes lowers mean squared error from 788.05 to 4.46. PSNR rises from 19.17 dB to 41.64 dB. |

## Read the code

| Path | Role |
| --- | --- |
| [`app.py`](app.py) | Starts the local server. |
| [`dsp_lab/audio.py`](dsp_lab/audio.py) | Decodes WAV files, calculates spectra, and designs and applies the notch filter. |
| [`dsp_lab/images.py`](dsp_lab/images.py) | Calculates the 2D Fourier transform, applies frequency masks, and measures restoration quality. |
| [`dsp_lab/signals.py`](dsp_lab/signals.py) | Implements the manual DTFT, convolution comparison, and feedback system. |
| [`dsp_lab/web.py`](dsp_lab/web.py) and [`web/`](web/) | Connect the numerical functions to the browser interface, charts, microphone, and downloads. |
| [`audio.wav`](audio.wav) and [`image.png`](image.png) | Default inputs from the original project. |
| [`dsp_project.ipynb`](dsp_project.ipynb) and [`DSP_Project_Guide.md`](DSP_Project_Guide.md) | Original notebook and assignment reference. The original example outputs are [`noisy.wav`](noisy.wav) and [`filtered.wav`](filtered.wav). |

## Team

- Ahmed Mohamed Ramadan — 212300037
- Omar Ashraf Abdelhady — 212231416
- Abdullah Hussein Sayed — 212300261
- Youssef Nasser Sayed Ahmed — 212300554
