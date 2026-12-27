// The drawings: Julio's own set of pieces, and the six regulars.
// Pieces sit in a 60x60 box. "a" is the body, "b" the detail on top of it.
const FOOT = `<path class="a" d="M15 54q-3 0-3-3 0-6 6-6h24q6 0 6 6 0 3-3 3Z"/>`;
export const SHAPES = {
  p: `<path class="a" d="M24 27h12q0 11 7 18H17q7-7 7-18Z"/><circle class="a" cx="30" cy="19" r="9"/>${FOOT}`,
  r: `<path class="a" d="M20 24h20l3 21H17Z"/><path class="a" d="M14 9h8v6h4V9h8v6h4V9h8v12q0 4-4 4H18q-4 0-4-4Z"/><path class="b" d="M20 31h20"/>${FOOT}`,
  n: `<path class="a" d="M17 45q-1-9 7-15l-9 3q-5-1-5-6l12-12 1-9 7 6q17 2 17 21 0 7-3 12Z"/><circle class="d" cx="25" cy="19" r="2.300"/><path class="b" d="M36 18q5 7 3 18"/>${FOOT}`,
  b: `<circle class="a" cx="30" cy="8" r="4"/><path class="a" d="M30 11q13 10 13 20 0 8-6 14H23q-6-6-6-14 0-10 13-20Z"/><path class="b" d="M35 19l-8 11M21 38h18"/>${FOOT}`,
  q: `<path class="a" d="M17 45L9 17l12 9 9-17 9 17 12-9-8 28Z"/><circle class="a" cx="9" cy="15" r="4"/><circle class="a" cx="30" cy="8" r="4"/><circle class="a" cx="51" cy="15" r="4"/><path class="b" d="M18 38h24"/>${FOOT}`,
  k: `<path class="a" d="M27 4h6v5h5v6h-5v6h-6v-6h-5V9h5Z"/><path class="a" d="M17 45q-9-9-6-18 3-7 11-7 5 0 8 4 3-4 8-4 8 0 11 7 3 9-6 18Z"/><path class="b" d="M18 38h24M30 25v8"/>${FOOT}`,
};
export const pieceSvg = (code) => `<svg class="pc ${code[0]}" viewBox="0 0 60 60" aria-hidden="true">${SHAPES[code[1]]}</svg>`;

const I = "#1a2138", st = `stroke="${I}" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"`;
const eyes = (x, y, gap, r = 2.8, c = I) => `<circle cx="${x - gap}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x + gap}" cy="${y}" r="${r}" fill="${c}"/>`;
const FACES = {
  biscuit: ["#f2b46b", `<path d="M17 26L13 7l15 9M47 26l4-19-15 9" fill="#8a4a2b" ${st}/><path d="M32 14q17 0 17 20 0 17-17 21-17-4-17-21 0-20 17-20Z" fill="#b5653a" ${st}/><path d="M32 30q10 4 10 13 0 8-10 12-10-4-10-12 0-9 10-13Z" fill="#f6dcb6"/>${eyes(32, 30, 8)}<path d="M28 39h8l-4 5Z" fill="${I}" ${st}/><path d="M29 48h7v4q0 4-3.500 4T29 52Z" fill="#ef7d86" ${st}/>`],
  snags: ["#8fc9e8", `<path d="M10 62q0-22 22-22t22 22Z" fill="${I}"/><circle cx="32" cy="27" r="16" fill="${I}" ${st}/><path d="M22 15q10-6 20 0-3 8-10 8t-10-8Z" fill="#fdf8ec"/>${eyes(32, 27, 7, 3.400, "#e07a3f")}${eyes(32, 27, 7, 1.500)}<path d="M27 32h10l-5 16Z" fill="#dfe5ea" ${st}/><path d="M36 47l5-3 5 4-3 6h-6Z" fill="#ffd45e" ${st}/>`],
  doris: ["#c7d59a", `<circle cx="16" cy="19" r="6" fill="#7c6353" ${st}/><circle cx="48" cy="19" r="6" fill="#7c6353" ${st}/><path d="M32 13q22 0 22 22 0 20-22 20T10 35q0-22 22-22Z" fill="#9a7d69" ${st}/>${eyes(32, 31, 12)}<path d="M23 38q0-6 9-6t9 6-9 7-9-7Z" fill="#4c3b33" ${st}/><path d="M27 50q5 3 10 0" fill="none" ${st}/><path d="M13 31a7 7 0 0 0 14 0M37 31a7 7 0 0 0 14 0" fill="none" stroke="#fdf8ec" stroke-width="2"/>`],
  kev: ["#e8a88b", `<path d="M9 40q0-22 25-22 22 0 22 14 0 6-8 8-8 14-26 14Q9 54 9 40Z" fill="#5d7350" ${st}/><path d="M14 45q18 6 38-7" fill="none" ${st}/><g fill="#e7d889"><circle cx="17" cy="33" r="2"/><circle cx="24" cy="26" r="2"/><circle cx="25" cy="36" r="2"/><circle cx="43" cy="23" r="1.600"/></g><circle cx="36" cy="27" r="5" fill="#ffd45e" ${st}/><path d="M36 24v6" ${st}/><path d="M52 38l7 5M59 43l3-1M59 43l1 3" fill="none" stroke="#c23b5a" stroke-width="2.500" stroke-linecap="round"/>`],
  quill: ["#c9b6e4", `<path d="M32 4l5 9 9-6 1 11 11-1-4 10 9 5-8 7 5 9-28 6L4 48l5-9-8-7 9-5-4-10 11 1 1-11 9 6Z" fill="#f0d9a0" ${st}/><path d="M32 20q16 0 16 16 0 14-13 16l-3 9-3-9q-13-2-13-16 0-16 16-16Z" fill="#6b4c3f" ${st}/>${eyes(32, 35, 7.500, 2.600, "#fdf8ec")}<g fill="none" stroke="#fdf8ec" stroke-width="2.200"><circle cx="24.500" cy="35" r="5.500"/><circle cx="39.500" cy="35" r="5.500"/><path d="M30 35h4"/></g>`],
  tempest: ["#f0c04c", `<path d="M22 64q0-14 1-28h18q1 14 1 28Z" fill="#2c7fb8" ${st}/><path d="M28 46q-6 8-1 13 5-4 1-13ZM37 46q6 8 1 13-5-4-1-13Z" fill="#d8433b" ${st}/><path d="M22 20Q24 2 38 3q6 6 4 17Z" fill="#a98a63" ${st}/><path d="M32 16q14 0 14 13T32 42 18 29t14-13Z" fill="#3aa0cf" ${st}/><path d="M26 33h12l-6 13Z" fill="#33363f" ${st}/>${eyes(32, 28, 7.500, 3.400, "#ffb52e")}${eyes(32, 28, 7.500, 1.600)}<path d="M19 22l9 3M45 22l-9 3" ${st}/>`],
};
export const botFace = (id) => { const [bg, art] = FACES[id]; return `<svg class="face" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="12" fill="${bg}"/><g>${art}</g></svg>`; };
