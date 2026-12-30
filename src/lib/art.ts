/** Hand-made SVG artwork as strings, shared by pages, map pins and the demo photos. Nothing here takes user input. */
const SKIN = { a: "#a9683f", b: "#c68850", c: "#8a5230", d: "#dba577" };
const HAIR = {
  long: ["M10 40C7 8 18 4 24 4s17 4 14 36z", "M13 20C15 12 21 13 25 11c4 3 9 3 10 9-1-10-6-13-11-13S13 10 13 20z"],
  short: ["M10 24C7 8 18 4 24 4s17 4 14 20z", "M13 20C15 12 21 13 25 11c4 3 9 3 10 9-1-10-6-13-11-13S13 10 13 20z"],
  bun: ["M19 7a6 6 0 1 1 10 0zM11 24C8 9 18 5 24 5s16 4 13 19z", "M13 19c2-8 8-9 11-9s9 1 11 9c-1-9-6-12-11-12S14 10 13 19z"],
  curly: ["M10 26a6 6 0 0 1 0-10 7 7 0 0 1 7-9 9 9 0 0 1 14 0 7 7 0 0 1 7 9 6 6 0 0 1 0 10z", "M13 20q1-7 5-7 2-3 6-2 4-2 6 2 4 0 5 7-1-12-11-13-10 1-11 13z"],
  scarf: ["M9 42C6 8 17 3 24 3s18 5 15 39z", "M13 24C12 12 19 10 24 10s12 2 11 14C36 9 30 7 24 7S12 9 13 24z"],
  cap: ["M11 24C9 9 18 5 24 5s15 4 13 19z", "M12 17C12 8 18 5 24 5s12 3 12 12h6q1 3-3 3-14-3-27-3z"],
} as const;
type Look = { skin: keyof typeof SKIN; hair: keyof typeof HAIR; colour: string; top: string; bg: string; glasses?: boolean; beard?: boolean };
export const FACES: Record<string, Look & { label: string }> = {
  f1: { label: "Long hair", skin: "b", hair: "long", colour: "#1c1210", top: "#e23d1f", bg: "#ffe0d6" },
  f2: { label: "Short hair", skin: "a", hair: "short", colour: "#17110f", top: "#1f5eff", bg: "#d5e4ff" },
  f3: { label: "Hair in a bun", skin: "c", hair: "bun", colour: "#120d0c", top: "#0a8f6a", bg: "#cdeedd" },
  f4: { label: "Short hair and beard", skin: "b", hair: "short", colour: "#120d0c", top: "#f5b301", bg: "#ffeab0", beard: true },
  f5: { label: "Headscarf", skin: "d", hair: "scarf", colour: "#7a3fb0", top: "#7a3fb0", bg: "#eadcf7" },
  f6: { label: "Curly hair and glasses", skin: "a", hair: "curly", colour: "#22130f", top: "#d6336c", bg: "#ffd9e6", glasses: true },
  f7: { label: "Cap", skin: "c", hair: "cap", colour: "#d92d20", top: "#0a2a5e", bg: "#dfe7f5" },
  f8: { label: "Grey hair and glasses", skin: "d", hair: "short", colour: "#9aa3ad", top: "#0b4aa8", bg: "#e4ecf4", glasses: true },
};
/** A stored picture can also be a link from a sign-in provider, which we never show. */
export const faceOf = (image: string | null | undefined) => image && Object.hasOwn(FACES, image) ? image : null;

export function faceSvg(key: string, size: number) {
  const f = FACES[key], skin = SKIN[f.skin], [back, fringe] = HAIR[f.hair];
  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true" style="border-radius:50%;background:${f.bg};display:block;flex:none"><path d="${back}" fill="${f.colour}"/><path d="M5 50c1-11 9-15 19-15s18 4 19 15z" fill="${f.top}"/><path d="M19 29h10v7q-5 5-10 0z" fill="${skin}"/><ellipse cx="24" cy="22" rx="10.5" ry="12" fill="${skin}"/>${f.beard ? `<path d="M14 23q1 12 10 12t10-12q-2 5-5 4-5-2-10 0-3 1-5-4z" fill="${f.colour}"/>` : ""}<path d="${fringe}" fill="${f.colour}"/><circle cx="20" cy="22" r="1.3" fill="#2a1a14"/><circle cx="28" cy="22" r="1.3" fill="#2a1a14"/>${f.glasses ? `<path d="M16 22a4 4 0 1 0 8 0 4 4 0 1 0-8 0zM24 22a4 4 0 1 0 8 0 4 4 0 1 0-8 0z" fill="none" stroke="#2a1a14" stroke-width="1.2"/>` : ""}<path d="M20 28q4 3.500 8 0" fill="none" stroke="${f.beard ? "#fff" : "#2a1a14"}" stroke-width="1.500" stroke-linecap="round"/></svg>`;
}

/* ---------- the street ---------- */

const arch = (x: number, y: number, c: string) => `<path d="M${x} ${y + 34}V${y + 10}q0-10 11-10t11 10v24z" fill="${c}"/><path d="M${x - 3} ${y + 34}h28v5h-28z" fill="#e4edfb"/>`;
const house = (x: number, w: number, h: number, wall: string, roof: string, win: string, rows = 1) => {
  const top = 270 - h, n = Math.max(1, Math.floor((w - 16) / 36)), gap = (w - n * 22) / (n + 1);
  const row = (y: number) => Array.from({ length: n }, (_, i) => arch(x + gap + i * (22 + gap), y, win)).join("");
  return `<path d="M${x} ${top}h${w}v${h}h-${w}z" fill="${wall}"/><path d="M${x - 6} ${top - 10}h${w + 12}v13h-${w + 12}z" fill="${roof}"/>${row(top + 20)}${rows > 1 ? row(top + 74) : ""}`;
};
const shop = (x: number, w: number, stripe: string, dark: string) => {
  const n = Math.round(w / 16);
  return `<path d="M${x} 186h${w}v24h-${w}z" fill="#fff"/>${Array.from({ length: Math.ceil(n / 2) }, (_, i) => `<path d="M${x + i * 32} 186h16v24h-16z" fill="${stripe}"/>`).join("")}<path d="M${x + 8} 210h${w - 16}v60h-${w - 16}z" fill="${dark}"/><path d="M${x + 8} 244h${w - 16}v26h-${w - 16}z" fill="#ffd45c"/>`;
};
const tree = (x: number, s = 1) => `<g transform="translate(${x} ${270 - 270 * s}) scale(${s})"><path d="M36 270q8-60 0-110h14q-4 56 8 110z" fill="#7a4218"/><path d="M-6 146q-14-36 18-44 8-36 42-24 34-12 44 24 24 34-4 68-20 18-40 6-24 14-40-4-20 0-20-26z" fill="#0c7a4b"/><path d="M12 102q8-36 42-24 14-4 24 0-34 8-34 36-26-2-30 32H-6q-14-36 18-44z" fill="#22a266"/></g>`;

function person(x: number, y: number, o: { shirt: string; legs: string; skin: string; hair: string; tool: "broom" | "sack"; flip?: boolean }) {
  const s = 1.12, broom = o.tool === "broom";
  const tool = broom
    ? `<path d="M44 58 86 128" stroke="#7a4a1e" stroke-width="5" stroke-linecap="round"/><path d="M80 118l18 6 10 26q-20 4-32-10z" fill="#e0a83a"/><path d="M84 140l4-12M94 146l-2-16M102 146l-6-16" stroke="#a87418" stroke-width="2"/>`
    : `<path d="M60 92q22-8 36 2 12 34 2 58-24 8-42 0-8-32 4-60z" fill="#fff"/><path d="M82 90q10 2 14 4 12 34 2 58-8 3-16 3 10-30 0-65z" fill="#cfe0f5"/><path d="M60 92q18 8 36 2" stroke="#0b4aa8" stroke-width="4" fill="none"/>`;
  return `<g transform="translate(${x} ${y}) scale(${o.flip ? -s : s} ${s})"><ellipse cx="24" cy="154" rx="46" ry="7" fill="#083a86" opacity=".35"/><path d="M8 92 2 150h16l8-42 8 42h16L42 92z" fill="${o.legs}"/><path d="M0 146h20v8H-4q0-7 4-8zM33 146h20q4 1 6 8H33z" fill="#1b1b1b"/><path d="M6 40q18-10 36 0 8 28 2 56H4q-6-30 2-56z" fill="${o.shirt}"/><path d="M6 40q6-4 12-5v61H4q-6-30 2-56z" opacity=".14"/><path d="M4 62h41v9H3z" fill="#fff" opacity=".9"/>${tool}<path d="M38 46q14 10 14 30" stroke="${o.skin}" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M12 48q10 24 ${broom ? "40 30" : "50 44"}" stroke="${o.skin}" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M12 47q2 8 7 15" stroke="${o.shirt}" stroke-width="15" fill="none" stroke-linecap="round"/><path d="M18 26h14v14q-7 5-14 0z" fill="${o.skin}"/><ellipse cx="26" cy="16" rx="14" ry="16" fill="${o.skin}"/><path d="${o.hair}" fill="#1d120f"/><circle cx="31" cy="17" r="1.700" fill="#1b1b1b"/><path d="M28 24q4 2 7-1" stroke="#1b1b1b" stroke-width="1.800" fill="none" stroke-linecap="round"/></g>`;
}
const LONG = "M38 8Q32-6 18-2 6 2 10 22q-2 14-8 20 14 2 16-14 0-14 4-20 8 4 16 0z", SHORT = "M40 10Q36-5 22-3 8 0 12 20l5-2q0-8 6-11 9 4 17 3z";

const kerb = Array.from({ length: 24 }, (_, i) => `<path d="M${-525 + i * 60} 268h30v12h-30z" fill="#d92d20"/>`).join("");
const backdrop = `<circle cx="318" cy="86" r="44" fill="#fff" opacity=".55"/>
<path d="M-525 190q90-70 190-20 90-70 180-10 80-40 155 10 60-54 120-22 60-60 140-10 70-30 130 14 90-60 190-6 80-50 160 0 100-40 175 24v100H-525z" fill="#f7a400"/>
${house(-510, 130, 130, "#1aa38c", "#0c6f5e", "#0c4d42")}${shop(-510, 128, "#d92d20", "#0c4d42")}${tree(-370, 0.8)}
${house(-268, 112, 190, "#fff", "#c9d8ee", "#0b4aa8", 2)}${house(-150, 142, 140, "#ff9b7d", "#c94a2c", "#7a2412")}${shop(-144, 128, "#0c7a4b", "#5c1608")}
${house(0, 112, 176, "#ef5a3c", "#b93218", "#0b4aa8")}${shop(0, 112, "#0b4aa8", "#5c1608")}
${house(112, 92, 142, "#1aa38c", "#0c6f5e", "#0c4d42")}<path d="M138 206h40v64h-40z" fill="#0c4d42"/><path d="M120 190h78v7h-78z" fill="#fff"/>
${house(204, 96, 118, "#fff", "#c9d8ee", "#0b4aa8")}<path d="M230 222h42v48h-42z" fill="#d92d20"/>
${house(420, 120, 160, "#5b8def", "#2f5fc4", "#0a2a5e")}${shop(420, 112, "#d92d20", "#0a2a5e")}${house(546, 104, 120, "#ffd9a0", "#e58a1f", "#7a4218")}${tree(660, 0.86)}
${house(766, 140, 184, "#ef5a3c", "#b93218", "#7a1c0c")}${shop(766, 128, "#0b4aa8", "#5c1608")}${tree(304)}
<path d="M-525 268H915v82H-525z" fill="#0b4aa8"/><path d="M-525 268H915v12H-525z" fill="#fff"/>${kerb}`;

/** Slices to the middle on phones and widens into more street on big screens. */
export const POSTER = `<svg viewBox="-525 0 1440 350" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Two people sweeping and bagging litter on a Pune street" style="display:block;width:100%;height:100%">${backdrop}
${person(98, 152, { shirt: "#ffd23f", legs: "#20304f", skin: SKIN.b, hair: LONG, tool: "broom" })}${person(304, 152, { shirt: "#ff5a3c", legs: "#3b2a56", skin: SKIN.a, hair: SHORT, tool: "sack", flip: true })}
<path d="M196 326l12-8 10 6-6 10h-14zM222 334l14-4 4 8h-16z" fill="#fff"/><path d="M178 336h14v-7h-14z" fill="#ffc21a"/></svg>`;

const RUBBISH = ["#fff", "#ff8a6b", "#ffd23f", "#9fd0ff", "#c9f0a8"];
/** Stand-in photos for demo cleanups: the same street, with or without litter. `seed` shifts the view so no two match. */
export function streetPhoto(seed: number, littered: boolean) {
  const x = -480 + ((seed * 173) % 900);
  const bits = littered ? Array.from({ length: 34 }, (_, i) => { const r = (n: number) => ((i + 1) * n * (seed + 3)) % 997 / 997; return `<path transform="translate(${x + r(71) * 440} ${262 + r(131) * 80}) rotate(${r(37) * 360})" d="M-7-5l10-3 6 8-8 6-9-3z" fill="${RUBBISH[i % 5]}"/>`; }).join("") : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="780" viewBox="${x} 25 433 325"><path d="M-525 0H915v300H-525z" fill="${["#ffc21a", "#bfe3ff", "#ffd9a0"][seed % 3]}"/>${backdrop}${bits}</svg>`;
}

export const DEMO_FACES: Record<string, string> = { asha: "f3", rohan: "f2", mod: "f8", meera: "f5", kabir: "f4", isha: "f6", dev: "f7", tara: "f1" };

/** The two people and a slice of street, for share pictures. */
export const SHARE_ART = POSTER.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="590" ').replace(/viewBox="[^"]*"/, 'viewBox="82 66 241 284"');
