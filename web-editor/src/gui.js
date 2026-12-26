// Draws the original F3X interface templates (f3x-ui.json) as HTML, using Roblox's own layout rules.
export const img = (id) => `./f3x/${id}.png`;
export const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v * 255)).join(",")},${a})`;
export const hexOf = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
export const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

const FONTS = {
  Arial: "Arial, Helvetica, sans-serif", LegacyArial: "Arial, Helvetica, sans-serif",
  GothamSSm: "Montserrat, 'Helvetica Neue', Arial, sans-serif", SourceSansPro: "'Source Sans Pro', 'Helvetica Neue', Arial, sans-serif",
};
const LAYOUT = new Set(["UIListLayout", "UIAspectRatioConstraint", "UICorner"]);

export class Gui {
  constructor(tpl, parent = null) {
    this.name = tpl.name; this.class = tpl.class; this.parent = parent;
    this.p = { Position: [0, 0, 0, 0], Size: [0, 0, 0, 0], ...structuredClone(tpl.props) };
    if (LAYOUT.has(this.class)) return;
    const el = this.el = document.createElement(this.class === "TextBox" ? "input" : /Button$/.test(this.class) ? "button" : "div");
    el.className = "gui " + this.class;
    if (this.class === "TextBox") {
      Object.assign(el, { type: "text", autocomplete: "off", spellcheck: false });
      el.setAttribute("autocapitalize", "off"); el.setAttribute("aria-label", parent ? `${parent.parent?.name || ""} ${parent.name}`.trim() : "value");
      el.addEventListener("focus", () => el.select());
      el.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") el.blur(); });
    }
    if (/^Image/.test(this.class)) el.append(this.art = Object.assign(document.createElement("i"), { className: "art" }));
    if (/^Text/.test(this.class) && this.class !== "TextBox") el.append(this.label = document.createElement("span"));
    this.children = (tpl.children || []).map((c) => new Gui(c, this));
    for (const c of this.children) if (c.el) el.append(c.el);
    this.list = this.children.find((c) => c.class === "UIListLayout");
    this.aspect = this.children.find((c) => c.class === "UIAspectRatioConstraint");
    if (this.children.some((c) => c.class === "UICorner")) el.style.borderRadius = "3px";
    this.paint();
  }
  // Find a descendant by dotted path, as in Lua: $("IncrementOption.Increment.TextBox")
  $(path) { return path.split(".").reduce((n, k) => n.children.find((c) => c.name === k), this); }
  set(props) { Object.assign(this.p, props); this.paint(); return this; }
  text(t) {
    t = String(t);
    if (this.class === "TextBox") { if (document.activeElement !== this.el && this.el.value !== t) this.el.value = t; }
    else if (this.p.Text !== t) this.set({ Text: t });
    return this;
  }
  show(v) { if (!!this.p.Visible !== !!v) this.set({ Visible: !!v }); return this; }
  click(fn) { this.el.addEventListener("click", fn); return this; }
  input(fn) { this.el.addEventListener("change", () => fn(this.el.value)); return this; }
  paint() {
    const { p, el } = this, s = el.style;
    s.display = p.Visible ? "" : "none";
    s.zIndex = p.ZIndex ?? 1;
    s.overflow = p.ClipsDescendants ? "hidden" : "";
    s.transform = p.Rotation ? `rotate(${p.Rotation}deg)` : "";
    s.background = p.BackgroundTransparency >= 1 ? "transparent" : css(p.BackgroundColor3 || [1, 1, 1], 1 - (p.BackgroundTransparency || 0));
    if (this.art) {
      const a = this.art.style, white = !p.ImageColor3 || p.ImageColor3.every((v) => v > 0.99), url = p.Image ? `url(${img(p.Image)})` : "none";
      a.opacity = 1 - (p.ImageTransparency || 0);
      a.backgroundImage = white ? url : "none"; a.backgroundColor = white || !p.Image ? "" : css(p.ImageColor3);
      a.maskImage = a.webkitMaskImage = white ? "" : url;
    }
    if (/^Text/.test(this.class)) {
      const [family, weight] = p.Font || ["Arial", 700];
      s.fontFamily = FONTS[family] || FONTS.Arial; s.fontWeight = weight; s.fontSize = p.TextSize + "px";
      s.color = css(p.TextColor3 || [1, 1, 1], 1 - (p.TextTransparency || 0));
      const stroke = 1 - (p.TextStrokeTransparency ?? 0);
      s.textShadow = stroke > 0 ? `0 0 1px ${css([0, 0, 0], stroke)}, 0 0 1px ${css([0, 0, 0], stroke)}` : "";
      if (this.class === "TextBox") { s.textAlign = "center"; if (!el.value) el.value = p.Text || ""; }
      else {
        s.justifyContent = ["flex-start", "flex-end", "center"][p.TextXAlignment ?? 0]; s.alignItems = ["flex-start", "center", "flex-end"][p.TextYAlignment ?? 0];
        this.label.textContent = p.Text || "";
        if (this.class === "TextButton") el.setAttribute("aria-label", p.Text || this.name);
      }
    }
    if (this.class === "ImageButton") el.setAttribute("aria-label", this.name);
  }
  // Lowest visible edge, counting children that hang below their frame as F3X's do.
  bottom() { return Math.max(this.h, ...this.children.filter((c) => c.el && c.p.Visible).map((c) => c.y + (this.p.ClipsDescendants ? 0 : c.bottom()))); }
  layout(pw, ph, at = null) {
    const { Position: P, Size: S, SizeConstraint: k, AnchorPoint: A = [0, 0] } = this.p;
    const bw = k === 2 ? ph : pw, bh = k === 1 ? pw : ph;
    let w = S[0] * bw + S[1], h = S[2] * bh + S[3];
    if (this.aspect) { const r = this.aspect.p.AspectRatio; if (w / h > r) w = h * r; else h = w / r; }
    const x = at ? at[0] : P[0] * pw + P[1] - A[0] * w, y = at ? at[1] : P[2] * ph + P[3] - A[1] * h;
    Object.assign(this.el.style, { left: x + "px", top: y + "px", width: Math.max(0, w) + "px", height: Math.max(0, h) + "px" });
    this.w = w; this.h = h; this.y = y;
    let kids = this.children.filter((c) => c.el);
    if (!this.list) { for (const c of kids) c.layout(w, h); return this; }
    const row = !this.list.p.FillDirection, byName = !this.list.p.SortOrder;
    if (!byName) kids = kids.map((c, i) => [c, i]).sort((a, b) => (a[0].p.LayoutOrder || 0) - (b[0].p.LayoutOrder || 0) || a[1] - b[1]).map((c) => c[0]);
    let o = 0;
    for (const c of kids) if (c.p.Visible) { c.layout(w, h, row ? [o, 0] : [0, o]); o += row ? c.w : c.h; }
    return this;
  }
}

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "style") for (const [n, x] of Object.entries(v)) n.startsWith("--") ? el.style.setProperty(n, x) : (el.style[n] = x);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el) el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.filter((k) => k != null));
  return el;
}

export function dropdown({ x, w, options, rows, onPick }) {
  const cur = h("span"), list = h("div", { className: "dd-list", hidden: true });
  const el = h("div", { className: "dd", style: { left: x + "px", width: w + "px" } },
    h("button", { className: "dd-btn", onclick: () => { const open = list.hidden; closeMenus(); list.hidden = !open; if (open) fit(); } }, cur, h("img", { src: img("134367382"), alt: "" })), list);
  list.style.gridAutoColumns = w + "px";
  // Long lists have several columns; slide them back when they would leave the screen.
  const fit = () => {
    list.style.transform = "";
    const zoom = list.parentElement.getBoundingClientRect().height / 25, cols = Math.max(1, Math.min(Math.ceil(options.length / rows), Math.floor((innerWidth - 12) / (w * zoom))));
    list.style.gridTemplateRows = `repeat(${Math.max(Math.min(rows, options.length), Math.ceil(options.length / cols))}, 25px)`;
    const r = list.getBoundingClientRect(), k = r.width / list.offsetWidth || 1;
    const dx = Math.min(0, innerWidth - 6 - r.right) / k, dy = Math.min(0, innerHeight - 6 - r.bottom) / k;
    list.style.transform = `translate(${dx}px,${dy}px)`;
  };
  const items = options.map((o) => h("button", { textContent: o, onclick: () => { list.hidden = true; onPick(o); } }));
  list.append(...items);
  el.value = (v) => { cur.textContent = v || "*"; items.forEach((b) => b.classList.toggle("on", b.textContent === v)); };
  el.value(null);
  return el;
}
export function closeMenus() { document.querySelectorAll(".dd-list").forEach((l) => (l.hidden = true)); }

// F3X manuals are Roblox rich text written by the F3X authors.
export function richText(t) {
  const out = t.replace(/<font([^>]*)>/g, (_, a) => {
    const size = /size="(\d+)"/.exec(a), color = /color="([^"]+)"/.exec(a), black = /GothamBlack/.test(a);
    return `<span style="${size ? `font-size:${size[1]}px;` : ""}${color ? `color:${color[1]};` : ""}${black ? "font-weight:900;" : ""}">`;
  }).replace(/<\/font>/g, "</span>").replace(/\n/g, "<br>").replace(/🛠/g, "");
  return h("div", { innerHTML: out });
}
export function manualWindow(text, color, note) {
  document.querySelector(".manual")?.remove();
  const body = richText(text);
  if (note) body.append(h("p", { className: "manual-note", textContent: note }));
  const el = h("div", { className: "manual", role: "dialog", style: { "--c": color } },
    h("button", { className: "manual-x", ariaLabel: "Close", textContent: "×", onclick: () => el.remove() }), body);
  document.body.append(el);
}

const hsv2rgb = (H, S, V) => { const f = (n) => { const k = (n + H * 6) % 6; return V - V * S * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; };
function rgb2hsv([r, g, b]) {
  const v = Math.max(r, g, b), c = v - Math.min(r, g, b);
  const H = c && (v === r ? (g - b) / c : v === g ? 2 + (b - r) / c : 4 + (r - g) / c);
  return [((H + 6) % 6) / 6, v && c / v, v];
}
let openPicker = null;
export function colorPicker({ initial, onPreview, onConfirm }) {
  openPicker?.cancel();
  let hsv = rgb2hsv(initial || [1, 1, 1]);
  const swatch = h("div", { className: "cp-swatch" });
  const slider = (i) => {
    const thumb = h("i"), el = h("div", { className: "cp-slider", role: "slider", tabIndex: 0 }, thumb);
    const move = (e) => { const r = el.getBoundingClientRect(); hsv[i] = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); draw(true); };
    el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); move(e); el.onpointermove = move; });
    el.addEventListener("pointerup", () => (el.onpointermove = null)); el.addEventListener("pointercancel", () => (el.onpointermove = null));
    el.addEventListener("keydown", (e) => { const d = { ArrowLeft: -0.01, ArrowRight: 0.01 }[e.key]; if (d) { hsv[i] = Math.max(0, Math.min(1, hsv[i] + d)); draw(true); } });
    return Object.assign(el, { thumb });
  };
  const s = [0, 1, 2].map(slider);
  const field = (fn) => h("input", { type: "text", onchange: (e) => { const m = e.target.value.match(/\d+/g); if (m?.length >= 3) { hsv = fn(m.map(Number)); } draw(true); }, onkeydown: (e) => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); } });
  const lim = (v, m) => Math.max(0, Math.min(1, v / m));
  const hsvIn = field((m) => [lim(m[0], 360), lim(m[1], 100), lim(m[2], 100)]), rgbIn = field((m) => rgb2hsv(m.slice(0, 3).map((v) => lim(v, 255))));
  function draw(live) {
    const c = hsv2rgb(...hsv), g = (...a) => `linear-gradient(90deg,${a.map((x) => css(x)).join(",")})`;
    swatch.style.background = css(c);
    s[0].style.background = g(...[0, 1, 2, 3, 4, 5, 6].map((i) => hsv2rgb(i / 6, hsv[1], hsv[2])));
    s[1].style.background = g(hsv2rgb(hsv[0], 0, hsv[2]), hsv2rgb(hsv[0], 1, hsv[2]));
    s[2].style.background = g(hsv2rgb(hsv[0], hsv[1], 0), hsv2rgb(hsv[0], hsv[1], 1));
    s.forEach((e, i) => { e.thumb.style.left = hsv[i] * 100 + "%"; e.setAttribute("aria-valuenow", Math.round(hsv[i] * 100)); });
    hsvIn.value = `${Math.floor(hsv[0] * 360)}°, ${Math.floor(hsv[1] * 100)}%, ${Math.floor(hsv[2] * 100)}%`;
    rgbIn.value = c.map((v) => Math.round(v * 255)).join(", ");
    if (live) onPreview?.(hexOf(c));
  }
  const close = () => { el.remove(); openPicker = null; };
  const cancel = () => { onPreview?.(null); close(); };
  const el = h("div", { className: "cp", role: "dialog", ariaLabel: "Color picker" },
    h("div", { className: "cp-top" }, swatch, h("div", { className: "cp-sliders" }, ...s)),
    h("div", { className: "cp-bottom" }, h("div", {}, h("label", {}, h("b", { textContent: "HSV: " }), hsvIn), h("label", {}, h("b", { textContent: "RGB: " }), rgbIn)),
      h("button", { className: "cp-cancel", textContent: "Cancel", onclick: cancel }),
      h("button", { className: "cp-ok", textContent: "✔", ariaLabel: "Confirm", onclick: () => { const c = hexOf(hsv2rgb(...hsv)); onPreview?.(null); close(); onConfirm(c); } })));
  document.getElementById("ui").append(el);
  openPicker = { cancel }; draw(false);
}
export function closePicker() { openPicker?.cancel(); }

export function notify(message, kind = "info") {
  if (kind === "error" && /^(?:0|0 errors?|error\s*:?\s*0|0\s+errors?)\.?$/i.test(String(message).trim())) return;
  if (message == null || String(message).trim() === "") return;
  let box = document.getElementById("notes");
  const el = h("div", { className: "note " + kind, role: "status" }, h("span", { textContent: message }), h("button", { textContent: "×", ariaLabel: "Dismiss", onclick: () => el.remove() }));
  while (box.children.length > 1) box.firstChild.remove();
  box.append(el); setTimeout(() => el.remove(), kind === "error" ? 9000 : 3500);
}
