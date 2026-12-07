// Small flat illustrations: one per subject for courses, and a desk scene for the home screen.
// Pure decoration (aria-hidden), drawn in the course's colour where it makes sense.

const svg = (body, box = '0 0 120 120') => `<svg class="art" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;

const ART = {
  bio: () => svg(`
    <path d="M30 100 C20 60 50 25 98 18 C95 62 70 96 30 100Z" fill="#4ade80"/><path d="M30 100 C48 75 66 52 92 24" stroke="#15803d" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M46 78 l14 2 M56 64 l14 1 M66 50 l12 0" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
    <g transform="translate(14 14)"><path d="M0 0 C14 12 14 24 0 36 M14 0 C0 12 0 24 14 36" stroke="#a855f7" stroke-width="3.5" fill="none"/><path d="M3 9 h8 M3 27 h8 M5 18 h4" stroke="#f472b6" stroke-width="3"/></g>`),
  chem: () => svg(`
    <path d="M48 14 h24 M52 14 v30 L26 96 a8 8 0 0 0 7 12 h54 a8 8 0 0 0 7 -12 L68 44 V14" fill="#e0f2fe" stroke="#0f172a" stroke-width="4" stroke-linejoin="round"/>
    <path d="M36 76 h48 l12 22 a5 5 0 0 1 -5 7 H29 a5 5 0 0 1 -5 -7Z" fill="#22d3ee"/>
    <circle cx="50" cy="90" r="5" fill="#fff" opacity="0.8"/><circle cx="66" cy="84" r="3.5" fill="#fff" opacity="0.8"/><circle cx="58" cy="60" r="4" fill="#22d3ee"/><circle cx="64" cy="48" r="3" fill="#22d3ee"/>
    <circle cx="94" cy="30" r="7" fill="#f472b6"/><circle cx="104" cy="44" r="4" fill="#facc15"/>`),
  phys: () => svg(`
    <ellipse cx="60" cy="60" rx="46" ry="17" fill="none" stroke="#6366f1" stroke-width="4"/>
    <ellipse cx="60" cy="60" rx="46" ry="17" fill="none" stroke="#06b6d4" stroke-width="4" transform="rotate(60 60 60)"/>
    <ellipse cx="60" cy="60" rx="46" ry="17" fill="none" stroke="#a855f7" stroke-width="4" transform="rotate(-60 60 60)"/>
    <circle cx="60" cy="60" r="10" fill="#f43f5e"/><circle cx="106" cy="60" r="5" fill="#6366f1"/><circle cx="37" cy="20" r="5" fill="#06b6d4"/><circle cx="37" cy="100" r="5" fill="#a855f7"/>`),
  math: () => svg(`
    <path d="M16 100 L16 24 L92 100Z" fill="#fde68a" stroke="#b45309" stroke-width="4" stroke-linejoin="round"/><path d="M30 86 L30 58 L58 86Z" fill="#fff7ed"/>
    <path d="M16 40 h8 M16 56 h8 M16 72 h8 M40 100 v-8 M56 100 v-8 M72 100 v-8" stroke="#b45309" stroke-width="3"/>
    <text x="92" y="48" font-size="34" font-weight="900" fill="#6366f1" text-anchor="middle">π</text>`),
  hist: () => svg(`
    <path d="M18 34 L60 12 L102 34Z" fill="#fcd34d" stroke="#92400e" stroke-width="4" stroke-linejoin="round"/><rect x="18" y="34" width="84" height="8" fill="#fbbf24"/>
    ${[28, 50, 70, 92].map((x) => `<rect x="${x - 5}" y="44" width="10" height="50" rx="2" fill="#fef3c7" stroke="#92400e" stroke-width="3"/>`).join('')}
    <rect x="12" y="94" width="96" height="10" rx="3" fill="#fbbf24" stroke="#92400e" stroke-width="3"/>`),
  geo: () => svg(`
    <circle cx="60" cy="58" r="42" fill="#38bdf8"/>
    <path d="M36 32 c10 4 14 14 6 20 c-8 6 -2 16 8 18 c6 2 4 12 -2 16 M74 22 c-4 10 6 14 14 12 c8 -2 12 8 6 16 M72 70 c6 -6 16 -2 18 6" fill="none" stroke="#22c55e" stroke-width="9" stroke-linecap="round"/>
    <path d="M60 100 v10 M42 112 h36" stroke="#64748b" stroke-width="5" stroke-linecap="round"/>`),
  lang: () => svg(`
    <path d="M60 30 C44 20 26 20 12 26 V96 C26 90 44 90 60 100 C76 90 94 90 108 96 V26 C94 20 76 20 60 30Z" fill="#fff" stroke="#0f172a" stroke-width="4" stroke-linejoin="round"/>
    <path d="M60 30 V100" stroke="#0f172a" stroke-width="3"/><path d="M22 42 h28 M22 54 h28 M22 66 h22 M70 42 h28 M70 54 h28 M70 66 h20" stroke="#94a3b8" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M86 8 l6 12 13 2 -10 9 3 13 -12 -7 -12 7 3 -13 -10 -9 13 -2Z" fill="#facc15"/>`),
  book: () => svg(`
    <rect x="20" y="78" width="80" height="18" rx="4" fill="#f87171"/><rect x="26" y="60" width="74" height="18" rx="4" fill="#60a5fa"/><rect x="16" y="42" width="78" height="18" rx="4" fill="#4ade80"/>
    <path d="M24 84 h60 M32 66 h56 M22 48 h60" stroke="#fff" stroke-width="3" opacity="0.6"/>
    <path d="M70 14 l26 26 -8 8 -26 -26Z" fill="#facc15" stroke="#92400e" stroke-width="3"/><path d="M62 22 l-4 12 12 -4" fill="#fde68a" stroke="#92400e" stroke-width="3"/>`),
};

const KIND = [[/bio|przyr/i, 'bio'], [/chem/i, 'chem'], [/fiz/i, 'phys'], [/mat/i, 'math'], [/hist|wos|społ/i, 'hist'], [/geo/i, 'geo'],
  [/pol|ang|engl|niem|germ|hiszp|fran|ros|łac|lac/i, 'lang']];

/** The illustration for a subject. */
export const subjectArt = (subject) => ART[KIND.find(([re]) => re.test(subject ?? ''))?.[1] ?? 'book']();

/** Home: a desk with books, a lamp and a plant. */
export const deskArt = () => svg(`
  <rect x="8" y="120" width="184" height="8" rx="4" fill="rgb(255 255 255 / 0.35)"/>
  <rect x="22" y="96" width="62" height="12" rx="3" fill="#fde68a"/><rect x="28" y="84" width="56" height="12" rx="3" fill="#fca5a5"/><rect x="20" y="108" width="70" height="12" rx="3" fill="#93c5fd"/>
  <path d="M120 120 v-40 l22 -28" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M132 40 l28 6 -12 24Z" fill="#facc15"/><path d="M148 66 l18 26" stroke="#fde68a" stroke-width="10" opacity="0.35" stroke-linecap="round"/>
  <rect x="160" y="100" width="22" height="20" rx="4" fill="#fb923c"/><path d="M171 100 c-8 -14 -2 -24 0 -30 c2 6 8 16 0 30 M171 98 c-12 -6 -16 -12 -16 -18 M171 98 c12 -6 16 -12 16 -18" stroke="#4ade80" stroke-width="5" fill="none" stroke-linecap="round"/>
  <circle cx="60" cy="40" r="4" fill="#fff"/><circle cx="96" cy="22" r="3" fill="#fff" opacity="0.7"/><circle cx="30" cy="58" r="2.5" fill="#fff" opacity="0.7"/>`, '0 0 200 130');

/** Nobody here yet: two waving figures. */
export const friendsArt = () => svg(`
  <circle cx="40" cy="40" r="16" fill="#fcd34d"/><path d="M18 100 c0 -26 44 -26 44 0Z" fill="#60a5fa"/><path d="M58 62 l14 -16" stroke="#fcd34d" stroke-width="7" stroke-linecap="round"/>
  <circle cx="84" cy="44" r="14" fill="#fca5a5"/><path d="M64 100 c0 -22 40 -22 40 0Z" fill="#a78bfa"/>
  <path d="M74 14 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1Z" fill="#facc15"/>`);
