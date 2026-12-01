import { renderChart } from "./charts.js";
import { audioObjectUrl, MAX_BYTES, prepareAudio, startRecording } from "./media.js";

const byId = (id) => document.getElementById(id);
const setText = (id, value) => { byId(id).textContent = value; };
const show = (id, visible) => { byId(id).hidden = !visible; };
const number = (value, places, unit = "") => value == null ? "Unavailable" : `${value.toFixed(places)}${unit}`;

const sampleAudio = { name: "Original voice recording", file: null };
const sampleImage = { name: "Original leaf photo", file: null };
let audioSource = sampleAudio;
let imageSource = sampleImage;
let audioResult;
let imageResult;
let audioUrls = [];
let audioBusy = false;
let imageBusy = false;
let spectrumRange = "hum";
let cutoff = "30";
let recorder;
let recordingPending = false;
let signalStarted = false;
let activeView;

async function request(kind, body, query = "") {
  let options;
  if (body) {
    const cookie = document.cookie.split("; ").find((entry) => entry.startsWith("_xsrf="));
    if (!cookie) throw new Error("Reload the page to enable local uploads.");
    options = {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-XSRFToken": decodeURIComponent(cookie.slice(6)) },
      body,
    };
  }
  let response;
  try {
    response = await fetch(`/api/${kind}${query}`, options);
  } catch {
    throw new Error("Could not reach DSP Lab. Check that the local server is running.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The analysis could not be completed.");
  return data;
}

function status(kind, message, error = false) {
  const node = byId(`${kind}-status`);
  node.classList.toggle("error", error);
  node.textContent = message;
}

function renderMetrics(id, entries) {
  byId(id).replaceChildren(...entries.map(([label, value]) => {
    const card = document.createElement("div");
    card.className = "metric";
    const caption = document.createElement("span");
    caption.textContent = label;
    const reading = document.createElement("strong");
    reading.textContent = value;
    card.append(caption, reading);
    return card;
  }));
}

function pressed(selector, key, value) {
  document.querySelectorAll(selector).forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset[key] === value));
  });
}

function renderSpectrum() {
  if (!audioResult) return;
  const overview = spectrumRange === "full";
  renderChart(byId("audio-spectrum"), overview ? audioResult.full_spectrum : audioResult.hum_spectrum, {
    title: overview ? "Full frequency spectrum" : "Frequency spectrum from 0 to 300 Hz",
    xLabel: "Frequency (Hz)",
    yLabel: "Amplitude",
    xRange: [0, overview ? audioResult.sample_rate / 2 : 300],
    references: overview ? [] : [audioResult.notch_hz],
  });
}

function renderAudio(result, simulated) {
  const { clips, ...analysis } = result;
  audioResult = analysis;
  const { sample_rate, duration, peak_hz, notch_hz, tone_reduction_db, noisy_snr_db, filtered_snr_db } = analysis;
  setText("audio-meta", `${audioSource.file ? "Custom audio" : "Project sample"} · ${duration.toFixed(2)} s · ${new Intl.NumberFormat().format(sample_rate)} Hz`);
  renderMetrics("audio-metrics", [
    ["Peak in 40–70 Hz", number(peak_hz, 2, " Hz")],
    ["Notch center", number(notch_hz, 2, " Hz")],
    ["Peak reduction near notch", number(tone_reduction_db, 1, " dB")],
  ]);
  renderSpectrum();
  renderChart(byId("audio-waveform"), analysis.waveform, {
    title: "First 50 milliseconds of the audio clips",
    xLabel: "Time (ms)", yLabel: "Amplitude", xRange: [0, 50],
  });
  renderChart(byId("audio-response"), analysis.response, {
    title: "Notch filter frequency response", xLabel: "Frequency (Hz)", yLabel: "Gain (dB)",
    xRange: [0, 300], yRange: [-65, 5], references: [notch_hz],
  });

  const players = byId("audio-clips");
  for (const player of players.querySelectorAll("audio")) player.pause();
  audioUrls.forEach((url) => URL.revokeObjectURL(url));
  audioUrls = [];
  players.replaceChildren(...Object.entries(clips).map(([label, data]) => {
    const url = audioObjectUrl(data);
    audioUrls.push(url);
    if (label === "Filtered") byId("download-audio").href = url;
    const tile = document.createElement("div");
    tile.className = "clip";
    const caption = document.createElement("span");
    const player = document.createElement("audio");
    caption.textContent = label;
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
  setText("audio-comparison", simulated
    ? "Hear the reference, the added hum, and the filtered recording at the same playback gain."
    : "Hear the original and filtered recordings at the same playback gain.");
  setText("audio-notes", simulated
    ? `Signal-to-noise ratio against the reference recording. With hum ${number(noisy_snr_db, 1, " dB")}, after filtering ${number(filtered_snr_db, 1, " dB")}. Higher values indicate a closer match.`
    : "The analyzer reports the strongest FFT bin between 40 and 70 Hz. The notch targets 50 Hz and can reduce any signal content near that frequency.");
}

function audioControls() {
  const capturing = recordingPending || Boolean(recorder);
  const busy = audioBusy || capturing;
  byId("upload-audio").disabled = busy;
  byId("reset-audio").disabled = busy || audioSource === sampleAudio;
  byId("simulate-hum").disabled = busy || !audioResult;
  byId("record-audio").disabled = audioBusy || recordingPending;
  byId("record-audio").classList.toggle("recording", Boolean(recorder));
  setText("record-label", recorder ? "Stop recording" : "Record voice");
}

async function runAudio(source, simulate, isNew = false) {
  if (audioBusy) return;
  const toggle = byId("simulate-hum");
  const previousSetting = toggle.defaultChecked;
  toggle.checked = simulate;
  audioBusy = true;
  audioControls();
  byId("audio-results").setAttribute("aria-busy", "true");
  status("audio", "Analyzing audio…");
  try {
    const body = isNew ? await prepareAudio(source.file) : source.file;
    const result = await request("audio", body, `?hum=${Number(simulate)}`);
    audioSource = isNew ? { ...source, file: body } : source;
    toggle.defaultChecked = simulate;
    setText("audio-name", audioSource.name);
    renderAudio(result, simulate);
    show("audio-loading", false);
    show("audio-content", true);
    status("audio", "");
  } catch (error) {
    toggle.checked = previousSetting;
    status("audio", error.message, true);
    if (!audioResult) setText("audio-loading", "Choose an audio file to try the analysis again.");
  } finally {
    audioBusy = false;
    audioControls();
    byId("audio-results").setAttribute("aria-busy", "false");
  }
}

async function toggleRecording() {
  if (recorder) {
    if (recorder.state === "recording") recorder.stop();
    return;
  }
  recordingPending = true;
  audioControls();
  status("audio", "Waiting for microphone access…");
  const finish = (file) => {
    recorder = null;
    runAudio({ name: "Microphone recording", file }, false, true);
  };
  const fail = (error) => {
    recorder = null;
    status("audio", error.message, true);
    audioControls();
  };
  try {
    recorder = await startRecording(finish, fail);
    if (activeView === "audio") status("audio", "Recording… Choose Stop recording when you finish.");
    else if (recorder.state === "recording") recorder.stop();
  } catch (error) {
    fail(error);
  } finally {
    recordingPending = false;
    audioControls();
  }
}

function figures(id, entries) {
  byId(id).replaceChildren(...entries.map(([caption, src, description]) => {
    const figure = document.createElement("figure");
    const image = document.createElement("img");
    image.alt = description;
    image.src = src;
    image.width = 256;
    image.height = 256;
    const heading = document.createElement("figcaption");
    heading.textContent = caption;
    figure.append(image, heading);
    return figure;
  }));
}

function renderImageFilters() {
  if (!imageResult) return;
  figures("image-filters", [
    ["Grayscale input", imageResult.original, "Source photo converted to grayscale"],
    ["Centered log spectrum", imageResult.spectrum, "Frequency magnitude centered on zero"],
    [`Low-pass · ${cutoff}`, imageResult.low_pass[cutoff], "Low-pass photo showing smooth regions"],
    [`High-pass · ${cutoff}`, imageResult.high_pass[cutoff], "High-pass magnitude showing fine details and edges"],
  ]);
}

function renderImage(result) {
  renderImageFilters();
  const { noisy_quality: noisy, restored_quality: restored } = result;
  const imageScore = (quality) => quality.psnr == null ? "∞ dB" : number(quality.psnr, 2, " dB");
  renderMetrics("image-metrics", [
    [`Noisy PSNR · MSE ${noisy.mse.toFixed(2)}`, imageScore(noisy)],
    [`Restored PSNR · MSE ${restored.mse.toFixed(2)}`, imageScore(restored)],
  ]);
  figures("image-restoration", [
    ["With simulated stripes", result.noisy, "Photo with diagonal stripe noise"],
    ["Noise spikes", result.noisy_spectrum, "Noisy spectrum with both stripe frequencies circled"],
    ["Notch mask", result.notch_mask, "White mask with two black circular notches"],
    ["Restored", result.restored, "Photo after applying the frequency-domain notch mask"],
  ]);
  byId("download-image").href = result.restored;
}

async function runImage(source) {
  if (imageBusy) return;
  imageBusy = true;
  byId("upload-image").disabled = true;
  byId("reset-image").disabled = true;
  byId("image-results").setAttribute("aria-busy", "true");
  status("image", "Analyzing photo…");
  try {
    if (source.file?.size > MAX_BYTES) throw new Error("Choose a photo no larger than 20 MB.");
    imageResult = await request("image", source.file);
    imageSource = source;
    setText("image-name", source.name);
    setText("image-meta", `${source.file ? "Custom photo" : "Project sample"} · 256 × 256 grayscale`);
    renderImage(imageResult);
    show("image-loading", false);
    show("image-content", true);
    status("image", "");
  } catch (error) {
    status("image", error.message, true);
    if (!imageResult) setText("image-loading", "Choose a photo to try the analysis again.");
  } finally {
    imageBusy = false;
    byId("upload-image").disabled = false;
    byId("reset-image").disabled = imageSource === sampleImage;
    byId("image-results").setAttribute("aria-busy", "false");
  }
}

const indices = (values) => values.map((_, i) => i);

function renderSignals({ dtft, convolution, feedback }) {
  renderMetrics("dtft-metrics", [
    ["Sine frequencies", `${dtft.tones.join(" and ")} cycles/sample`],
    ["DTFT matches FFT bins", dtft.matches_fft ? "Yes" : "No"],
  ]);
  renderMetrics("convolution-metrics", [
    ["Padded FFT matches linear result", convolution.matches_linear ? "Yes" : "No"],
    ["Maximum wrap-around error", convolution.max_error.toFixed(3)],
  ]);
  renderMetrics("feedback-metrics", [["Impulse response matches 0.8ⁿ", feedback.matches_impulse ? "Yes" : "No"]]);

  const angular = {
    xLabel: "Angular frequency (rad/sample)",
    xRange: [-Math.PI, Math.PI],
    references: dtft.tones.flatMap((tone) => [-2 * Math.PI * tone, 2 * Math.PI * tone]),
  };
  const chart = (id, x, series, options) => renderChart(byId(id), { x, series }, options);
  chart("signal-input", indices(dtft.samples), { Input: dtft.samples }, {
    title: "Two sinusoids mixed with noise", xLabel: "Sample", yLabel: "Amplitude",
  });
  chart("signal-magnitude", dtft.frequencies, { Magnitude: dtft.magnitude }, {
    ...angular, title: "DTFT magnitude", yLabel: "Magnitude",
  });
  chart("signal-phase", dtft.frequencies, { Phase: dtft.phase }, {
    ...angular, title: "DTFT phase", yLabel: "Phase (rad)", yRange: [-Math.PI, Math.PI],
  });
  chart("signal-convolution", indices(convolution.linear), {
    "Direct convolution": convolution.linear, "Zero-padded FFT": convolution.padded,
  }, { title: "Linear convolution from two methods", xLabel: "Sample", yLabel: "Amplitude" });
  chart("signal-wrap", indices(convolution.wrap_error), { Error: convolution.wrap_error }, {
    title: "Error from circular convolution without zero-padding", xLabel: "Sample", yLabel: "Amplitude error",
  });
  chart("signal-feedback", indices(feedback.input), { Input: feedback.input, Output: feedback.output }, {
    title: "Input and first-order system output", xLabel: "Sample", yLabel: "Amplitude",
  });
}

async function runSignals() {
  signalStarted = true;
  byId("signal-results").setAttribute("aria-busy", "true");
  try {
    renderSignals(await request("signals"));
    show("signal-loading", false);
    show("signal-content", true);
  } catch {
    signalStarted = false;
    setText("signal-loading", "The signal experiments could not load. Select Audio or Images, then return to Signals to retry.");
    byId("signal-loading").classList.add("error");
  } finally {
    byId("signal-results").setAttribute("aria-busy", "false");
  }
}

function switchView() {
  const target = location.hash.slice(1) || "audio";
  const titles = { audio: "Audio", images: "Images", signals: "Signals" };
  if (!Object.hasOwn(titles, target)) return;
  if (target === activeView) return;
  activeView = target;
  if (target !== "audio" && recorder?.state === "recording") recorder.stop();
  for (const view of Object.keys(titles)) show(view, view === target);
  for (const link of document.querySelectorAll("[data-view]")) {
    if (link.dataset.view === target) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.title = `${titles[target]} · DSP Lab`;
  window.scrollTo(0, 0);

  if (target === "audio" && !audioResult && !audioBusy) runAudio(sampleAudio, true);
  if (target === "images" && !imageResult && !imageBusy) runImage(sampleImage);
  if (target === "signals" && !signalStarted) runSignals();
}

function connectUpload(kind, onSelect) {
  const picker = byId(`${kind}-file`);
  byId(`upload-${kind}`).addEventListener("click", () => picker.click());
  picker.addEventListener("change", () => {
    const [file] = picker.files;
    if (file) onSelect(file);
    picker.value = "";
  });
}

connectUpload("audio", (file) => runAudio({ name: file.name, file }, false, true));
connectUpload("image", (file) => runImage({ name: file.name, file }));
byId("record-audio").addEventListener("click", toggleRecording);
byId("reset-audio").addEventListener("click", () => runAudio(sampleAudio, true));
byId("reset-image").addEventListener("click", () => runImage(sampleImage));
byId("simulate-hum").addEventListener("change", (event) => runAudio(audioSource, event.target.checked));

for (const button of document.querySelectorAll("[data-spectrum]")) {
  button.addEventListener("click", () => {
    spectrumRange = button.dataset.spectrum;
    pressed("[data-spectrum]", "spectrum", spectrumRange);
    renderSpectrum();
  });
}
for (const button of document.querySelectorAll("[data-cutoff]")) {
  button.addEventListener("click", () => {
    cutoff = button.dataset.cutoff;
    pressed("[data-cutoff]", "cutoff", cutoff);
    renderImageFilters();
  });
}
window.addEventListener("hashchange", switchView);
window.addEventListener("pagehide", () => {
  recorder?.stream.getTracks().forEach((track) => track.stop());
});
switchView();
if (!activeView) {
  // A fragment such as #workspace can jump into the default view.
  activeView = "audio";
  runAudio(sampleAudio, true);
}
