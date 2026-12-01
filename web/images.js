/** Photo input and the two image experiments. */
import { MAX_BYTES } from "./media.js";
import { byId, connectUpload, formatNumber, renderMetrics, requestAnalysis, setStatus, setText } from "./ui.js";

let imageAnalysis;

function renderFigures(id, entries) {
  const figures = entries.map(([caption, src, description]) => {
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
  });
  byId(id).replaceChildren(...figures);
}

function renderFilters() {
  if (!imageAnalysis) return;
  const cutoff = byId("image-cutoff").value;
  renderFigures("image-filters", [
    ["Grayscale input", imageAnalysis.original, "Source photo converted to grayscale"],
    ["Frequency spectrum", imageAnalysis.spectrum, "Frequency magnitude centered on zero"],
    [`Low-pass · ${cutoff}`, imageAnalysis.low_pass[cutoff], "Low-pass photo showing smooth regions"],
    [`High-pass · ${cutoff}`, imageAnalysis.high_pass[cutoff], "High-pass magnitude showing fine details and edges"],
  ]);
}

function renderRestoration(result) {
  renderFigures("image-restoration", [
    ["With simulated stripes", result.noisy, "Photo with diagonal stripe noise"],
    ["Stripe frequencies", result.noisy_spectrum, "Spectrum with both stripe frequencies circled"],
    ["Notch mask", result.notch_mask, "White mask with a black circle at each stripe frequency"],
    ["Restored", result.restored, "Photo after removing the stripe frequencies"],
  ]);
  const score = ({ psnr, mse }) => `${psnr == null ? "∞ dB" : formatNumber(psnr, 2, "dB")} PSNR, ${mse.toFixed(2)} MSE`;
  renderMetrics("image-metrics", [
    ["With stripes", score(result.noisy_quality)],
    ["Restored", score(result.restored_quality)],
  ]);
  byId("download-image").href = result.restored;
}

async function analyzeImage(file) {
  const upload = byId("upload-image");
  const reset = byId("reset-image");
  upload.disabled = true;
  reset.disabled = true;
  byId("image-results").setAttribute("aria-busy", "true");
  setStatus("image-status", "Analyzing photo…");

  try {
    if (file?.size > MAX_BYTES) throw new Error("Choose a photo no larger than 20 MB.");
    imageAnalysis = await requestAnalysis("image", file);
    setText("image-name", file?.name ?? "Original leaf photo");
    setText("image-meta", `${file ? "Custom photo" : "Project sample"} · 256 × 256 grayscale`);
    renderFilters();
    renderRestoration(imageAnalysis);
    reset.hidden = !file;
    byId("image-content").hidden = false;
    setStatus("image-status", "");
  } catch (error) {
    setStatus("image-status", error.message, true);
  } finally {
    upload.disabled = false;
    reset.disabled = false;
    byId("image-results").setAttribute("aria-busy", "false");
  }
}

export function initImages() {
  connectUpload("image", analyzeImage);
  byId("reset-image").addEventListener("click", () => analyzeImage());
  byId("image-cutoff").addEventListener("change", renderFilters);
  return analyzeImage();
}
