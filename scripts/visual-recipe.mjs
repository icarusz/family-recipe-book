// Draws a recipe's "Visual" tab: reads recipes/<slug>/visual.json and writes
// recipes/<slug>/visual.html (inline SVG, styled by .rb-panel-visual in
// theme/prep-list.scss).
//
//   node scripts/visual-recipe.mjs <slug>
//
// visual.json is a list of steps:
//   alt     the step in words, for screen readers
//   items   what goes in, left to right, at most 6: { icon, qty, name, prep }
//           prep is how it's cut, in a word or two ("grated", "chopped")
//   vessel  what it goes into: a name from VESSELS
//   size    optional, printed under the vessel ("8 in")
//   top     optional { qty, name }: added last, on top
//   oven    optional { time, temp }: "15" (minutes) and "450°F"
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// ---------- Drawing helpers ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const at = (x, y, s, k) => `<g transform="translate(${x} ${y})${k ? ` scale(${k})` : ""}">${s}</g>\n`;
const path = (d, cls = "v-line") => `<path class="${cls}" d="${d}"/>`;
const open = (d) => path(d, "v-line v-open"); // detail lines: no fill
const flow = (d) => path(d, "v-flow"); // red arrows
const dot = (x, y, r) => `<circle class="v-line" cx="${x}" cy="${y}" r="${r}"/>`;
const text = (x, y, s, cls) =>
  `<text x="${x}" y="${y}" class="${cls}">${esc(s).replace(/[¼½¾⅓⅔⅛]/g, '<tspan class="v-frac">$&</tspan>')}</text>\n`;

// ---------- Icons ----------
// Ingredients stand on y=0, centred on x=0, about 56 wide and 30-55 tall.
// Few lines, closed outlines first, then one or two detail lines.
const shaker = (x, letter) => at(x, 0, path("M-8-30H8L10 0H-10Z") + path("M-8-30A8 9 0 0 1 8-30Z") + text(0, -10, letter, "v-sp"));
// bone-in: plump body, short bone at the lower right
const thigh = path("M10-13L20-5A4.5 4.5 0 1 1 24-1A4.5 4.5 0 1 1 17 0L6-8Z") +
  path("M-26-24C-27-37-15-45-3-43C10-41 17-31 17-20C17-10 9-4-1-5C-14-6-25-12-26-24Z") + open("M-17-25C-16-32-10-36-4-35");
const gnocco = path("M-6-8H6A8 8 0 0 1 6 8H-6A8 8 0 0 1-6-8Z") + open("M-4-4V4M4-4V4");
const ICONS = {
  cauliflower:
    path("M-22-20A11 11 0 0 1-23-39A12 12 0 0 1-10-52A12 12 0 0 1 10-52A12 12 0 0 1 23-39A11 11 0 0 1 22-20Z") +
    open("M-7-41a7 7 0 0 1 13-1M-15-28a6 6 0 0 1 11-1M5-29a6 6 0 0 1 11 1") +
    path("M-29-29C-33-10-20 0 0 0C-3-14-13-25-29-29Z") + path("M29-29C33-10 20 0 0 0C3-14 13-25 29-29Z"),
  oil: path("M-6-46H6V-38C6-32 14-31 14-22V0H-14V-22C-14-31-6-32-6-38Z") + path("M-7-53H7V-46H-7Z") + open("M-14-17H14"),
  "salt-pepper": shaker(-13, "S") + shaker(13, "P"), // needs no qty or name
  cheese: path("M-28-19L16-42Q28-34 28-19V0H-28Z") + open("M-28-19H28") + dot(-12, -9, 3.5) + dot(11, -8, 2.8) + dot(13, -28, 3),
  carton: path("M-14-35L-8-46H8L14-35V0H-14Z") + path("M-8-53H8V-46H-8Z") + open("M-14-35H14"),
  garlic: path("M-3-44C-3-32-19-29-19-14C-19-4-10 0 0 0C10 0 19-4 19-14C19-29 3-32 3-44Z") + open("M-3-33C-9-22-9-8-5 0M3-33C9-22 9-8 5 0"),
  // halved, cut side forward
  lemon: `<circle class="v-line" cx="0" cy="-23" r="23"/><circle class="v-line" cx="0" cy="-23" r="18"/>` +
    open("M0-41V-5M-15.6-32L15.6-14M15.6-32L-15.6-14"),
  "chicken-thigh": at(0, -6, thigh),
  gnocchi: at(-13, -9, gnocco) + at(13, -9, gnocco) + at(0, -25, gnocco),
  rosemary: open("M0 0V-50" + [[-7, 13], [-16, 14], [-25, 13], [-34, 11], [-42, 7]].map(([y, w]) => `M${-w} ${y - 13}Q${-w * 0.7} ${y - 3} 0 ${y}Q${w * 0.7} ${y - 3} ${w} ${y - 13}`).join("")),
  chili: path("M-17-34Q-7-41 0-31Q7-12 26-5Q3 3-11-12Q-20-23-17-34Z") + open("M-13-37Q-14-44-21-46"),
};

// ---------- Vessels ----------
// Centred on 0,0, about 135 wide, with the food already in them.
const floret =
  path("M-6 3Q-3 7-3.5 13H3.5Q3 7 6 3") +
  path("M-9 4A6.5 6.5 0 0 1-11-7A7 7 0 0 1-4-14A7 7 0 0 1 8-12A6.5 6.5 0 0 1 12-3A6 6 0 0 1 9 4A5 5 0 0 1 0 5A5 5 0 0 1-9 4Z");
const emptySheetPan = path("M-52-26H52L68 22Q69 27 64 27H-64Q-69 27-68 22Z") + open("M-66 18H66");
const sheetPan = (food) =>
  emptySheetPan +
  [[-19, -12], [19, -12], [-38, 5], [0, 5], [38, 5]].map(([x, y]) => at(x, y, food)).join("");
const bakingDish = (food) =>
  [-39, -13, 13, 39].map((x) => at(x, -14, food, 1.25)).join("") +
  path("M-54-3H-66Q-69 8-62 8H-52ZM54-3H66Q69 8 62 8H52Z") + path("M-56-10H56L50 22Q49 27 44 27H-44Q-49 27-50 22Z");
const chickenAndGnocchi =
  [[-45, 11], [-9, 11], [23, 11], [50, 10], [-17, -18], [15, -18], [40, -17]].map(([x, y]) => at(x, y, path("M-4-4.5H4A4.5 4.5 0 0 1 4 4.5H-4A4.5 4.5 0 0 1-4-4.5Z"))).join("") +
  [-31, 0, 31].map((x) => at(x, 7, thigh, 0.5)).join("");
const SHREDS = open("M-40-39l7-4M-20-41l7 4M-3-39l7-4M14-42l7 4M33-39l7-4"); // drawn when a step has a topping
const VESSELS = {
  "sheet-pan-florets": sheetPan(floret),
  "sheet-pan-chicken-gnocchi": emptySheetPan + chickenAndGnocchi,
  "baking-dish-florets": bakingDish(floret),
};
const oven = ({ time, temp }) =>
  path("M-50-50H50V50H-50Z") + open("M-50-31H50") + dot(-37, -40.5, 3) + dot(37, -40.5, 3) + open("M-14-40.5H14") +
  path("M-38-20H38V38H-38Z") + text(0, 11, time, "v-time") + text(0, 27, "min", "v-unit") + text(0, 76, temp, "v-deg");

// ---------- Layout ----------
const MAIN = 286; // the main line: every vessel and oven is centred on it
const ROW = 70; // ingredients stand here
const GATHER = 128; // red line under the ingredients
const PITCH = 78; // between ingredients
const PREP = 15; // everything below moves down this much when there is a prep line
const prepRoom = (items) => (items.some((i) => i.prep) ? PREP : 0);

const right = (x, y) => flow(`M${x - 17} ${y}H${x + 17}M${x + 9} ${y - 7}L${x + 17} ${y}L${x + 9} ${y + 7}`);
const pick = (set, name) => {
  if (!set[name]) throw new Error(`unknown drawing "${name}". Have: ${Object.keys(set).join(", ")}`);
  return set[name];
};

const drawItems = (items, x) => items.map(({ icon, qty, name, prep }, i) =>
  at(x(i), ROW, pick(ICONS, icon)) + (qty ? text(x(i), 94, qty, "v-qty") : "") + (name ? text(x(i), 111, name, "v-name") : "") + (prep ? text(x(i), 127, prep, "v-prep") : "")).join("");

// cx: middle of the ingredient row, vx: vessel, ox: oven
function drawStep({ items, vessel, size, top, oven: bake }, { cx, vx, ox, pitch = PITCH, main = MAIN, gather = GATHER }) {
  const x = (i) => cx + (i - (items.length - 1) / 2) * pitch;
  let s = drawItems(items, x);
  const end = pitch * 0.36, tip = main - 60;
  if (items.length > 1) s += flow(`M${x(0) - end} ${gather}H${x(items.length - 1) + end}`);
  s += flow(`M${vx} ${gather}V${tip}M${vx - 7} ${tip - 8}L${vx} ${tip}L${vx + 7} ${tip - 8}`);
  s += at(vx, main, pick(VESSELS, vessel) + (top ? SHREDS : ""));
  if (top) {
    s += text(vx + 64, gather + 37, top.qty, "v-qty") + text(vx + 64, gather + 54, top.name, "v-name");
    s += flow(`M${vx + 62} ${gather + 63}Q${vx + 61} ${gather + 82} ${vx + 44} ${gather + 99}M${vx + 45} ${gather + 88}L${vx + 44} ${gather + 99}L${vx + 55} ${gather + 98}`);
  }
  if (size) s += text(vx, main + 76, size, "v-deg");
  if (bake) s += right((vx + ox) / 2 + 8, main) + at(ox, main, oven(bake));
  return s;
}

const svg = (w, h, alt, body) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(alt)}">\n${body}</svg>`;

// iPad and wider: up to two steps on one continuous line, evenly spaced.
function drawWide(steps) {
  const half = (s) => Math.max(((s.items.length - 1) / 2) * PITCH + (s.items.length > 5 ? 42 : 34), 70);
  let gap = 192; // between neighbours on the main line
  const stations = (s) => (s.oven ? 2 : 1);
  steps.slice(1).forEach((s, i) => { gap = Math.max(gap, (half(steps[i]) + half(s) + 24) / stations(steps[i])); });
  const drop = prepRoom(steps.flatMap((s) => s.items));
  const main = (steps.some((s) => s.top) ? MAIN : MAIN - 30) + drop;
  let cx = half(steps[0]) + 8, vx = cx, width = 0, body = "";
  // A long first row would leave a hole under its left end: start the main
  // line near the left edge instead and stretch it to the same right end.
  if (cx > 200) {
    const n = steps.slice(0, -1).reduce((sum, s) => sum + stations(s), 0) || 1, last = cx + gap * n;
    vx = 120;
    gap = (last - vx) / n;
  }
  steps.forEach((s, i) => {
    const ox = vx + gap;
    if (i) { body += right(vx - gap / 2 - 8, main); cx = vx; }
    body += drawStep(s, { cx, vx, ox, main, gather: GATHER + drop });
    width = Math.max(width, vx + half(s) + 8, s.oven ? ox + 64 : 0);
    vx += gap * stations(s);
  });
  return svg(width, main + 86, steps.map((s) => s.alt).join(" "), body);
}

// Phones: one row per step. Six ingredients stand in two rows of three.
function drawNarrow(s) {
  if (s.items.length > 5) {
    const first = s.items.slice(0, 3), extra = 116 + prepRoom(first), rest = { ...s, items: s.items.slice(3) };
    const { h, body } = narrowBody(rest);
    return svg(360, h + extra, s.alt, drawItems(first, (i) => 180 + (i - 1) * 96) + at(0, extra, body));
  }
  const { h, body } = narrowBody(s);
  return svg(360, h, s.alt, body);
}
function narrowBody(s) {
  const drop = prepRoom(s.items), main = (s.top ? MAIN : MAIN - 40) + drop;
  const spot = { cx: 180, pitch: s.items.length > 4 ? 72 : s.items.length > 3 ? 84 : 96, vx: s.oven ? 86 : 180, ox: 284, main, gather: GATHER + drop };
  return { h: main + 86, body: drawStep(s, spot) };
}

// ---------- Run ----------
const slug = process.argv[2];
if (!slug) { console.error("usage: node scripts/visual-recipe.mjs <slug>"); process.exit(1); }
const dir = fileURLToPath(new URL(`../recipes/${slug}/`, import.meta.url));
const steps = JSON.parse(readFileSync(dir + "visual.json", "utf8"));
steps.forEach((s, i) => {
  if (!s.items?.length || s.items.length > 6) throw new Error(`step ${i + 1}: needs 1 to 6 items, has ${s.items?.length ?? 0}`);
});
const lines = [];
for (let i = 0; i < steps.length; i += 2) lines.push(drawWide(steps.slice(i, i + 2)));
writeFileSync(dir + "visual.html", `<!-- Generated from visual.json by scripts/visual-recipe.mjs. Edit those, not this file. -->
<div class="rb-vis-wide">
${lines.join("\n")}
</div>
<ol class="rb-vis-narrow">
${steps.map((s) => `<li>${drawNarrow(s)}</li>`).join("\n")}
</ol>
`);
console.log(`wrote recipes/${slug}/visual.html`);
