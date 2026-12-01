/** Audio input, recording, playback, and charts. */
import { renderChart } from "./charts.js";
import { audioObjectUrl, prepareAudio, startRecording } from "./media.js";
import { byId, connectUpload, formatNumber, renderMetrics, requestAnalysis, setStatus, setText } from "./ui.js";

const sample = { name: "Original voice recording", wav: null };
let source = sample;
let simulateHum = true;
let analysis;
let playbackUrls = [];
let analyzing = false;
let requestingMicrophone = false;
let recorder;

function updateControls() {
  const busy = analyzing || requestingMicrophone || Boolean(recorder);
  byId("upload-audio").disabled = busy;
  byId("reset-audio").hidden = !source.wav;
  byId("reset-audio").disabled = busy;
  byId("simulate-hum").disabled = busy || !analysis;
  const recordButton = byId("record-audio");
  recordButton.disabled = analyzing || requestingMicrophone;
  recordButton.classList.toggle("recording", Boolean(recorder));
  recordButton.textContent = recorder ? "Stop recording" : "Record voice";
}

function renderSpectrum() {
  if (!analysis) return;
  const fullSpectrum = byId("spectrum-range").value === "full";
  renderChart(byId("audio-spectrum"), fullSpectrum ? analysis.full_spectrum : analysis.hum_spectrum, {
    title: fullSpectrum ? "Full frequency spectrum" : "Frequency spectrum from 0 to 300 Hz",
    xLabel: "Frequency (Hz)",
    yLabel: "Amplitude",
    xRange: [0, fullSpectrum ? analysis.sample_rate / 2 : 300],
    references: fullSpectrum ? [] : [analysis.notch_hz],
  });
}

function renderPlayers(clips) {
  const players = byId("audio-clips");
  for (const player of players.querySelectorAll("audio")) player.pause();
  playbackUrls.forEach((url) => URL.revokeObjectURL(url));
  playbackUrls = [];

  players.replaceChildren(...Object.entries(clips).map(([label, wavData]) => {
    const url = audioObjectUrl(wavData);
    playbackUrls.push(url);
    if (label === "Filtered") byId("download-audio").href = url;

    const tile = document.createElement("div");
    tile.className = "clip";
    const caption = document.createElement("span");
    caption.textContent = label;
    const player = document.createElement("audio");
    player.setAttribute("aria-label", label);
    player.controls = true;
    player.preload = "metadata";
    player.src = url;
    player.addEventListener("play", () => {
      for (const other of players.querySelectorAll("audio")) {
        if (other !== player) other.pause();
      }
    });
    tile.append(caption, player);
    return tile;
  }));
}

function renderAudio({ clips, ...result }) {
  analysis = result;
  const rate = result.sample_rate.toLocaleString();
  const sampleLabel = source.wav ? "Custom audio" : "Project sample";
  setText("audio-name", source.name);
  setText("audio-meta", `${sampleLabel} · ${result.duration.toFixed(2)} s · ${rate} Hz`);
  renderPlayers(clips);
  setText("audio-comparison", simulateHum
    ? "Listen to the original, the recording with added hum, and the filtered result."
    : "Listen for what changes when the filter reduces sound near 50 Hz.");

  renderSpectrum();
  renderMetrics("audio-metrics", [
    ["Strongest frequency in 40–70 Hz", formatNumber(result.peak_hz, 2, "Hz")],
    ["Filter center", formatNumber(result.notch_hz, 2, "Hz")],
    ["Peak reduction near filter center", formatNumber(result.tone_reduction_db, 1, "dB")],
  ]);
  setText("audio-notes", simulateHum
    ? `Signal-to-noise ratio (SNR) went from ${formatNumber(result.noisy_snr_db, 1, "dB")} to ${formatNumber(result.filtered_snr_db, 1, "dB")}. Higher values mean a closer match to the original.`
    : "The filter can also reduce parts of the voice near 50 Hz.");

  renderChart(byId("audio-waveform"), result.waveform, {
    title: "First 50 milliseconds of the audio clips",
    xLabel: "Time (ms)", yLabel: "Amplitude", xRange: [0, 50],
  });
  renderChart(byId("audio-response"), result.response, {
    title: "Notch filter frequency response", xLabel: "Frequency (Hz)", yLabel: "Gain (dB)",
    xRange: [0, 300], yRange: [-65, 5], references: [result.notch_hz],
  });
}

async function analyzeAudio({ name, wav, file }, withHum) {
  if (analyzing) return;
  analyzing = true;
  const checkbox = byId("simulate-hum");
  checkbox.checked = withHum;
  updateControls();
  byId("audio-results").setAttribute("aria-busy", "true");
  setStatus("audio-status", "Analyzing audio…");

  try {
    // Keep the decoded WAV so changes to the hum setting can reuse it.
    const body = file ? await prepareAudio(file) : wav;
    const result = await requestAnalysis("audio", body, `?hum=${Number(withHum)}`);
    source = { name, wav: body };
    simulateHum = withHum;
    renderAudio(result);
    byId("audio-content").hidden = false;
    setStatus("audio-status", "");
  } catch (error) {
    checkbox.checked = simulateHum;
    setStatus("audio-status", error.message, true);
  } finally {
    analyzing = false;
    updateControls();
    byId("audio-results").setAttribute("aria-busy", "false");
  }
}

async function toggleRecording() {
  if (recorder) {
    if (recorder.state === "recording") recorder.stop();
    return;
  }

  requestingMicrophone = true;
  updateControls();
  setStatus("audio-status", "Waiting for microphone access…");
  const finish = (file) => {
    recorder = null;
    analyzeAudio({ name: "Microphone recording", file }, false);
  };
  const fail = (error) => {
    recorder = null;
    setStatus("audio-status", error.message, true);
    updateControls();
  };
  try {
    recorder = await startRecording(finish, fail);
    setStatus("audio-status", "Recording… Select Stop recording when you finish.");
  } catch (error) {
    fail(error);
  } finally {
    requestingMicrophone = false;
    updateControls();
  }
}

export function initAudio() {
  connectUpload("audio", (file) => analyzeAudio({ name: file.name, file }, false));
  byId("record-audio").addEventListener("click", toggleRecording);
  byId("reset-audio").addEventListener("click", () => analyzeAudio(sample, true));
  byId("simulate-hum").addEventListener("change", (event) => analyzeAudio(source, event.target.checked));
  byId("spectrum-range").addEventListener("change", renderSpectrum);
  window.addEventListener("pagehide", () => {
    recorder?.stream.getTracks().forEach((track) => track.stop());
  });
  return analyzeAudio(sample, true);
}
