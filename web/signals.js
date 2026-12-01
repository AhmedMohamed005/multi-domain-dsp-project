/** Charts and checks for the three signal demonstrations. */
import { renderChart } from "./charts.js";
import { byId, renderMetrics, requestAnalysis, setStatus } from "./ui.js";

const indices = (values) => values.map((_, i) => i);

function renderSignals({ dtft, convolution, feedback }) {
  renderMetrics("dtft-metrics", [
    ["Sine frequencies", `${dtft.tones.join(" and ")} cycles/sample`],
    ["Manual DTFT agrees with FFT", dtft.matches_fft ? "Yes" : "No"],
  ]);
  renderMetrics("convolution-metrics", [
    ["Padded FFT matches direct convolution", convolution.matches_linear ? "Yes" : "No"],
    ["Largest error without padding", convolution.max_error.toFixed(3)],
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

export async function initSignals() {
  try {
    renderSignals(await requestAnalysis("signals"));
    byId("signal-loading").hidden = true;
    byId("signal-content").hidden = false;
  } catch (error) {
    setStatus("signal-loading", error.message, true);
  } finally {
    byId("signal-results").setAttribute("aria-busy", "false");
  }
}
