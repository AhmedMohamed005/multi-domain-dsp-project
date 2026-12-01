/** Draw responsive line charts from the Python experiment results. */
const palette = {
  mint: "#79ecd3",
  amber: "#fdc073",
  blue: "#a9b6ff",
};
const seriesColors = { Original: "blue", "With hum": "amber", Filtered: "mint" };
const observers = new WeakMap();

function tickLabel(value) {
  if (Math.abs(value) >= 1000) return `${Number((value / 1000).toFixed(2))}k`;
  if (Math.abs(value) >= 1) return Number(value.toFixed(1)).toString();
  return Math.abs(value) < 1e-12 ? "0" : Number(value.toPrecision(2)).toString();
}

function draw(canvas, data, options, traces) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width < 90 || !height) return;

  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);

  const left = 50;
  const right = width - 22;
  const top = 22;
  const bottom = height - 44;
  const xs = data.x;
  const values = traces.flatMap((trace) => trace.values);
  const [xmin, xmax] = options.xRange ?? [xs[0], xs.at(-1)];
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const padding = 0.06 * (high - low);
  const [ymin, ymax] = options.yRange ?? [low - (low < 0 ? padding : 0), high + padding || 1];
  const x = (value) => left + (value - xmin) * (right - left) / (xmax - xmin);
  const y = (value) => bottom - (value - ymin) * (bottom - top) / (ymax - ymin);
  const xSteps = width > 450 ? 6 : 4;
  const ySteps = 4;

  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = "#a7b3c2";
  ctx.strokeStyle = "#2a3443";
  ctx.lineWidth = 1;
  for (let i = 0; i <= ySteps; i++) {
    const value = ymin + (ymax - ymin) * i / ySteps;
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(right, y(value));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(tickLabel(value), left - 7, y(value) + 4);
  }
  for (let i = 0; i <= xSteps; i++) {
    const value = xmin + (xmax - xmin) * i / xSteps;
    ctx.beginPath();
    ctx.moveTo(x(value), top);
    ctx.lineTo(x(value), bottom);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillText(tickLabel(value), x(value), bottom + 17);
  }
  ctx.textAlign = "left";
  ctx.fillText(options.yLabel, left, 13);
  ctx.textAlign = "center";
  ctx.fillText(options.xLabel, (left + right) / 2, height - 7);

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip();
  ctx.strokeStyle = "#7b8a9e";
  ctx.setLineDash([4, 4]);
  for (const reference of options.references ?? []) {
    ctx.beginPath();
    ctx.moveTo(x(reference), top);
    ctx.lineTo(x(reference), bottom);
    ctx.stroke();
  }
  for (const { color, values: points, dashed } of traces) {
    ctx.strokeStyle = palette[color];
    ctx.lineWidth = 1.7;
    ctx.setLineDash(dashed ? [4, 3] : []);
    ctx.beginPath();
    xs.forEach((value, i) => {
      if (i === 0) ctx.moveTo(x(value), y(points[i]));
      else ctx.lineTo(x(value), y(points[i]));
    });
    ctx.stroke();
  }
  ctx.restore();
}

export function renderChart(container, data, options) {
  observers.get(container)?.disconnect();
  const traces = Object.entries(data.series).map(([name, values], i) => ({
    name,
    values,
    color: seriesColors[name] ?? Object.keys(palette)[i],
    dashed: name === "Zero-padded FFT",
  }));
  const plot = document.createElement("div");
  plot.className = "plot";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `${options.title}. ${options.yLabel} by ${options.xLabel}. ${traces.map((trace) => trace.name).join(", ")}.`);
  plot.append(canvas);
  if (traces.length > 1) {
    const legend = document.createElement("ul");
    legend.className = "plot-legend";
    for (const { name, color } of traces) {
      const item = document.createElement("li");
      const swatch = document.createElement("span");
      swatch.className = `swatch ${color}`;
      item.append(swatch, name);
      legend.append(item);
    }
    plot.append(legend);
  }

  container.replaceChildren(plot);
  const observer = new ResizeObserver(() => draw(canvas, data, options, traces));
  observer.observe(canvas);
  observers.set(container, observer);
}
