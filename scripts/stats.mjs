// Builds assets/stats.svg: profile views and contribution streak, drawn in the
// same style as the other profile cards. Run by .github/workflows/stats.yml.
// Needs GITHUB_TOKEN (any token that can read public contribution data).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const USER = "AntoJebi7";
const VIEWS_USER = "antodev";
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!TOKEN) throw new Error("GITHUB_TOKEN is not set");

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-stats" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

// ---------- contributions ----------
const { user } = await gql(`query($u:String!){user(login:$u){contributionsCollection{contributionYears}}}`, { u: USER });
const days = new Map();
for (const year of user.contributionsCollection.contributionYears) {
  const d = await gql(
    `query($u:String!,$f:DateTime!,$t:DateTime!){user(login:$u){contributionsCollection(from:$f,to:$t){contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`,
    { u: USER, f: `${year}-01-01T00:00:00Z`, t: `${year}-12-31T23:59:59Z` },
  );
  for (const w of d.user.contributionsCollection.contributionCalendar.weeks)
    for (const day of w.contributionDays) days.set(day.date, day.contributionCount);
}
const istToday = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const dates = [...days.keys()].filter((d) => d <= istToday).sort();
const total = dates.reduce((a, d) => a + days.get(d), 0);

let longest = 0, run = 0;
for (const d of dates) { run = days.get(d) > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let current = 0;
{
  let i = dates.length - 1;
  if (i >= 0 && days.get(dates[i]) === 0) i--; // today can still be empty
  while (i >= 0 && days.get(dates[i]) > 0) { current++; i--; }
}

// ---------- profile views (komarev counts every fetch, so ours are subtracted) ----------
const stateFile = path.join(root, "data", "stats-state.json");
const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : { selfHits: 0 };
let views = state.lastViews ?? 0;
try {
  const badge = await (await fetch(`https://komarev.com/ghpvc/?username=${VIEWS_USER}&style=flat-square`)).text();
  const nums = [...badge.matchAll(/<text[^>]*>([\d,]+)<\/text>/g)].map((m) => +m[1].replace(/,/g, ""));
  if (nums.length) {
    state.selfHits += 1;
    views = Math.max(0, nums[nums.length - 1] - state.selfHits);
    state.lastViews = views;
  }
} catch (e) {
  console.warn("views fetch failed, keeping last value", e.message);
}
fs.mkdirSync(path.dirname(stateFile), { recursive: true });
fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n");

// ---------- drawing ----------
const hero = fs.readFileSync(path.join(root, "assets", "hero.svg"), "utf8");
const fonts = hero.match(/@font-face\{[^}]*\}/g).join("");
const fmt = (n) => n.toLocaleString("en-IN");
const W = 1100, H = 480;

function countUp(x, y, value, attrs) {
  const steps = 14, out = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, eased = 1 - Math.pow(1 - t, 3);
    const v = i === steps ? value : Math.round(value * eased);
    const begin = (0.35 + i * 0.07).toFixed(2), end = (0.35 + (i + 1) * 0.07).toFixed(2);
    out.push(`<text x="${x}" y="${y}" ${attrs} opacity="0">${fmt(v)}<set attributeName="opacity" to="1" begin="${begin}s" fill="freeze"/>${i < steps ? `<set attributeName="opacity" to="0" begin="${end}s" fill="freeze"/>` : ""}</text>`);
  }
  return out.join("");
}

const icons = {
  eye: `<g class="blink"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></g>`,
  commit: `<circle cx="12" cy="12" r="3"/><line x1="3" x2="9" y1="12" y2="12"/><line x1="15" x2="21" y1="12" y2="12"/>`,
  flame: `<g class="flick"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></g>`,
  trophy: `<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>`,
};
const tiles = [
  ["eye", "#3b6cf6", views, "Profile views", "all time visits"],
  ["commit", "#15803d", total, "Contributions", "all time on GitHub"],
  ["flame", "#ea580c", current, "Current streak", current === 1 ? "day in a row" : "days in a row"],
  ["trophy", "#7c3aed", longest, "Longest streak", "days, best run"],
];
let tileSvg = "";
tiles.forEach(([ic, color, value, label, sub], i) => {
  const x = 40 + i * 258, y = 104, w = 246, h = 132;
  tileSvg += `<g class="pop" style="animation-delay:${(0.1 + i * 0.12).toFixed(2)}s">
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#ffffff" stroke="#ebe8e4" stroke-width="1.5"/>
<rect x="${x + 20}" y="${y + 20}" width="44" height="44" rx="12" fill="${color}" fill-opacity=".12"/>
<g transform="translate(${x + 30} ${y + 30}) scale(1)" stroke="${color}" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[ic]}</g>
<text x="${x + 78}" y="${y + 40}" class="t" font-size="17" font-weight="600" fill="#1f2430">${label}</text>
${countUp(x + 20, y + 106, value, `class="t" font-size="38" font-weight="700" fill="${color}" letter-spacing="-1"`)}
<text x="${x + 78}" y="${y + 60}" class="t" font-size="16" fill="#1f2430">${sub}</text>
</g>`;
});

// heatmap: last 53 weeks ending this week
const end = new Date(istToday + "T00:00:00Z");
const start = new Date(end); start.setUTCDate(start.getUTCDate() - end.getUTCDay() - 52 * 7);
const levels = ["#efece7", "#c7d6fd", "#8eaafa", "#5b84f7", "#2f5be0"];
const vals = [...days.values()].filter((v) => v > 0).sort((a, b) => a - b);
const q = (p) => vals[Math.floor(p * (vals.length - 1))] || 1;
const cuts = [q(0.25), q(0.5), q(0.75)];
const lvl = (v) => (v === 0 ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : 4);
const cell = 14, gap = 4, gx = (W - 53 * (cell + gap) + gap) / 2, gy = 288;
let heat = "", yearTotal = 0;
for (let wk = 0; wk < 53; wk++) {
  for (let d = 0; d < 7; d++) {
    const dt = new Date(start); dt.setUTCDate(dt.getUTCDate() + wk * 7 + d);
    const key = dt.toISOString().slice(0, 10);
    if (key > istToday) continue;
    const v = days.get(key) ?? 0; yearTotal += v;
    const x = gx + wk * (cell + gap), y = gy + d * (cell + gap);
    const delay = (0.6 + wk * 0.018 + d * 0.01).toFixed(3);
    heat += `<rect class="cell" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${levels[lvl(v)]}" style="animation-delay:${delay}s"/>`;
    if (key === istToday) heat += `<rect x="${x - 2}" y="${y - 2}" width="${cell + 4}" height="${cell + 4}" rx="5" fill="none" stroke="#ea580c" stroke-width="2"><animate attributeName="stroke-opacity" values="1;.2;1" dur="1.6s" repeatCount="indefinite"/></rect>`;
  }
}
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
let monthSvg = "", lastM = -1;
for (let wk = 0; wk < 53; wk++) {
  const dt = new Date(start); dt.setUTCDate(dt.getUTCDate() + wk * 7);
  const m = dt.getUTCMonth();
  if (m !== lastM && wk < 51) { if (lastM !== -1 || dt.getUTCDate() <= 7) monthSvg += `<text x="${gx + wk * (cell + gap)}" y="${gy - 10}" class="t" font-size="16" fill="#1f2430">${months[m]}</text>`; lastM = m; }
}
const legend = levels.map((c, i) => `<rect x="${W - 40 - 5 * 20 + i * 20 - 44}" y="${H - 44}" width="14" height="14" rx="3.5" fill="${c}"/>`).join("");
const updated = new Date(istToday + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>${fonts}
.t{font-family:'InterE',Inter,'Segoe UI',-apple-system,Helvetica,Arial,sans-serif}.m{font-family:'JBME','JetBrains Mono','SF Mono',Consolas,monospace}
.pop{opacity:0;animation:pop .6s cubic-bezier(.2,.9,.25,1.2) forwards;transform-box:fill-box;transform-origin:center}
@keyframes pop{from{opacity:0;transform:translateY(10px) scale(.96)}to{opacity:1;transform:none}}
.cell{opacity:0;animation:cell .5s ease-out forwards}
@keyframes cell{from{opacity:0}to{opacity:1}}
.blink{animation:blink 4.5s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
.flick{animation:flick 1.3s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
@keyframes flick{0%,100%{transform:scale(1) rotate(0)}30%{transform:scale(1.06,.95) rotate(-3deg)}60%{transform:scale(.96,1.05) rotate(2deg)}}
.shine{animation:shine 7s ease-in-out 1.5s infinite}
@keyframes shine{0%,75%{transform:translateX(-200px)}100%{transform:translateX(1300px)}}
.pulse{animation:pulse 1.8s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(1.6)}}
.draw{stroke-dasharray:1100;stroke-dashoffset:1100;animation:draw 1.6s ease-out forwards}
@keyframes draw{to{stroke-dashoffset:0}}
</style>
<defs><clipPath id="card"><rect width="${W}" height="${H}" rx="20"/></clipPath>
<linearGradient id="sh" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<g clip-path="url(#card)"><rect width="${W}" height="${H}" fill="#ffffff"/>
<g class="pop"><rect x="40" y="26" width="44" height="44" rx="12" fill="#ea580c" fill-opacity=".12"/>
<g transform="translate(50 36)" stroke="#ea580c" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/></g>
<text x="104" y="45" class="m" font-size="15" font-weight="600" fill="#c2410c" letter-spacing="2.5">GITHUB PULSE</text>
<text x="104" y="70" class="t" font-size="24" font-weight="600" fill="#1f2430" letter-spacing="-.5">Shipping, one commit at a time</text></g>
<g class="pop" style="animation-delay:.2s"><circle class="pulse" cx="${W - 206}" cy="52" r="5" fill="#15803d"/><text x="${W - 40}" y="58" text-anchor="end" class="t" font-size="16" fill="#1f2430">updated ${updated}</text></g>
<line x1="0" y1="88" x2="${W}" y2="88" stroke="#ebe8e4" stroke-width="2"/><line class="draw" x1="0" y1="88" x2="${W}" y2="88" stroke="#ea580c" stroke-opacity=".5" stroke-width="2"/>
<circle r="4" fill="#ea580c" cy="88"><animate attributeName="cx" values="0;${W}" dur="6s" repeatCount="indefinite"/></circle>
${tileSvg}
<g class="shine"><rect x="0" y="104" width="120" height="132" fill="url(#sh)" transform="skewX(-18)"/></g>
${monthSvg}${heat}
<text x="${gx}" y="${H - 32}" class="t" font-size="16" fill="#1f2430"><tspan font-weight="700">${fmt(yearTotal)}</tspan> contributions in the last 12 months</text>
<text x="${W - 40 - 5 * 20 - 52}" y="${H - 32}" text-anchor="end" class="t" font-size="16" fill="#1f2430">Less</text>${legend}<text x="${W - 40}" y="${H - 32}" text-anchor="end" class="t" font-size="16" fill="#1f2430">More</text>
</g><rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="19.5" fill="none" stroke="#ebe8e4" stroke-width="1.5"/></svg>`;

fs.writeFileSync(path.join(root, "assets", "stats.svg"), svg);
console.log({ views, total, current, longest, yearTotal });
