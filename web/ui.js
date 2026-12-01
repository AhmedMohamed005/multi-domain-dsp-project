/** Shared browser controls and requests to the local analysis server. */
export const byId = (id) => document.getElementById(id);
export const setText = (id, text) => { byId(id).textContent = text; };
export const formatNumber = (value, digits, unit) =>
  value == null ? "Unavailable" : `${value.toFixed(digits)} ${unit}`;

export async function requestAnalysis(kind, body, query = "") {
  let options;
  if (body) {
    const cookie = document.cookie.split("; ").find((name) => name.startsWith("_xsrf="));
    if (!cookie) throw new Error("Reload the page to enable uploads.");
    options = {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-XSRFToken": decodeURIComponent(cookie.slice("_xsrf=".length)),
      },
      body,
    };
  }
  let response;
  try {
    response = await fetch(`/api/${kind}${query}`, options);
  } catch {
    throw new Error("Check that the local server is running, then try again.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The analysis could not finish.");
  return data;
}

export function setStatus(id, message, isError = false) {
  const status = byId(id);
  status.classList.toggle("error", isError);
  status.textContent = message;
}

export function renderMetrics(id, entries) {
  const metrics = entries.map(([label, value]) => {
    const metric = document.createElement("div");
    metric.className = "metric";
    const reading = document.createElement("strong");
    reading.textContent = value;
    metric.append(label, " ", reading);
    return metric;
  });
  byId(id).replaceChildren(...metrics);
}

export function connectUpload(kind, onSelect) {
  const picker = byId(`${kind}-file`);
  byId(`upload-${kind}`).addEventListener("click", () => picker.click());
  picker.addEventListener("change", () => {
    const [file] = picker.files;
    if (file) onSelect(file);
    picker.value = "";
  });
}
