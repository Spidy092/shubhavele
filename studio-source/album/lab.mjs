// Per-project, on-device planning aid. Never grants approval or changes proof pixels.
const measurements = [
  ["width", "Trimmed page width (mm)"],
  ["height", "Trimmed page height (mm)"],
  ["bleed", "Outer bleed (mm)"],
  ["margin", "Safe margin (mm)"],
  ["gutter", "Binding allowance per side (mm)"],
  ["ppi", "Minimum pixels per inch"],
];
const descriptions = [
  ["colour", "Lab colour profile"],
  ["output", "Requested export format"],
];
export function readSpec(fields) {
  const spec = {};
  for (const [k, title] of measurements) {
    const value = Number(fields[k]);
    if (
      !String(fields[k] ?? "").trim() ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 10000 ||
      (["width", "height", "ppi"].includes(k) && !value)
    )
      throw Error("Check " + title);
    spec[k] = value;
  }
  for (const [k, title] of descriptions) {
    const value = String(fields[k] ?? "").trim();
    if (!value || value.length > 100) throw Error("Check " + title);
    spec[k] = value;
  }
  const { width, height, bleed, margin, gutter } = spec;
  if (
    margin * 2 + gutter >= width ||
    margin * 2 >= height ||
    bleed >= Math.min(width, height) / 2
  )
    throw Error("The margins or bleed leave no usable page area.");
  return spec;
}
export function estimate(spec, frame) {
  const { width, height, bleed } = spec;
  const w = frame.width * (2 * width + 2 * bleed),
    h = frame.height * (height + 2 * bleed);
  const sideways = frame.rotation % 180 !== 0;
  const x = sideways ? frame.pixelsY : frame.pixelsX,
    y = sideways ? frame.pixelsX : frame.pixelsY;
  if (![x, y, w, h, frame.zoom].every((n) => Number.isFinite(n) && n > 0))
    throw Error("Original dimensions unavailable");
  const ppi = Math.floor((25.4 * Math.min(x / w, y / h) * 100) / frame.zoom);
  if (!Number.isFinite(ppi)) throw Error("Estimated resolution unavailable for these dimensions");
  return ppi;
}
export function mountLab(panel, editor, key) {
  panel.hidden = false;
  const form = document.createElement("form"),
    output = document.createElement("div");
  const storage = key + ":lab";
  let saved = {};
  try {
    saved = readSpec(JSON.parse(localStorage.getItem(storage) || "{}"));
  } catch {
    // A missing or unusable planning profile must not block design or review.
  }
  for (const [k, title] of [...measurements, ...descriptions]) {
    const input = document.createElement("input"),
      label = document.createElement("label");
    label.textContent = title;
    input.name = k;
    input.required = true;
    if (measurements.some(([name]) => k === name)) {
      input.type = "number";
      input.min = "0";
      input.step = "any";
    } else input.maxLength = 100;
    input.value = saved[k] ?? "";
    label.append(input);
    form.append(label);
  }
  const submit = document.createElement("button");
  submit.textContent = "Check current spread";
  output.setAttribute("role", "status");
  form.append(submit);
  panel.append(form, output);
  function clear() {
    editor.querySelectorAll("[data-guide]").forEach((g) => g.remove());
    output.replaceChildren();
  }
  const observer = new MutationObserver(clear);
  observer.observe(editor.querySelector(".al-host"), { childList: true });
  form.oninput = clear;
  panel.ontoggle = () => {
    if (!panel.open) clear();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    clear();
    const add = (text) => {
      const line = document.createElement("p");
      line.textContent = text;
      output.append(line);
    };
    try {
      const spec = readSpec(Object.fromEntries(new FormData(form)));
      const book = editor.querySelector(".al-work:not(.al-review-grid) .al-stage .al-book");
      if (!book) throw Error("Open the layout desk to check original files.");
      try { localStorage.setItem(storage, JSON.stringify(spec)); }
      catch { add("Lab profile could not be remembered on this device. The current check can continue."); }
      const { width, height, bleed, margin, gutter } = spec;
      const rect = book.getBoundingClientRect();
      if (Math.abs((width * 2) / height - rect.width / rect.height) > 0.01)
        throw Error(
          "Page proportions do not match the working layout. Check the format.",
        );
      function guide(x, y, w, h, colour) {
        const g = document.createElement("span");
        g.dataset.guide = "";
        g.setAttribute("aria-hidden", "true");
        g.style.cssText =
          "position:absolute;pointer-events:none;z-index:3;box-sizing:border-box;border:1px dashed " +
          colour +
          ";left:" +
          x +
          "%;top:" +
          y +
          "%;width:" +
          w +
          "%;height:" +
          h +
          "%";
        book.append(g);
      }
      const mx = (50 * margin) / width,
        my = (100 * margin) / height,
        gx = (50 * gutter) / width;
      guide(mx, my, 50 - 2 * mx - gx, 100 - 2 * my, "#00786c");
      guide(50 + gx + mx, my, 50 - 2 * mx - gx, 100 - 2 * my, "#00786c");
      add(
        "Dashed boxes show safe areas. Bleed lies outside the trim. Estimates allow for " +
          bleed +
          " mm of outer bleed.",
      );
      for (const [i, node] of [
        ...book.querySelectorAll(".al-frame"),
      ].entries()) {
        const img = node.querySelector("img"),
          r = node.getBoundingClientRect();
        const label = "Frame " + (i + 1) + " · ";
        if (!img?.naturalWidth) {
          add(label + "Original missing or still loading");
          continue;
        }
        const ppi = estimate(spec, {
          width: r.width / rect.width,
          height: r.height / rect.height,
          pixelsX: img.naturalWidth,
          pixelsY: img.naturalHeight,
          rotation: Number(img.dataset.turn || 0),
          zoom: Number(img.dataset.scale || 100),
        });
        add(label + ppi + " ppi" + (ppi < spec.ppi ? " · Low resolution" : ""));
      }
    } catch (err) {
      add(err.message);
    }
  };
  return () => {
    observer.disconnect();
    clear();
    panel.replaceChildren();
    panel.hidden = true;
  };
}
