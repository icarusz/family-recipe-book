// Draws a recipe's "Visual" tab: reads recipes/<slug>/visual.json and writes
// recipes/<slug>/visual.html (inline SVG, styled by .rb-panel-visual in
// theme/prep-list.scss).
//
//   node scripts/visual-recipe.mjs <slug>
//
// visual.json is a list of steps:
//   alt     the step in words, for screen readers
//   items   what goes in, left to right, at most 6: { icon, qty, name, prep }
//           (only a join step can leave them out)
//           prep is how it's cut, in a word or two ("grated", "chopped")
//   vessel  what it goes into: a name from VESSELS
//   size    optional, printed under the vessel ("8 in")
//   top     optional { qty, name, drawing }: added last, on top. drawing is a
//           name from TOPPINGS, "shreds" if left out
//   oven    optional { time, temp, note }: "15" (minutes) and "450°F". note is
//           one or two short lines underneath, only for what the drawing can't
//           show: a different pan ("9 in springform") or stirring
//   stove   optional { time, heat, note }: flames under the vessel, "30 min" and
//           "simmer"; leave out time when there is none. note as for the oven
//   row     optional, true to start a new row here on iPad and wider. Rows then
//           start only at these steps. Leave it out: rows fill up on their own
//   separate  optional, true when the step starts a new component in its own
//           pan (biscuit dough after the filling): no arrow leads into it
//   join    optional, true when the two steps before it, each in its own pan,
//           both go into this one: iPad draws it between them, with an arrow
//           from each side (first on its row, the arrow from the row above is
//           the left one)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// ---------- Drawing helpers ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const at = (x, y, s, k) => `<g transform="translate(${x} ${y})${k ? ` scale(${k})` : ""}">${s}</g>\n`;
const path = (d, cls = "v-line") => `<path class="${cls}" d="${d}"/>`;
const open = (d) => path(d, "v-line v-open"); // detail lines: no fill
const flow = (d) => path(d, "v-flow"); // red arrows
const turn = (d) => path(d, "v-flow v-turn"); // lighter: from one row to the next
const dot = (x, y, r) => `<circle class="v-line" cx="${x}" cy="${y}" r="${r}"/>`;
const text = (x, y, s, cls) =>
  `<text x="${x}" y="${y}" class="${cls}">${cls === "v-qty" ? esc(s).replace(/[¼½¾⅓⅔⅛]/g, '<tspan class="v-frac">$&</tspan>') : esc(s)}</text>\n`;

// ---------- Icons ----------
// Ingredients stand on y=0, centred on x=0, about 56 wide and 30-55 tall.
// Few lines, closed outlines first, then one or two detail lines.
const shaker = (x, letter) => at(x, 0, path("M-8-30H8L10 0H-10Z") + path("M-8-30A8 9 0 0 1 8-30Z") + text(0, -10, letter, "v-sp"));
// bone-in: plump body, short bone at the lower right
const thigh = path("M10-13L20-5A4.5 4.5 0 1 1 24-1A4.5 4.5 0 1 1 17 0L6-8Z") +
  path("M-26-24C-27-37-15-45-3-43C10-41 17-31 17-20C17-10 9-4-1-5C-14-6-25-12-26-24Z") + open("M-17-25C-16-32-10-36-4-35");
const gnocco = path("M-6-8H6A8 8 0 0 1 6 8H-6A8 8 0 0 1-6-8Z") + open("M-4-4V4M4-4V4");
// lying to the right: tip at x=0, stalk back to x=-len
const spear = (len) => path(`M${-len}-4H-17Q-8-7.5 0 0Q-8 7.5-17 4H${-len}Z`) + open("M-17-4Q-11-3-9 1M-12 5Q-8 3-5-3");
// scored on top, a small knot at each end
const sausage = path("M-28-29L-34-34M28-29L34-34") + path("M-27-32C-34-29-33-20-28-14C-14 3 14 3 28-14C33-20 34-29 27-32C22-34 19-28 15-24C7-17-7-17-15-24C-19-28-22-34-27-32Z") + open("M-17-20L-20-11M-1-17V-7M15-20L18-11");
const mushroom = path("M-8-22C-7-12-11-5-9 0H9C11-5 7-12 8-22Z") + path("M-27-22C-28-39-14-48 0-48C14-48 28-39 27-22Q0-15-27-22Z") + open("M-15-32Q-11-39-4-40");
const leaf = path("M0-54C10-54 13-44 7-39C18-42 21-31 8-26C18-26 17-15 4-14L0-11L-4-14C-17-15-18-26-8-26C-21-31-18-42-7-39C-13-44-10-54 0-54Z") + open("M0 0V-44M0-20L-8-25M0-20L8-25M0-30L-8-35M0-30L8-35");
// Dressing seen a little from above, so the liquid shows.
const dressing = path("M-60-14C-58 12-38 30-18 30H18C38 30 58 12 60-14Z") + `<ellipse class="v-line" cx="0" cy="-14" rx="60" ry="13"/>`;
// Side views of a tub and a jar, and a citrus half (r: size)
const tub = path("M-22-34H22L18 0H-18Z") + path("M-25-41H25V-34H-25Z");
const citrus = (r) => `<circle class="v-line" cx="0" cy="${-r}" r="${r}"/><circle class="v-line" cx="0" cy="${-r}" r="${r - 5}"/>` +
  open([0, 60, 120].map((a) => { const x = (r - 5) * Math.sin((a * Math.PI) / 180), y = (r - 5) * Math.cos((a * Math.PI) / 180); return `M${x.toFixed(1)} ${(-r - y).toFixed(1)}L${(-x).toFixed(1)} ${(-r + y).toFixed(1)}`; }).join(""));
const oat = path("M-9 0C-7-6 7-6 9 0C7 6-7 6-9 0Z") + open("M-5 0H5");
const pecan = path("M0-13C9-13 11-5 10 1C9 9 4 13 0 13C-4 13-9 9-10 1C-11-5-9-13 0-13Z") + open("M0-9V9M-5-6Q-7 0-4 6M5-6Q7 0 4 6");
const seed = path("M0-11C7-3 8 9 0 10C-8 9-7-3 0-11Z");
const coconutChip = path("M-13 4C-12-8 8-12 14-3C6-5-4-2-8 7Z");
const turned = (x, y, a, d, k = 1) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${k})">${d}</g>`;
// boneless: a flat, uneven piece
const boneless = path("M-29-15C-31-28-19-35-8-32C1-37 17-36 24-27C32-20 30-7 20-3C10 2-1-2-10 0C-20 2-28-5-29-15Z") + open("M-18-22Q-10-27-2-24M3-12Q12-10 19-16");
const segment = path("M-12-5Q0 9 12-5Q0-9-12-5Z") + open("M-4-5L-3 0M4-5L3 0");
const flakes = open("M-9-11l5-2M1-14l5 2M8-8l4-3M-4-6l5 1M-13-4l4 1M5-3l5 0");
const heap = path("M-29 0C-24-12-12-24 0-25C12-24 24-12 29 0Z");
const almond = path("M0-12C8-4 9 8 0 11C-9 8-8-4 0-12Z") + open("M-3-3Q-4 3-2 6M3-3Q4 3 2 6");
const egg = path("M0-19C8-19 14-4 14 3C14 11 8 16 0 16C-8 16-14 11-14 3C-14-4-8-19 0-19Z");
const broccoliFloret = path("M-5 2Q-3 8-4 16H4Q3 8 5 2Z") + path("M-11 5A6 6 0 0 1-14-5A7 7 0 0 1-8-14A8 8 0 0 1 7-15A7 7 0 0 1 14-5A6 6 0 0 1 11 5Q5 8 0 4Q-5 8-11 5Z") ;
const dotted = open("M-6-6h.1M1-9h.1M6-3h.1M-1-1h.1");
const baconStrip = path("M-28-5Q-21-11-14-5T0-5T14-5T28-5V5Q21 11 14 5T0 5T-14 5T-28 5Z") + open("M-28 0Q-21-6-14 0T0 0T14 0T28 0");
const chip = path("M0-8Q2-3 7 1Q8 5 0 5Q-8 5-7 1Q-2-3 0-8Z");
const puffed = (h) => path(`M-50 0Q-55 ${-h / 2}-48 ${-h}Q-24 ${-h - 7} 0 ${-h - 3}T48 ${-h}Q55 ${-h / 2} 50 0Z`);
// Curly kale: a ruffled outline, stalk and a few veins, standing on y=0
const ruffle = (pts) => path(`M${pts[0].join(" ")}` + pts.slice(1).map(([x, y], i) => { const r = (Math.hypot(x - pts[i][0], y - pts[i][1]) * 0.56).toFixed(1); return `A${r} ${r} 0 0 1 ${x} ${y}`; }).join("") + "Z");
const kaleLeaf = path("M-2.5 0L-2-20H2L2.5 0Z") + ruffle([[-3, -12], [-14, -10], [-21, -18], [-19, -28], [-22, -38], [-14, -46], [-7, -54], [4, -55], [13, -48], [21, -40], [19, -30], [22, -20], [15, -11], [3, -12]]) + open("M0-12V-44M0-20L-10-27M0-20L10-27M0-31L-8-38M0-31L8-38");
// Elbow macaroni, opening downwards
const elbow = path("M-12 6A12 12 0 0 1 12 6Q8.5 8.5 5 6A5 5 0 0 0-5 6Q-8.5 8.5-12 6Z") + open("M-12 6Q-8.5 3.5-5 6M5 6Q8.5 3.5 12 6");
// Curled, head at the upper right, tail fan at the lower right
const shrimp = path("M5-3Q13-13 24-13Q21-7 23-2Q12 2 5-3Z") + path("M20-29C22-41 10-48-3-47C-20-46-30-35-29-21C-28-7-13 2 5-1L8-9C-3-8-10-13-10-20C-10-28-3-30 4-28C10-26 17-24 20-29Z") + open("M-6-29L-14-44M-10-22L-28-29M-9-15L-24-7M-2-10L-7-1M10-38h.1");
const ICONS = {
  "puff-pastry": path("M-28-8L-16-24H30L18-8Z") + path("M-28-8H18V0H-28Z") + path("M18-8L30-24V-16L18 0Z") + open("M-28-4H18L30-20"),
  "pastry-split": at(0, 0, puffed(9), 0.56) + at(0, -17, puffed(12), 0.56),
  "almonds-sliced": [[-17, -8, -30], [3, -7, 20], [20, -9, 70], [-7, -23, 60], [12, -25, -15]].map(([x, y, a]) => turned(x, y, a, path("M0-11C7-4 8 7 0 10C-8 7-7-4 0-11Z") + open("M0-5V4"))).join(""),
  "almond-flour": path("M-19-42Q0-47 19-42L21 0H-21Z") + path("M-19-42L-16-52H16L19-42Q0-47-19-42Z") + at(0, -20, almond),
  egg: at(0, -19, egg, 1.15),
  rum: path("M-5-44H5V-37C5-32 14-31 14-24V0H-14V-24C-14-31-5-32-5-37Z") + path("M-7-52H7V-44H-7Z") + path("M-14-20H14V-6H-14Z"),
  "almond-extract": path("M-5-35H5V-30C12-29 13-26 13-21V0H-13V-21C-13-26-12-29-5-30Z") + path("M-7-46H7V-35H-7Z") + at(0, -11, almond, 0.75),
  "almond-filling": path("M-28-22H28C27-8 18 0 9 0H-9C-18 0-27-8-28-22Z") + path("M-24-22C-25-31-14-35-9-30C-4-38 9-37 11-30C19-34 26-29 24-22Z"),
  bacon: at(0, -30, baconStrip) + at(0, -9, baconStrip),
  paprika: path("M-13-32H13Q16-32 16-29V-3Q16 0 13 0H-13Q-16 0-16-3V-29Q-16-32-13-32Z") + path("M-14-43H14V-32H-14Z") + open("M-16-19Q-8-23 0-19T16-19M-6-38h.1M0-38h.1M6-38h.1"),
  broccoli: path("M-7-24Q-5-12-9 0H9Q5-12 7-24Z") + path("M-20-19A10 10 0 0 1-25-35A11 11 0 0 1-14-46A13 13 0 0 1 11-49A11 11 0 0 1 25-36A10 10 0 0 1 20-19Q13-15 7-21Q0-15-7-21Q-13-15-20-19Z") + open("M-14-32h.1M-6-39h.1M4-36h.1M13-39h.1M14-28h.1M-3-28h.1"),
  bananas: path("M20-46L25-44C32-20 12 1-20-1Q-25-4-22-8C0-8 17-22 20-46Z") + path("M20-46C10-30-4-22-24-22Q-28-19-26-15C2-10 18-22 22-40Z") + path("M18-52L26-50L25-43L19-45Z"),
  "chocolate-chips": [[-19, -5], [0, -5], [19, -5], [-10, -18], [10, -18], [0, -31]].map(([x, y]) => at(x, y, chip, 1.15)).join(""),
  clementine: citrus(21),
  "clementine-sliced": at(-13, 0, citrus(17)) + at(14, 0, citrus(17)),
  lime: path("M-27-17C-23-31-10-34 0-34C10-34 23-31 27-17C23-3 10 0 0 0C-10 0-23-3-27-17Z") + open("M-16-22Q-9-28 0-28M18-17h.1M12-9h.1M10-22h.1"),
  shallot: path("M-31-7C-20-9-15-26 5-26C20-26 29-17 27-10C25 0 9 1-3 0C-16-1-21-4-31-7Z") + open("M-31-7C-16-11-6-18 8-18C17-18 23-14 27-10M-31-7C-14-8 6-10 27-10"),
  salmon: path("M-30-12C-24-25-2-31 24-26Q32-24 30-16L28-6Q27 0 20 0H-22Q-32-3-30-12Z") + open("M-30-7Q0-14 29-10M-14-21L-9-13M0-24L4-14M14-25L17-14"),
  oats: [[-19, -6, 0], [2, -6, 0], [22, -6, 0], [-9, -18, -14], [13, -18, 12], [2, -30, 0]].map(([x, y, a]) => turned(x, y, a, oat)).join(""),
  pecans: turned(-14, -13, -12, pecan) + turned(14, -13, 14, pecan) + turned(0, -34, 80, pecan),
  "pumpkin-seeds": [[-19, -10, -20], [0, -10, 8], [19, -10, 24], [-9, -30, 14], [11, -30, -12]].map(([x, y, a]) => turned(x, y, a, seed)).join(""),
  "sunflower-seeds": [[-19, -10, -20], [0, -10, 8], [19, -10, 24], [-9, -30, 14], [11, -30, -12]].map(([x, y, a]) => turned(x, y, a, seed + open("M-2-4Q-4 2-2 7M2-4Q4 2 2 7"))).join(""),
  coconut: [[-13, -7, 0], [14, -7, 14], [0, -21, -8], [-10, -34, 10]].map(([x, y, a]) => turned(x, y, a, coconutChip)).join(""),
  "maple-syrup": open("M12-33C27-34 27-14 16-14") + path("M-5-43H5V-36C5-30 17-29 17-16V-5Q17 0 12 0H-12Q-17 0-17-5V-16C-17-29-5-30-5-36Z") + path("M-7-51H7V-43H-7Z") + path("M0-24L3-19L8-20L6-14L9-11L2-9V-5H-2V-9L-9-11L-6-14L-8-20L-3-19Z"),
  miso: tub + open("M-13-15Q-6-21 0-15T13-15"),
  "sour-cream": tub + path("M-10-22Q-2-31 1-26Q9-25 9-18Q5-11-1-12Q-11-11-10-22Z"),
  mirin: path("M-5-46H5V-36C5-30 11-29 11-21V0H-11V-21C-11-29-5-30-5-36Z") + path("M-6-54H6V-46H-6Z") + path("M-11-18H11V-6H-11Z"),
  grapefruit: citrus(27),
  "chicken-boneless": boneless,
  "chicken-sliced": [-21, -7, 7, 21].map((x) => turned(x, -17, 12, path("M-6-14Q0-19 6-14V13Q0 18-6 13Z"))).join(""),
  yeast: path("M-17-38H17Q20-38 20-34V-4Q20 0 16 0H-16Q-20 0-20-4V-34Q-20-38-17-38Z") + path("M-18-47H18V-38H-18Z") + at(0, -8, flakes),
  // always this spice jar, never loose flakes
  "pepper-flakes": path("M-13-36H13Q17-36 17-32V-3Q17 0 14 0H-14Q-17 0-17-3V-32Q-17-36-13-36Z") + path("M-15-47H15V-36H-15Z") + open("M-17-26H17M-6-41.5h.1M0-41.5h.1M6-41.5h.1") + at(0, -7, flakes),
  panko: heap + open("M-15-7h5v3M-2-5l3-4l3 4M10-9l5 2M-7-15l4 3M4-18l4 2"),
  guinness: path("M-15-52H15C18-34 12-24 11 0H-11C-12-24-18-34-15-52Z") + open("M-16-39H16"),
  cocoa: path("M-19-36H19V0H-19Z") + path("M-21-44H21V-36H-21Z") + path("M0-27C9-27 9-9 0-9C-9-9-9-27 0-27Z") + open("M1-27Q-4-18 0-9"),
  eggs: turned(-13, -16, -8, path("M0-19C8-19 14-4 14 3C14 11 8 16 0 16C-8 16-14 11-14 3C-14-4-8-19 0-19Z")) + turned(14, -16, 8, path("M0-19C8-19 14-4 14 3C14 11 8 16 0 16C-8 16-14 11-14 3C-14-4-8-19 0-19Z")),
  vanilla: path("M-5-35H5V-30C12-29 13-26 13-21V0H-13V-21C-13-26-12-29-5-30Z") + path("M-7-46H7V-35H-7Z") + path("M-13-19H13V-6H-13Z"),
  "baking-soda": path("M-18-42L-12-48H24L18-42Z") + path("M18-42L24-48V-6L18 0Z") + path("M-18-42H18V0H-18Z") + text(0, -17, "SODA", "v-sp"),
  "cream-cheese": path("M-30-16L-20-27H31L21-16Z") + path("M-30-16H21V0H-30Z") + path("M21-16L31-27V-11L21 0Z") + open("M-16-16V0M7-16V0"),
  asparagus: [-17, 17, 0].map((a) => `<g transform="rotate(${a}) translate(0 ${a ? -51 : -55}) rotate(-90)">${spear(a ? 51 : 55)}</g>`).join("") + path("M-11-21Q0-18 11-21L9-12Q0-9-9-12Z"),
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
  "ground-beef": path("M-28-7C-31-17-24-20-21-22C-21-31-12-34-7-32C-3-40 9-39 11-31C19-32 24-26 22-20C30-18 31-8 26-4Q23 0 17 0H-19Q-26 0-28-7Z") +
    open("M-14-22a5 5 0 0 1 9-1M3-25a5 5 0 0 1 9 2M-19-9a5 5 0 0 1 9-1M-3-12a5 5 0 0 1 9 0M12-9a5 5 0 0 1 9 0"),
  onion: path("M-4-50C-3-43-5-40-11-38C-34-32-33-4-5-4H5C33-4 34-32 11-38C5-40 3-43 4-50Z") + open("M-5-38C-19-28-17-12-5-4M5-38C19-28 17-12 5-4M-5-4L-8 0M0-4V0M5-4L8 0"),
  carrot: open("M15-39Q14-49 7-52M17-40Q21-48 20-55M20-37Q28-41 32-47") + path("M12-40Q20-42 23-33Q22-27 15-21L-26 0Q-29 0-27-4L3-33Q7-38 12-40Z") + open("M2-31L8-25M-8-21L-3-16"),
  ginger: path("M-27-13C-29-22-20-26-13-23C-13-31-14-40-6-42C2-43 4-35 3-27C8-28 12-31 15-36C19-42 28-38 27-31C26-23 20-19 18-13C16-4 7 0-3-1C-13 0-25-3-27-13Z") + open("M-13-23Q-9-20-4-21M3-27Q7-23 12-23M-17-9Q-13-6-9-7"),
  wine: path("M-14-52H14C17-34 12-23 0-23C-12-23-17-34-14-52Z") + open("M-14-39H14M0-23V0M-11 0H11"),
  potato: path("M-28-17C-29-31-15-39 0-36C16-38 29-29 28-15C27-3 13 1-1 0C-16 1-27-5-28-17Z") + open("M-14-22l4 2M3-27l4-1M-4-10l4 1M15-15l3-3"),
  sugar: path("M-19-25Q-11-41 0-41Q11-41 19-25Z") + path("M-26-25H26C26-9 16 0 8 0H-8C-16 0-26-9-26-25Z") + open("M-6-32h.1M4-34h.1M8-29h.1"),
  water: path("M-15-44H15L11 0H-11Z") + open("M-14-31Q-7-35 0-31T14-31"),
  "soy-sauce": path("M-5-42H5C5-33 16-29 16-14V0H-16V-14C-16-29-5-33-5-42Z") + path("M-7-51H7V-42H-7Z") + path("M-16-19H16V-6H-16Z"),
  celery: open("M-9-34L-20-52M-9-36L-6-55M9-36L6-53M9-34L20-50") + path("M-15-36Q0-42 15-36L10 0H-10Z") + open("M-7-36L-5-3M0-37V-3M7-36L5-3"),
  thyme: open("M0 0Q3-26-3-52") + [[-9, 1], [-20, 2], [-31, 1], [-42, -1]].map(([y, x]) => path(`M${x} ${y}Q${x - 7} ${y - 11} ${x - 14} ${y - 6}Q${x - 9} ${y + 2} ${x} ${y}ZM${x} ${y}Q${x + 7} ${y - 11} ${x + 14} ${y - 6}Q${x + 9} ${y + 2} ${x} ${y}Z`)).join(""),
  parsley: open("M0 0V-28M0-10Q-10-16-14-26M0-10Q10-16 14-26") + [[-15, -28], [15, -28], [0, -39]].map(([x, y]) => at(x, y, path("M0 9Q-5 10-6 5Q-14 5-11-2Q-13-10-5-9Q0-16 5-9Q13-10 11-2Q14 5 6 5Q5 10 0 9Z"))).join(""),
  "bay-leaf": path("M-20-4C-26-26-6-46 22-48C26-22 8 0-20-4Z") + open("M-27 2L12-38M-8-17L-10-29M-8-17L5-15M2-28L1-38M2-28L13-27"),
  butter: path("M-28-18L-16-30H28L16-18Z") + path("M-28-18H16V0H-28Z") + path("M16-18L28-30V-12L16 0Z") + open("M-13-18V-11M2-18V-11"),
  "butter-cubes": [[-15, 0], [15, 0], [0, -21]].map(([x, y]) => at(x, y, path("M-12-13L-7-19H12L7-13Z") + path("M-12-13H7V0H-12Z") + path("M7-13L12-19V-6L7 0Z"))).join(""),
  flour: path("M-19-42Q0-47 19-42L21 0H-21Z") + path("M-19-42L-16-52H16L19-42Q0-47-19-42Z") + open("M0-9V-31M0-13Q-8-14-9-21Q-1-20 0-13Q8-14 9-21Q1-20 0-13M0-23Q-8-24-9-31Q-1-30 0-23Q8-24 9-31Q1-30 0-23"),
  gelatin: path("M-17-46H17V0H-17Z") + open("M-17-39H17M-17-6H17M-6-20h.1M4-25h.1M7-16h.1M-3-13h.1M-5-29h.1"),
  peas: path("M-30-28C-20-2 20-2 30-28C18-18-18-18-30-28Z") + [[-15, -19], [0, -16], [15, -19]].map(([x, y]) => dot(x, y, 6.5)).join("") + open("M30-28Q35-32 33-38"),
  pimento: path("M-2-38C-12-45-27-36-23-19C-20-5-10 1 0-3C10 1 20-5 23-19C27-36 12-45 2-38Z") + open("M0-39Q0-47 7-50M-9-33Q-13-18-5-7M9-33Q13-18 5-7"),
  worcestershire: path("M-4-46H4V-34C4-28 12-27 12-19V0H-12V-19C-12-27-4-28-4-34Z") + path("M-6-54H6V-46H-6Z") + path("M-12-17H12V-5H-12Z"),
  "shredded-chicken": [[-14, -5, -8], [13, -5, 10], [0, -17, -4], [-11, -28, 12], [12, -29, -14]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})">${path("M-15-3Q-6-7 3-5L16-6Q13-1 15 3Q4 2-4 4L-15 3Q-12 0-15-3Z") + open("M-8 0L7-1")}</g>`).join(""),
  salt: shaker(0, "S"),
  pepper: shaker(0, "P"),
  "baking-powder": path("M-17-40H17V0H-17Z") + path("M-19-48H19V-40H-19Z") + path("M-17-30H17V-11H-17Z") + text(0, -16.5, "BP", "v-sp"),
  "biscuit-dough": path("M-24 0C-32-9-25-19-18-19C-18-31-5-36 1-31C11-37 22-28 19-19C29-17 30-5 23 0Z") + open("M-13-16q4-5 9-3M4-23q5-2 8 2M3-8q5-3 9 0"),
  sausage,
  mushroom,
  arugula: leaf,
  vinegar: open("M8-33C27-37 28-12 15-11") + path("M-5-44H5V-34C5-27 17-24 17-12C17-4 11 0 5 0H-5C-11 0-17-4-17-12C-17-24-5-27-5-34Z") + dot(0, -49, 5) + open("M-16-15H16"),
  bread: path("M-30-13C-31-29-15-38 2-38C19-38 31-28 30-13C30-4 24 0 15 0H-15C-24 0-30-4-30-13Z") + open("M-17-30Q-10-25-9-16M-3-34Q4-28 5-19M11-33Q18-27 19-18"),
  dressing: at(0, -15, dressing + dot(-20, -14, 3) + dot(8, -11, 3) + dot(26, -17, 3), 0.5),
  kale: kaleLeaf,
  "tomato-paste": path("M-17-40V-3Q0 4 17-3V-40Z") + `<ellipse class="v-line" cx="0" cy="-40" rx="17" ry="5"/>` + path("M0-25C12-29 15-9 0-9C-15-9-12-29 0-25Z") + open("M0-25L-5-29M0-25L5-29M0-25V-31"),
  macaroni: [[-15, -10, 0], [15, -10, 0], [0, -30, 0]].map(([x, y, a]) => turned(x, y, a, elbow, 1.1)).join(""),
  "hot-sauce": path("M-4-46H4V-35C4-29 11-28 11-21V0H-11V-21C-11-28-4-29-4-35Z") + path("M-5-55H5V-46H-5Z") + path("M-11-20H11V-4H-11Z") + open("M-6-14Q-4-8 6-8Q3-14-3-16ZM-5-15L-7-17"),
  shrimp,
  scallions: [[-9, -12], [9, 12], [0, 0]].map(([x, a]) => turned(x, 0, a, open("M-2-30L-9-54M0-30V-56M2-30L9-54") + path("M-3-32H3L4-7Q4 0 0 0Q-4 0-4-7Z") + open("M-4-12H4"))).join(""),
  corn: path("M0-54C10-54 13-38 12-24C11-10 7-4 0-4C-7-4-11-10-12-24C-13-38-10-54 0-54Z") + open("M-4-52V-20M4-52V-20M-11-42H11M-12-32H12") + path("M0 0C-16 0-21-14-19-32C-9-28-2-16 0 0Z") + path("M0 0C16 0 21-14 19-32C9-28 2-16 0 0Z"),
  chili: path("M-17-34Q-7-41 0-31Q7-12 26-5Q3 3-11-12Q-20-23-17-34Z") + open("M-13-37Q-14-44-21-46"),
  // whole smoked trout, head to the left
  trout: path("M17-19L32-31Q29-19 32-7Z") + path("M-32-18C-22-33 2-33 20-20V-17C2-4-22-5-32-18Z") + open("M-19-27Q-14-18-19-10M-26-20h.1M-8-22h.1M0-24h.1M7-21h.1M-4-17h.1M4-16h.1"),
  dill: open("M0 0Q2-14 0-34" + [[0, -34, 0, 1], [0, -26, -42, 1], [0, -26, 42, 1], [1, -12, -62, 0.95], [1, -12, 62, 0.95]].map(([x, y, a, k]) => {
    const pt = (u, v) => { const r = (a * Math.PI) / 180; return `${(x + k * (u * Math.cos(r) - v * Math.sin(r))).toFixed(1)} ${(y + k * (u * Math.sin(r) + v * Math.cos(r))).toFixed(1)}`; };
    return `M${pt(0, 0)}L${pt(0, -21)}M${pt(-6, -17)}L${pt(0, -9)}L${pt(6, -17)}`;
  }).join("")),
  chives: open([[-10, -17], [-6, -10], [-2, -3], [2, 4], [6, 11], [10, 18]].map(([x, t], i) => `M${x * 0.7} 0L${x * 0.5} -18L${t} ${i % 2 ? -54 : -49}`).join("")) + path("M-9-21H9V-14H-9Z"),
  // prepared, in a jar with the root on its label
  horseradish: path("M-17-36H17Q20-36 20-32V-3Q20 0 17 0H-17Q-20 0-20-3V-32Q-20-36-17-36Z") + path("M-18-46H18V-36H-18Z") + path("M-6-26H6Q5-13 0-5Q-5-13-6-26Z") + open("M-4-26L-7-32M0-26V-33M4-26L7-32M-4-18H1M-1-13H3"),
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
const lid = path("M-54-16Q-50-34 0-34Q50-34 54-16Z") + dot(0, -39, 4.5);
// Skillet from the side: shallow, one long handle.
const skillet = (food) => food + path("M40 8L68 0Q74 0 73 6L42 17Z") + path("M-46 4H46L38 26Q36 30 31 30H-31Q-36 30-38 26Z");
const platter = (food) =>
  `<ellipse class="v-line" cx="0" cy="2" rx="68" ry="29"/><ellipse class="v-line" cx="0" cy="0" rx="57" ry="21"/>` + food;
const bakingDish = (food) =>
  [-39, -13, 13, 39].map((x) => at(x, -14, food, 1.25)).join("") +
  path("M-54-3H-66Q-69 8-62 8H-52ZM54-3H66Q69 8 62 8H52Z") + path("M-56-10H56L50 22Q49 27 44 27H-44Q-49 27-50 22Z");
const chickenAndGnocchi =
  [[-45, 11], [-9, 11], [23, 11], [50, 10], [-17, -18], [15, -18], [40, -17]].map(([x, y]) => at(x, y, path("M-4-4.5H4A4.5 4.5 0 0 1 4 4.5H-4A4.5 4.5 0 0 1-4-4.5Z"))).join("") +
  [-31, 0, 31].map((x) => at(x, 7, thigh, 0.5)).join("");
// Pot: the food shows above the rim, like the baking dish.
const crumb = path("M-8 5C-12-2-6-7-2-6C2-10 10-6 8 0C11 4 7 7 3 6Q-2 9-8 5Z");
const carrotChunk = path("M-9 7L-3-8H9L3 7Z");
const onionSlice = open("M-8 5C-8-9 8-9 8 5M-3 5C-3-3 3-3 3 5");
const potatoChunk = path("M-11-5L2-11L12-4V8H-11Z") + open("M-11-5L1-1L12-4M1-1V8");
const pot = (food) =>
  food.map(([x, y, f]) => at(x, y, f)).join("") +
  path("M-52-6H-62Q-67-6-67-1V3Q-67 8-62 8H-52ZM52-6H62Q67-6 67-1V3Q67 8 62 8H52Z") + path("M-54-16H54V20Q54 30 44 30H-44Q-54 30-54 20Z");
const celerySlice = open("M-6 5C-8-7 8-7 6 5M-2 5C-3-1 3-1 2 5");
const poachedThigh = at(0, 6, thigh, 0.55);
const pea = dot(0, 0, 4.5);
const pimentoDice = path("M-6-4L4-6L6 4L-4 6Z");
const chickenShred = path("M-13-2Q-3-7 13-5L11 3Q-2 1-12 5Z") + open("M-6 0L6-1");
const sauce = path("M-54-10Q-40-18-27-12T0-12T27-12T54-10V0H-54Z");
// Mixing bowl: the food shows above the rim.
const bowl = (food) => food + path("M-60-16H60C58 12 38 30 18 30H-18C-38 30-58 12-60-16Z") + open("M-53-8H53");
const biscuit = path("M-15 9C-20 1-15-6-10-6C-8-14 3-15 6-10C14-12 19-2 15 9Z") + open("M-6-4q4-3 7-1");
const crouton = path("M-11-5L-3-10L9-8L12 2L5 9L-8 8L-13 2Z") + open("M-4-2h.1M3 2h.1M4-4h.1");
const onPan = (food) => emptySheetPan + food.map(([x, y, f, k]) => at(x, y, f, k)).join("");
const spoon = `<g transform="translate(14 -10) rotate(38)">${path("M-2-24H2V-60H-2Z") + path("M0 0C-10-2-11-23 0-24C11-23 10-2 0 0Z")}</g>`;
const kernel = path("M-4 5Q-7-5 0-6Q7-5 4 5Q0 7-4 5Z");
const baconBit = path("M-8-4Q-3-8 1-4T9-4V4Q4 8 0 4T-8 4Z");
const TOPPINGS = {
  shreds: open("M-40-39l7-4M-20-41l7 4M-3-39l7-4M14-42l7 4M33-39l7-4"),
  "shreds-low": open("M-36-32l7-4M-17-34l7 4M-3-31l7-4M12-35l7 4M29-32l7-4"), // over a flat pan
  "bacon-scallions": [[-26, -43], [8, -45]].map(([x, y]) => at(x, y, baconBit, 0.75)).join("") + [[-41, -39], [-9, -40], [26, -40]].map(([x, y]) => dot(x, y, 4)).join(""),
  rings: [[-36, -40], [-13, -43], [12, -43], [35, -40]].map(([x, y]) => dot(x, y, 4)).join(""),
};
ICONS.filling = at(0, -16, pot([[-30, -20, chickenShred], [-8, -18, pea], [10, -20, chickenShred], [32, -18, pimentoDice], [0, 0, sauce]]), 0.5);
const potatoWhole = path("M-17 6C-19-6-9-12 1-11C11-12 19-5 17 5Q0 12-17 6Z") + open("M-9-1l3 2M2-6l4 1M10 1l2-2");
const bubbles = (list) => list.map(([x, y, r]) => dot(x, y, r)).join("");
// Stand mixer: head and stand behind the bowl.
const mixer = (food) =>
  path("M-6-34V-20H-14V-34Z") + food + path("M-44-6H22C21 10 12 22 2 22H-24C-34 22-43 10-44-6Z") +
  path("M36 22V-28H58V22Z") + path("M-34-50Q-34-60-22-60H42Q60-60 60-44V-28H-22Q-34-28-34-40Z") + path("M-38 22H62Q66 22 66 30H-42Q-42 22-38 22Z");
const cakeStand = path("M-62 16H62Q58 24 48 24H-48Q-58 24-62 16Z") + path("M-9 24H9L16 34H-16Z");
const potatoSlices = [-32, -16, 0, 16, 32].map((x, i) => turned(x, 1, 0, `<ellipse class="v-line" cx="0" cy="0" rx="12" ry="${i % 2 ? 9 : 7}"/>`)).join("");
const kaleBit = ruffle([[-9, 5], [-12, -3], [-6, -10], [2, -11], [10, -7], [11, 2], [6, 7]]) + open("M-5 1L5-5");
const skilletLid = path("M-45 4Q-42-14 0-14Q42-14 45 4Z") + dot(0, -19, 4.5);
const troutFlake = path("M-15 1L-9-8L13-11L16-3L8 5L-10 7Z") + open("M-5-8L0-2L-4 6M5-10L9-4L5 5");
const hash = [[-27, 0, potatoChunk], [28, 0, potatoChunk], [9, 0, potatoChunk], [-39, 1, onionSlice], [40, 1, onionSlice], [-10, -5, troutFlake], [20, -7, troutFlake]];
const inSkillet = (food) => skillet(food.map(([x, y, f]) => at(x, y, f)).join(""));
const dollop = path("M-15 6C-20-2-13-9-7-8C-6-15 3-18 5-12C13-13 19-3 14 6Q0 10-15 6Z") + open("M-6-2q5-4 10-1");
const VESSELS = {
  "skillet-potato-cubes": inSkillet([[-30, 0, potatoChunk], [0, 0, potatoChunk], [30, 0, potatoChunk], [-15, -5, potatoChunk], [15, -5, potatoChunk]]),
  "skillet-potato-onion": inSkillet([[-29, -1, potatoChunk], [-11, -1, onionSlice], [6, -2, potatoChunk], [23, -1, onionSlice], [37, 0, onionSlice]]),
  "skillet-trout-hash": inSkillet(hash),
  "skillet-trout-hash-sauce": inSkillet([...hash, [4, -17, dollop]]),
  "sheet-pan-pastry": emptySheetPan + path("M-40-17H40L48 9H-48Z") + open("M-20-10Q-14-13-8-10M10-2Q17-5 24-2M-28 2Q-22-1-16 2"),
  "sheet-pan-croissant": at(0, 13, puffed(11)) + path("M-51 3Q-54-3-49-6Q-24-3 0-5T49-6Q54-3 51 3Q25 6 0 3T-51 3Z") + at(0, -5, puffed(15)) + open("M-36-12l7-3M-22-19l6 3M-8-11l7-3M6-18l6 3M20-11l7-3M32-17l6 3") + path("M-64 13H64L60 24H-60Z"),
  "board-croissant": at(0, 13, puffed(11)) + path("M-51 3Q-54-3-49-6Q-24-3 0-5T49-6Q54-3 51 3Q25 6 0 3T-51 3Z") + at(0, -5, puffed(15)) + path("M-66 13H66V22H-66Z") + open("M-40-16h.1M-30-19h.1M-20-16h.1M-10-19h.1M0-16h.1M10-18h.1M20-15h.1M30-17h.1M40-15h.1M-35-10h.1M-15-10h.1M5-10h.1M25-10h.1"),
  "bowl-creamed": bowl(path("M-44-14C-40-24-22-28-8-23C6-29 36-26 44-14Z")),
  "bowl-almond-filling": bowl(path("M-52-14C-54-26-38-31-29-26C-24-38-8-39-4-32C4-44 22-39 21-30C34-36 50-28 50-14Z") + open("M-24-21h.1M-8-24h.1M10-26h.1M28-22h.1M0-31h.1")),
  "microwave-bacon": path("M-62-34H62V30H-62Z") + path("M-54-25H32V21H-54Z") + open("M42-20H53M42-10H53M42 0H53") + dot(47.5, 14, 4.5) + at(-11, -12, baconStrip, 0.95) + at(-11, 9, baconStrip, 0.95),
  "skillet-covered": skillet("") + skilletLid,
  "skillet-home-fries": skillet([[-30, 0, onionSlice], [-14, -4, null], [2, 0, onionSlice], [17, -4, null], [31, 0, onionSlice]].map(([x, y, d]) => at(x, y, d ?? `<ellipse class="v-line" cx="0" cy="0" rx="12" ry="8"/>`)).join("")),
  "sheet-pan-broccoli": sheetPan(broccoliFloret + dotted),
  "sheet-pan-broccoli-cheddar": sheetPan(broccoliFloret) + open("M-25-18l6-3M-18-11l6 2M13-19l6 3M20-10l6-2M-45-2l6-3M-38 5l6 2M-7-1l6 2M0 5l6-3M31 0l6-3M38 4l6 2"),
  "bowl-flour": bowl(path("M-46-14Q-18-34 0-34Q18-34 46-14Z") + open("M-14-23h.1M0-27h.1M12-21h.1")),
  "bowl-banana-batter": bowl(path("M-52-14C-50-25-30-28-20-23C-8-31 12-31 20-24C34-29 50-25 52-14Z") + [[-26, -19], [2, -22], [28, -19]].map(([x, y]) => at(x, y, chip, 0.8)).join("")),
  "skillet-potatoes": skillet(potatoSlices),
  "skillet-salmon": skillet(potatoSlices + at(0, 0, path("M-37-1C-34-15-6-20 26-16Q38-14 36-5L34 0Q0 4-37-1Z")) + [-18, 2, 22].map((x) => `<ellipse class="v-line" cx="${x}" cy="-14" rx="9" ry="5"/>` + open(`M${x - 5}-14H${x + 5}`)).join("")),
  "bowl-granola-dry": bowl([[-38, -20, oat], [-19, -25, seed], [0, -22, pecan], [19, -25, oat], [38, -21, seed]].map(([x, y, d], i) => turned(x, y, [0, 20, 70, -10, -30][i], d, 0.85)).join("")),
  "bowl-granola": bowl([[-38, -21, crumb], [-20, -26, oat], [0, -24, crumb], [20, -27, pecan], [38, -21, crumb]].map(([x, y, d], i) => turned(x, y, [0, 15, 0, 60, 0][i], d, 0.95)).join("")),
  "bowl-miso-butter": dressing + spoon,
  "baking-dish-chicken": bakingDish("") + [[-34, -9], [0, -9], [34, -9]].map(([x, y]) => at(x, y, boneless, 0.55)).join("") + path("M-56-10H56L50 22Q49 27 44 27H-44Q-49 27-50 22Z"),
  "baking-dish-grapefruit": at(-34, -11, segment) + at(-11, -14, segment) + at(12, -11, segment) + at(35, -14, segment) + bakingDish(""),
  "platter-chicken-arugula": platter([[-40, -1, leaf, 0.36, -30], [40, 0, leaf, 0.36, 30], [-27, 14, leaf, 0.3, -20], [27, 14, leaf, 0.3, 20]].map(([x, y, d, k, a]) => turned(x, y, a, d, k)).join("") + [-21, -7, 7, 21].map((x) => turned(x, 0, 14, path("M-6-12Q0-16 6-12V11Q0 15-6 11Z"))).join("")),
  "pot-potatoes": pot([[-34, -20, potatoWhole], [0, -22, potatoWhole], [34, -20, potatoWhole]]),
  mixer: at(0, 3, mixer(path("M-40-6Q-32-20-20-15Q-9-23 2-14Q14-16 18-6Z")), 0.9),
  "pot-guinness-butter": pot([[-26, -19, path("M-9-6H9V7H-9Z")], [18, -19, path("M-9-6H9V7H-9Z")]]) + bubbles([[-6, -20, 3], [2, -26, 2.5], [38, -20, 3]]),
  "pot-batter": pot([[0, 0, sauce]]) + `<g transform="translate(22 -14) rotate(24)">${path("M-2-22H2V-52H-2Z")}${path("M0 0C-13-4-9-20 0-22C9-20 13-4 0 0Z")}${open("M0-1V-21")}</g>` + path("M-54-16H54V20Q54 30 44 30H-44Q-54 30-54 20Z"),
  "bowl-frosting": bowl(path("M-52-14C-54-26-38-31-29-26C-24-38-8-39-4-32C4-44 22-39 21-30C34-36 50-28 50-14Z") + open("M-24-20q7-6 14-2M8-24q7-5 14 0")),
  "cake-frosted": cakeStand + path("M-46-18H46V16H-46Z") + path("M-49-14C-54-28-40-31-31-28C-20-34-8-32 0-29C12-34 24-32 31-28C42-31 54-27 49-14C44-8 38-9 34-14C28-8 20-8 15-13C8-7-2-8-7-13C-13-8-22-8-26-13C-32-7-44-7-49-14Z"),
  "sheet-pan-florets-panko": sheetPan(floret) + open("M-50-10l3-2M-30-16l3 1M-2-17l4 1M29-16l3-1M48-10l3 2M-57 10l3 1M-19 6l3-2M19 6l3 2M57 11l3-1M-20 14l3 1M20 14l3-1M-4 -5l3 1"),
  "sheet-pan-florets": sheetPan(floret),
  "sheet-pan-chicken-gnocchi": emptySheetPan + chickenAndGnocchi,
  "bowl-dressing": dressing + dot(-34, -14, 2.5) + dot(-18, -9, 2.5) + dot(38, -13, 2.5) + spoon,
  "sheet-pan-sausages-mushrooms": onPan([[-30, -5, sausage, 0.5], [0, -5, mushroom, 0.3], [30, -5, sausage, 0.5], [-50, 13, mushroom, 0.3], [-28, 13, mushroom, 0.3], [0, 14, sausage, 0.5], [28, 13, mushroom, 0.3], [50, 13, mushroom, 0.3]]),
  "sheet-pan-bread": onPan([[-34, -13, crouton], [0, -14, crouton], [34, -13, crouton], [-48, 7, crouton], [-16, 6, crouton], [16, 7, crouton], [48, 6, crouton]]),
  "sheet-pan-sausage-salad": onPan([[-40, -2, leaf, 0.38], [-20, -12, crouton, 0.7], [0, -5, mushroom, 0.32], [20, -12, crouton, 0.7], [40, -2, leaf, 0.38], [-51, 9, crouton, 0.7], [-20, 15, sausage, 0.5], [20, 15, sausage, 0.5], [51, 9, crouton, 0.7]]),
  "pot-covered": pot([]) + lid,
  "skillet-butter": skillet([[-30, 2, 4], [-17, 0, 6.5], [-3, 2, 5], [11, -1, 7], [26, 2, 5]].map(([x, y, r]) => dot(x, y, r)).join("")),
  "platter-asparagus": platter([[29, -10], [36, -0.5], [31, 9]].map(([x, y]) => at(x, y, spear(64))).join("")),
  "baking-dish-florets": bakingDish(floret),
  "pot-beef": pot([-40, -20, 0, 20, 40].map((x, i) => [x, i % 2 ? -23 : -20, crumb])),
  "pot-beef-vegetables": pot([[-41, -21, carrotChunk], [-20, -21, crumb], [0, -22, onionSlice], [20, -21, crumb], [41, -21, carrotChunk]]),
  "pot-chicken-vegetables": pot([[-20, -22, poachedThigh], [20, -22, poachedThigh], [-42, -21, carrotChunk], [0, -21, celerySlice], [42, -21, onionSlice]]),
  "pot-roux": pot([[0, 0, sauce]]),
  "pot-roux-vegetables": pot([[-38, -20, onionSlice], [-13, -21, carrotChunk], [13, -20, celerySlice], [38, -21, carrotChunk], [0, 0, sauce]]),
  "pot-filling": pot([[-40, -17, pea], [-26, -19, carrotChunk], [-9, -17, pimentoDice], [7, -18, pea], [23, -18, celerySlice], [40, -17, pimentoDice], [0, 0, sauce]]),
  "pot-filling-chicken": pot([[-39, -20, chickenShred], [-19, -18, pea], [0, -21, chickenShred], [19, -18, pimentoDice], [39, -20, chickenShred], [0, 0, sauce]]),
  "bowl-crumbs": bowl([-38, -13, 13, 38].map((x, i) => at(x, i % 3 ? -23 : -18, crumb)).join("")),
  "bowl-dough": bowl(path("M-46-12C-50-27-34-34-24-30C-16-42 4-42 10-34C24-42 40-32 38-25C48-24 50-16 46-12Z") + open("M-26-22q6-5 12-2M4-27q7-4 13 1")),
  "baking-dish-biscuits": bakingDish(at(0, -4, biscuit, 0.9)),
  "pot-kale-onion": pot([[-39, -20, kaleBit], [-19, -20, onionSlice], [0, -21, kaleBit], [19, -20, onionSlice], [39, -20, kaleBit]]),
  "pot-kale-sausage": pot([[-41, -21, crumb], [-21, -20, kaleBit], [0, -22, crumb], [21, -20, kaleBit], [41, -21, crumb]]),
  "pot-sausage-kale-mac": pot([[-41, -20, elbow], [-21, -21, kaleBit], [0, -22, elbow], [21, -21, crumb], [41, -20, elbow], [0, 0, sauce]]),
  "pot-bacon": pot([[-39, -20, baconBit], [-19, -22, baconBit], [1, -20, baconBit], [21, -22, baconBit], [40, -20, baconBit]]),
  "pot-shrimp": pot([-34, 0, 34].map((x) => [x, -8, at(0, 0, shrimp, 0.55)])),
  "pot-chowder-vegetables": pot([[-40, -21, potatoChunk], [-20, -20, kernel], [-3, -21, celerySlice], [15, -20, kernel], [37, -21, potatoChunk]]),
  "pot-chowder": pot([[-38, -20, potatoChunk], [-18, -18, kernel], [0, -19, celerySlice], [18, -18, kernel], [38, -20, potatoChunk], [0, 0, sauce]]),
  "pot-chowder-shrimp": pot([[-36, -7, at(0, 0, shrimp, 0.5)], [-14, -18, kernel], [4, -20, potatoChunk], [22, -18, kernel], [40, -7, at(0, 0, shrimp, 0.5)], [0, 0, sauce]]),
  "pot-stew": pot([[-39, -22, potatoChunk], [-18, -21, crumb], [2, -22, potatoChunk], [22, -22, carrotChunk], [41, -21, crumb]]),
};
const oven = ({ time, temp, note }) =>
  path("M-50-50H50V50H-50Z") + open("M-50-31H50") + dot(-37, -40.5, 3) + dot(37, -40.5, 3) + open("M-14-40.5H14") +
  path("M-38-20H38V38H-38Z") + text(0, 11, time, "v-time") + text(0, 27, "min", "v-unit") + text(0, 76, temp, "v-deg") + [note ?? []].flat().map((line, i) => text(0, 94 + i * 16, line, "v-name")).join("");
const flame = path("M1-12C2-6 9-3 8 3C7 10-7 10-8 3C-8-1-6-3-5-6C-4-3-3-2-1-3C-3-7-1-10 1-12Z", "v-flow");
const stove = ({ time, heat, note }) =>
  [-26, 0, 26].map((x) => at(x, 47, flame)).join("") + (time ? text(0, 80, time, "v-time") : "") + (heat ? text(0, time ? 101 : 80, heat, "v-deg") : "") + (note ? text(0, time ? 119 : 98, note, "v-name") : "");

// ---------- Layout ----------
const MAIN = 286; // the main line: every vessel and oven is centred on it
const ROW = 70; // ingredients stand here
const GATHER = 128; // red line under the ingredients
const PITCH = 78; // between ingredients
const PREP = 15; // everything below moves down this much when there is a prep line
const footRoom = (steps) => (steps.some((s) => s.stove?.note) ? 126 : steps.some((s) => s.oven?.note) ? 118 : steps.some((s) => s.stove?.time && s.stove.heat) ? 108 : 86); // below the main line
const prepRoom = (items) => (items.some((i) => i.prep) ? PREP : 0);

// A row holds up to four pans and ovens, and no more than this many units.
const ROW_STATIONS = 4, ROW_WIDTH = 1260;

const right = (x, y) => flow(`M${x - 17} ${y}H${x + 17}M${x + 9} ${y - 7}L${x + 17} ${y}L${x + 9} ${y + 7}`);
const left = (x, y) => flow(`M${x + 17} ${y}H${x - 17}M${x - 9} ${y - 7}L${x - 17} ${y}L${x - 9} ${y + 7}`);
const pick = (set, name) => {
  if (!set[name]) throw new Error(`unknown drawing "${name}". Have: ${Object.keys(set).join(", ")}`);
  return set[name];
};

const drawItems = (items, x) => items.map(({ icon, qty, name, prep }, i) =>
  at(x(i), ROW, pick(ICONS, icon)) + (qty ? text(x(i), 94, qty, "v-qty") : "") + (name ? text(x(i), 111, name, "v-name") : "") + (prep ? text(x(i), 127, prep, "v-prep") : "")).join("");

// cx: middle of the ingredient row, vx: vessel, ox: oven
function drawStep({ items = [], vessel, size, top, oven: bake, stove: burner }, { cx, vx, ox, pitch = PITCH, main = MAIN, gather = GATHER }) {
  const x = (i) => cx + (i - (items.length - 1) / 2) * pitch;
  let s = drawItems(items, x);
  const end = pitch * 0.36, tip = main - 60;
  if (items.length > 1 || (items.length && vx !== cx)) s += flow(`M${Math.min(x(0) - end, vx)} ${gather}H${x(items.length - 1) + end}`);
  if (items.length) s += flow(`M${vx} ${gather}V${tip}M${vx - 7} ${tip - 8}L${vx} ${tip}L${vx + 7} ${tip - 8}`);
  s += at(vx, main, pick(VESSELS, vessel) + (top ? pick(TOPPINGS, top.drawing ?? "shreds") : ""));
  if (top) {
    s += text(vx + 64, gather + 37, top.qty, "v-qty") + text(vx + 64, gather + 54, top.name, "v-name");
    s += flow(`M${vx + 62} ${gather + 63}Q${vx + 61} ${gather + 82} ${vx + 44} ${gather + 99}M${vx + 45} ${gather + 88}L${vx + 44} ${gather + 99}L${vx + 55} ${gather + 98}`);
  }
  if (size) s += text(vx, main + 76, size, "v-deg");
  if (burner) s += at(vx, main, stove(burner));
  if (bake) s += right((vx + ox) / 2 + 8, main) + at(ox, main, oven(bake));
  return s;
}

const svg = (w, h, alt, body, left = 0) => `<svg viewBox="${left} 0 ${w} ${h}" role="img" aria-label="${esc(alt)}">\n${body}</svg>`;

const half = ({ items = [] }) => Math.max(((items.length - 1) / 2) * PITCH + (items.length > 5 ? 42 : 34), 70);
const altOf = (steps) => steps.map((s) => s.alt).join(" ");
const stations = (s) => (s.oven ? 2 : 1);
const lineStations = (steps) => steps.reduce((n, s) => n + stations(s), 0);
// Between neighbours on the main line.
const gapFor = (steps) => steps.slice(1).reduce((gap, s, i) => Math.max(gap, (half(steps[i]) + half(s) + 24) / stations(steps[i])), steps.some((s) => s.join) ? 235 : 192);
// Three or more steps on one line: ingredients stand closer, and may reach over
// an oven or a join step that has none of its own.
const TIGHT = 72;
const rowHalf = ({ items }) => ((items.length - 1) / 2) * TIGHT + 38;
const isTight = (steps) => steps.filter((s) => !s.join).length > 2;
const tightGap = (steps) => {
  let gap = 235, at = 0, last;
  for (const s of steps) {
    if (s.items) {
      if (last) gap = Math.max(gap, (last.half + rowHalf(s) + 24) / (at - last.at));
      last = { at, half: rowHalf(s) };
    }
    at += stations(s);
  }
  return gap;
};

// iPad and wider: the steps of one row on one continuous line, evenly spaced.
// shared: { start, gap, tight } when there are several lines, so they line up.
function drawWide(steps, shared) {
  const tight = shared?.tight ?? isTight(steps);
  let gap = shared?.gap ?? (tight ? tightGap(steps) : gapFor(steps));
  const drop = prepRoom(steps.flatMap((s) => s.items ?? []));
  const main = (steps.some((s) => s.top) ? MAIN : MAIN - 30) + drop;
  let cx = shared?.start ?? half(steps[0]) + 8, vx = cx, width = 0, body = "";
  // A long first row would leave a hole under its left end: start the main
  // line near the left edge instead and stretch it to the same right end.
  if (!shared && cx > 200) {
    const n = steps.slice(0, -1).reduce((sum, s) => sum + stations(s), 0) || 1, last = cx + gap * n;
    vx = 120;
    gap = (last - vx) / n;
  }
  steps.forEach((s, i) => {
    const ox = vx + gap;
    if (i) {
      if (steps[i - 1].join) body += left(vx - gap / 2 + 8, main);
      else if (!s.separate) body += right(vx - gap / 2 - 8, main);
      cx = vx;
    }
    body += drawStep(s, { cx, vx, ox, main, gather: GATHER + drop, pitch: tight ? TIGHT : PITCH });
    width = Math.max(width, vx + (tight && s.items ? Math.max(rowHalf(s), 70) : half(s)) + 8, s.oven ? ox + (s.oven.note ? 76 : 64) : 0);
    vx += gap * stations(s);
  });
  return { w: width, h: main + footRoom(steps), main, body };
}

// Several lines share one drawing. They start at the left, except the
// last, which ends under the right end of the others. The spacing is the same
// unless that makes one too wide. A light red arrow
// always carries the main line from the end of one line to the start of the next.
function drawLines(lines) {
  if (lines.length < 2) return lines.map((line) => { const { w, h, body } = drawWide(line), width = Math.max(w, 700); return svg(width, h, altOf(line), body, (w - width) / 2); }).join("");
  const room = lines.map(([s]) => half(s) + 8), tight = lines.some(isTight);
  const gaps = lines.map(tight ? tightGap : gapFor), widest = Math.max(...gaps);
  const even = lines.every((line, i) => drawWide(line, { start: room[i], gap: widest, tight }).w <= ROW_WIDTH);
  const spacing = gaps.map((gap) => (even ? widest : gap)), reach = lines.map((line, i) => spacing[i] * (lineStations(line) - 1));
  const last = lines.length - 1, first = Math.max(...room.slice(0, last));
  const end = Math.max(...reach.map((n, i) => n + (i < last ? first : room[i])));
  const starts = lines.map((_, i) => (i < last ? first : end - reach[i]));
  const bends = starts.map((start, i) => start - room[i] - 26); // where the arrow from the row above comes down
  const r = 12;
  let y = 0, body = "", edge = 0, from;
  for (const [i, line] of lines.entries()) {
    const gap = spacing[i], start = starts[i];
    const { w, h, main, body: drawn } = drawWide(line, { start, gap, tight });
    if (from && !line[0].separate) {
      const tip = start - 78;
      body += turn(`M${from.x} ${from.y}H${from.turn - r}q${r} 0 ${r} ${r}V${from.mid - r}q0 ${r} ${-r} ${r}H${bends[i] + r}q${-r} 0 ${-r} ${r}V${y + main - r}q0 ${r} ${r} ${r}H${tip}M${tip - 8} ${y + main - 7}L${tip} ${y + main}L${tip - 8} ${y + main + 7}`);
    }
    body += at(0, y, drawn);
    const x = start + gap * (lineStations(line) - 1) + (line.at(-1).oven ? 62 : 79);
    from = { x, y: y + main, turn: x + 34, mid: y + h + 14 };
    edge = Math.max(edge, w, line === lines.at(-1) ? 0 : from.turn + 4);
    y += h + 26;
  }
  const left = Math.min(0, ...bends.filter((_, i) => i && !lines[i][0].separate).map((x) => x - 4)), width = Math.max(edge - left, 700);
  return svg(width, y - 26, altOf(lines.flat()), body, (left + edge - width) / 2);
}

// Phones: one row per step. Six ingredients stand in two rows of three.
function drawNarrow(s) {
  if (!s.items) return svg(360, 60 + footRoom([s]), s.alt, drawStep(s, { vx: 180, main: 60 }));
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
  return { h: main + footRoom([s]), body: drawStep(s, spot) };
}

// ---------- Run ----------
const slug = process.argv[2];
if (!slug) { console.error("usage: node scripts/visual-recipe.mjs <slug>"); process.exit(1); }
const dir = fileURLToPath(new URL(`../recipes/${slug}/`, import.meta.url));
const steps = JSON.parse(readFileSync(dir + "visual.json", "utf8"));
steps.forEach((s, i) => {
  if (s.join && !s.items) return;
  if (!s.items?.length || s.items.length > 6) throw new Error(`step ${i + 1}: needs 1 to 6 items, has ${s.items?.length ?? 0}`);
});
const lines = [];
if (steps.some((s) => s.row)) {
  for (const s of steps) s.row || !lines.length ? lines.push([s]) : lines.at(-1).push(s);
} else {
  // Fill each row before starting the next, so the last one is the short one.
  // A join step stands before the pan on its right, and the two stay together.
  for (let i = 0; i < steps.length; i++) {
    const unit = steps[i + 1]?.join ? [steps[i + 1], steps[i++]] : [steps[i]];
    const longer = [...(lines.at(-1) ?? []), ...unit];
    if (lines.length && lineStations(longer) <= ROW_STATIONS && drawWide(longer).w <= ROW_WIDTH) lines[lines.length - 1] = longer;
    else lines.push(unit);
  }
}
writeFileSync(dir + "visual.html", `<!-- Generated from visual.json by scripts/visual-recipe.mjs. Edit those, not this file. -->
<div class="rb-vis-wide">
${drawLines(lines)}
</div>
<ol class="rb-vis-narrow">
${steps.map((s) => `<li${s.separate ? ' class="v-separate"' : ""}>${drawNarrow(s)}</li>`).join("\n")}
</ol>
`);
console.log(`wrote recipes/${slug}/visual.html`);
