// Drawn furniture for the pet's rooms: the ornaments from the shop and each room's own fittings.
// Flat shapes with a soft outline, in the same style as the pet; every item sits on its own
// floor line (the bottom of its viewBox), so it can stand on the floor or hang on the wall.

const LINE = 'stroke="#3b2a20" stroke-opacity=".32" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"';
const shadow = (cx, rx, y = 96) => `<ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="3.5" fill="#000" opacity=".13"/>`;
const svg = (body, view = '0 0 100 100', cls = '') => `<svg class="furn ${cls}" viewBox="${view}" aria-hidden="true"><g ${LINE}>${body}</g></svg>`;

const DECOR = {
  plant: () => `${shadow(50, 24)}
    <path d="M50 62C45 44 33 37 18 40c4 14 16 22 32 22z" fill="#3f9c5c"/>
    <path d="M50 62c5-18 18-27 33-24-4 15-16 23-33 24z" fill="#4cb26a"/>
    <path d="M50 62c-8-20-3-38 7-50 9 14 6 33-7 50z" fill="#5fc97d"/>
    <path d="M50 62C40 30 50 22 57 12M50 62C38 52 28 46 18 40M50 62c12-9 22-18 33-24" fill="none" stroke-opacity=".22"/>
    <path d="M31 66h38l-5 28H36z" fill="#d9734a"/>
    <path d="M52 66h17l-5 28H52z" fill="#c4613b" stroke="none"/>
    <rect x="28" y="60" width="44" height="9" rx="3" fill="#ec8a5e"/>`,

  teddy: () => `${shadow(50, 28)}
    <circle cx="32" cy="30" r="9" fill="#b9793f"/><circle cx="68" cy="30" r="9" fill="#b9793f"/>
    <circle cx="32" cy="30" r="4.5" fill="#e8b886" stroke="none"/><circle cx="68" cy="30" r="4.5" fill="#e8b886" stroke="none"/>
    <ellipse cx="50" cy="70" rx="24" ry="22" fill="#c8874a"/>
    <ellipse cx="50" cy="74" rx="13" ry="13" fill="#ebc08f" stroke="none"/>
    <ellipse cx="26" cy="66" rx="8" ry="12" transform="rotate(25 26 66)" fill="#b9793f"/>
    <ellipse cx="74" cy="66" rx="8" ry="12" transform="rotate(-25 74 66)" fill="#b9793f"/>
    <ellipse cx="33" cy="90" rx="11" ry="7" fill="#b9793f"/><ellipse cx="67" cy="90" rx="11" ry="7" fill="#b9793f"/>
    <ellipse cx="33" cy="90" rx="5.5" ry="3.5" fill="#ebc08f" stroke="none"/><ellipse cx="67" cy="90" rx="5.5" ry="3.5" fill="#ebc08f" stroke="none"/>
    <circle cx="50" cy="38" r="20" fill="#c8874a"/>
    <ellipse cx="50" cy="45" rx="9" ry="7" fill="#ebc08f"/>
    <ellipse cx="50" cy="42" rx="3.6" ry="2.6" fill="#3b2a20" stroke="none"/>
    <circle cx="42" cy="35" r="2.4" fill="#3b2a20" stroke="none"/><circle cx="58" cy="35" r="2.4" fill="#3b2a20" stroke="none"/>
    <path d="M38 56l12 5 12-5-3 8-9-3-9 3z" fill="#e85a7a"/>`,

  sofa: () => `${shadow(50, 46)}
    <rect x="12" y="84" width="5" height="10" fill="#7a4a2b"/><rect x="83" y="84" width="5" height="10" fill="#7a4a2b"/>
    <rect x="14" y="34" width="72" height="34" rx="12" fill="#4f8fd6"/>
    <rect x="16" y="62" width="68" height="24" rx="6" fill="#4384cc"/>
    <rect x="20" y="58" width="29" height="14" rx="6" fill="#68a6e8"/><rect x="51" y="58" width="29" height="14" rx="6" fill="#68a6e8"/>
    <rect x="4" y="48" width="16" height="38" rx="8" fill="#5b9be0"/><rect x="80" y="48" width="16" height="38" rx="8" fill="#5b9be0"/>
    <rect x="24" y="40" width="16" height="15" rx="5" transform="rotate(-8 32 47)" fill="#f7c948"/>
    <path d="M30 42l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1z" fill="#fff" stroke="none" opacity=".7" transform="rotate(-8 32 47)"/>`,

  guitar: () => `${shadow(46, 18)}
    <g transform="rotate(-18 50 70)">
      <rect x="46" y="4" width="9" height="12" rx="2" fill="#5a3522"/>
      <circle cx="45" cy="7" r="2" fill="#d9d9d9"/><circle cx="45" cy="13" r="2" fill="#d9d9d9"/><circle cx="56" cy="7" r="2" fill="#d9d9d9"/><circle cx="56" cy="13" r="2" fill="#d9d9d9"/>
      <rect x="47" y="14" width="7" height="44" fill="#7a4a2b"/>
      <path d="M50.5 56c-12 0-16 8-12 15-8 4-9 22 12 22s20-18 12-22c4-7 0-15-12-15z" fill="#e8913a"/>
      <path d="M50.5 60c-8 0-11 6-8 11-6 4-6 18 8 18" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
      <circle cx="50.5" cy="72" r="5.5" fill="#3b2a20"/>
      <rect x="44" y="82" width="13" height="3.5" rx="1" fill="#5a3522"/>
      <path d="M49 16v68M52 16v68" stroke="#f5f5f5" stroke-opacity=".8" stroke-width=".8"/>
    </g>`,

  globe: () => `${shadow(50, 22)}
    <path d="M30 94h40l-6-8H36z" fill="#8a5a36"/>
    <rect x="47" y="70" width="6" height="17" fill="#a8743f"/>
    <path d="M24 46a27 27 0 0 0 45 20" fill="none" stroke="#c9a45c" stroke-opacity="1" stroke-width="4"/>
    <circle cx="50" cy="42" r="24" fill="#5bb8ec"/>
    <path d="M38 24c6 2 9 7 7 12s-9 4-10 10 4 9 2 13c-6-2-12-10-12-17 0-8 6-15 13-18z" fill="#6cc46f"/>
    <path d="M56 30c7-1 13 3 14 9-4 2-8-1-11 3s2 10-3 13c-5-3-6-9-4-14s-4-7 4-11z" fill="#6cc46f"/>
    <path d="M36 28a20 20 0 0 1 12-6" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3"/>`,

  aquarium: () => `${shadow(50, 44)}
    <rect x="10" y="74" width="80" height="20" rx="3" fill="#8a5a36"/>
    <rect x="16" y="80" width="30" height="10" rx="2" fill="#a8743f"/><rect x="54" y="80" width="30" height="10" rx="2" fill="#a8743f"/>
    <rect x="8" y="26" width="84" height="48" rx="5" fill="#bfe9f7"/>
    <rect x="11" y="33" width="78" height="38" rx="2" fill="#62c3e8" stroke="none"/>
    <path d="M11 64c12-4 22 2 34-1s22-4 44 1v7H11z" fill="#f2d49b" stroke="none"/>
    <path d="M22 66c-3-8 3-12 0-20M28 66c3-7-2-11 2-17" fill="none" stroke="#3f9c5c" stroke-opacity="1" stroke-width="3"/>
    <path d="M78 66c2-6-3-10 0-17" fill="none" stroke="#4cb26a" stroke-opacity="1" stroke-width="3"/>
    <path d="M44 46c6-6 14-6 18 0-4 6-12 6-18 0zM62 46l7-5v10z" fill="#ff8a3d"/>
    <circle cx="48" cy="45" r="1.3" fill="#3b2a20" stroke="none"/>
    <path d="M60 58c4-4 9-4 12 0-3 4-8 4-12 0zM72 58l5-3v6z" fill="#ffd23f"/>
    <circle cx="38" cy="40" r="2" fill="#fff" opacity=".8" stroke="none"/><circle cx="35" cy="34" r="1.4" fill="#fff" opacity=".8" stroke="none"/>
    <path d="M14 30h20" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>`,

  console: () => `${shadow(50, 46)}
    <rect x="8" y="72" width="84" height="22" rx="3" fill="#6b7280"/>
    <rect x="14" y="78" width="34" height="11" rx="2" fill="#4b5563"/><rect x="52" y="78" width="34" height="11" rx="2" fill="#4b5563"/>
    <rect x="44" y="64" width="12" height="8" fill="#374151"/>
    <rect x="12" y="16" width="76" height="50" rx="5" fill="#1f2937"/>
    <rect x="17" y="21" width="66" height="40" rx="2" fill="#3b82f6" stroke="none"/>
    <path d="M17 50h20v-6h12v6h14v-10h20v21H17z" fill="#22c55e" stroke="none"/>
    <rect x="40" y="32" width="7" height="8" rx="1" fill="#facc15" stroke="none"/>
    <circle cx="70" cy="30" r="4" fill="#fde68a" stroke="none"/>
    <rect x="20" y="82" width="22" height="9" rx="4.5" fill="#ef4444"/>
    <circle cx="36" cy="86.5" r="1.6" fill="#fff" stroke="none"/><path d="M24 86.5h6M27 84v5" stroke="#fff" stroke-opacity="1" stroke-width="1.4"/>`,

  telescope: () => `${shadow(50, 30)}
    <path d="M50 58L28 94M50 58l22 36M50 58v36" fill="none" stroke="#5a3522" stroke-opacity="1" stroke-width="4"/>
    <circle cx="50" cy="58" r="5" fill="#9ca3af"/>
    <g transform="rotate(-32 50 52)">
      <rect x="20" y="44" width="52" height="16" rx="4" fill="#4f6bd8"/>
      <rect x="70" y="41" width="14" height="22" rx="3" fill="#3f56b5"/>
      <rect x="10" y="47" width="12" height="10" rx="2" fill="#9ca3af"/>
      <rect x="40" y="44" width="5" height="16" fill="#f7c948"/>
      <path d="M24 48h40" stroke="#fff" stroke-opacity=".45" stroke-width="3"/>
    </g>`,

  piano: () => `${shadow(50, 46)}
    <rect x="12" y="84" width="6" height="10" fill="#2b1a12"/><rect x="82" y="84" width="6" height="10" fill="#2b1a12"/>
    <rect x="8" y="18" width="84" height="68" rx="4" fill="#4a2c1d"/>
    <rect x="6" y="14" width="88" height="8" rx="3" fill="#5a3522"/>
    <rect x="16" y="26" width="68" height="20" rx="2" fill="#5f3a26"/>
    <path d="M30 26v20M50 26v20M70 26v20" stroke-opacity=".25"/>
    <rect x="44" y="30" width="12" height="9" rx="1" fill="#f8f4e8"/>
    <rect x="4" y="52" width="92" height="16" rx="2" fill="#f8f4e8"/>
    <path d="M15.5 52v16M27 52v16M38.5 52v16M50 52v16M61.5 52v16M73 52v16M84.5 52v16" stroke-opacity=".3" stroke-width="1"/>
    <g fill="#1f1410" stroke="none"><rect x="12.5" y="52" width="6" height="9"/><rect x="24" y="52" width="6" height="9"/><rect x="47" y="52" width="6" height="9"/><rect x="58.5" y="52" width="6" height="9"/><rect x="70" y="52" width="6" height="9"/></g>
    <rect x="4" y="68" width="92" height="5" fill="#3b2318"/>`,

  trophy: () => `${shadow(50, 24)}
    <rect x="28" y="80" width="44" height="14" rx="2" fill="#7a4a2b"/>
    <rect x="38" y="84" width="24" height="6" rx="1" fill="#e9c46a"/>
    <rect x="36" y="74" width="28" height="7" rx="2" fill="#f2b705"/>
    <path d="M45 60h10l2 14H43z" fill="#f2b705"/>
    <path d="M30 22c-14 0-14 22 4 26M70 22c14 0 14 22-4 26" fill="none" stroke="#e0a400" stroke-opacity="1" stroke-width="5"/>
    <path d="M28 14h44v14c0 18-10 32-22 32S28 46 28 28z" fill="#fcc419"/>
    <path d="M36 18v12c0 10 5 18 10 22" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="4"/>
    <path d="M50 24l3.5 7 7.5 1-5.5 5 1.5 7.5L50 41l-7 3.5 1.5-7.5-5.5-5 7.5-1z" fill="#fff3bf"/>`,

  castle: () => `${shadow(50, 46)}
    <rect x="22" y="40" width="56" height="54" fill="#f4c7d9"/>
    <path d="M22 40v-6h8v6h8v-6h8v6h8v-6h8v6h8v-6h8v6z" fill="#f4c7d9"/>
    <rect x="6" y="30" width="20" height="64" fill="#c7b6f2"/><rect x="74" y="30" width="20" height="64" fill="#c7b6f2"/>
    <path d="M4 32l12-20 12 20z" fill="#7c5cd6"/><path d="M72 32l12-20 12 20z" fill="#7c5cd6"/>
    <rect x="40" y="18" width="20" height="24" fill="#b9e3f7"/>
    <path d="M38 20l12-16 12 16z" fill="#ef6f9b"/>
    <path d="M50 4V-6" stroke-opacity="1" stroke="#5a3522"/><path d="M50 -6l12 4-12 4z" fill="#f7c948"/>
    <path d="M40 94V74a10 10 0 0 1 20 0v20z" fill="#8a5a36"/>
    <circle cx="16" cy="50" r="4" fill="#fff8e1"/><circle cx="84" cy="50" r="4" fill="#fff8e1"/><rect x="46" y="26" width="8" height="10" rx="4" fill="#fff8e1"/>
    <path d="M30 56h6M64 56h6M30 66h6M64 66h6" stroke-opacity=".2"/>`,
};

/** A shop ornament, drawn. */
export const decorSvg = (id) => (DECOR[id] ? svg(DECOR[id](), id === 'castle' ? '0 -8 100 108' : '0 0 100 100', `furn-${id}`) : '');

// ---------------------------------------------------------------------------
// Each room's own fittings: one thing on the left wall, one on the right wall.

const window_ = (night) => `
  <rect x="4" y="4" width="72" height="62" rx="4" fill="#fff"/>
  <rect x="10" y="10" width="60" height="50" fill="${night ? '#1e2357' : '#a5dcf7'}" stroke="none"/>
  ${night
    ? '<circle cx="52" cy="24" r="9" fill="#fde68a" stroke="none"/><circle cx="56" cy="21" r="8" fill="#1e2357" stroke="none"/><circle cx="22" cy="20" r="1.4" fill="#fff" stroke="none"/><circle cx="32" cy="42" r="1" fill="#fff" stroke="none"/><circle cx="60" cy="48" r="1.2" fill="#fff" stroke="none"/>'
    : '<circle cx="54" cy="22" r="7" fill="#ffe066" stroke="none"/><path d="M14 52c6-6 12-6 18 0h-18zM34 46c5-5 12-5 16 0z" fill="#fff" stroke="none"/><path d="M10 60l18-14 14 8 14-10 14 12v4z" fill="#7cc86f" stroke="none"/>'}
  <path d="M40 10v50M10 35h60" stroke="#fff" stroke-opacity="1" stroke-width="4"/>
  <rect x="10" y="10" width="60" height="50" fill="none"/>
  <path d="M0 2h80" stroke="#8a5a36" stroke-opacity="1" stroke-width="4"/>
  <path d="M2 2c10 0 16 4 14 30s-6 34-14 36z" fill="${night ? '#6d5bd0' : '#f78fb3'}"/>
  <path d="M78 2c-10 0-16 4-14 30s6 34 14 36z" fill="${night ? '#6d5bd0' : '#f78fb3'}"/>
  <rect x="0" y="66" width="80" height="6" rx="2" fill="#fff"/>`;

const shelf = (items) => `${items}<rect x="2" y="56" width="76" height="6" rx="2" fill="#a8743f"/>
  <path d="M14 62l6 8M66 62l-6 8" fill="none" stroke="#8a5a36" stroke-opacity="1" stroke-width="3"/>`;

const clock = () => {
  const d = new Date();
  const h = ((d.getHours() % 12) + d.getMinutes() / 60) * 30;
  const m = d.getMinutes() * 6;
  return `<circle cx="40" cy="38" r="28" fill="#f7c948"/><circle cx="40" cy="38" r="22" fill="#fffdf5"/>
    ${[0, 90, 180, 270].map((a) => `<rect x="39" y="18" width="2" height="5" fill="#3b2a20" stroke="none" transform="rotate(${a} 40 38)"/>`).join('')}
    <path d="M40 38V26" stroke="#3b2a20" stroke-opacity="1" stroke-width="3" transform="rotate(${h} 40 38)"/>
    <path d="M40 38V21" stroke="#e85a7a" stroke-opacity="1" stroke-width="2" transform="rotate(${m} 40 38)"/>
    <circle cx="40" cy="38" r="2.5" fill="#3b2a20" stroke="none"/>`;
};

const FIXTURES = {
  kitchen: [
    () => window_(false),
    () => shelf(`<path d="M10 56v-10a10 10 0 0 1 20 0v10z" fill="#7dd3c0"/><path d="M30 46c6 0 7 6 3 8" fill="none" stroke="#7dd3c0" stroke-opacity="1" stroke-width="3"/><path d="M10 48c-5-2-7-6-7-9" fill="none" stroke="#5fb8a5" stroke-opacity="1" stroke-width="3"/><circle cx="20" cy="34" r="3" fill="#5fb8a5"/>
      <rect x="40" y="34" width="14" height="22" rx="3" fill="#fde2e4"/><rect x="40" y="30" width="14" height="6" rx="2" fill="#f78fb3"/><rect x="43" y="42" width="8" height="8" rx="1" fill="#e85a7a" stroke="none" opacity=".7"/>
      <rect x="58" y="40" width="14" height="16" rx="3" fill="#fff1c1"/><rect x="58" y="36" width="14" height="6" rx="2" fill="#f2b705"/>`),
  ],
  bath: [
    () => `<path d="M60 0v20a10 10 0 0 1-10 10H30" fill="none" stroke="#9ca3af" stroke-opacity="1" stroke-width="5"/>
      <path d="M14 30h32l-4 10H18z" fill="#cbd5e1"/>
      ${[20, 26, 32, 38, 44].map((x, i) => `<path d="M${x - 2} ${46 + (i % 2) * 6}l-1 6" stroke="#5bb8ec" stroke-opacity="1" stroke-width="2.5"/>`).join('')}
      <path d="M17 62l-1 6M30 64l-1 6M43 62l-1 6" stroke="#5bb8ec" stroke-opacity=".7" stroke-width="2.5"/>`,
    () => shelf(`<rect x="8" y="30" width="26" height="26" rx="3" fill="#f78fb3"/><path d="M8 38h26M8 44h26" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>
      <rect x="40" y="34" width="12" height="22" rx="4" fill="#7dd3c0"/><rect x="43" y="26" width="6" height="9" fill="#e5e7eb"/>
      <path d="M58 56c0-10 4-14 9-14s9 4 9 14z" fill="#ffd23f"/><circle cx="67" cy="38" r="6" fill="#ffd23f"/><path d="M72 37l5 2-5 2z" fill="#f97316"/><circle cx="69" cy="36" r="1" fill="#3b2a20" stroke="none"/>`),
  ],
  bed: [
    () => `<rect x="4" y="8" width="72" height="54" rx="3" fill="#c9a45c"/><rect x="10" y="14" width="60" height="42" fill="#fde68a"/>
      <circle cx="54" cy="26" r="6" fill="#f97316" stroke="none"/>
      <path d="M10 56l18-22 12 12 10-8 20 18z" fill="#6cc46f" stroke="none"/><path d="M28 34l5 6-5-1-4 3z" fill="#fff" stroke="none"/>
      <path d="M40 8L40 0" stroke="#8a5a36" stroke-opacity="1"/>`,
    clock,
  ],
  play: [
    () => `<path d="M0 6c26 18 54 18 80 0" fill="none" stroke="#8a5a36" stroke-opacity="1" stroke-width="2"/>
      ${[[6, '#ef4444'], [20, '#f7c948'], [34, '#22c55e'], [48, '#3b82f6'], [62, '#a855f7']].map(([x, c], i) => {
        const y = 7 + [3, 9, 11, 9, 3][i];
        return `<path d="M${x} ${y}h12l-6 16z" fill="${c}"/>`;
      }).join('')}`,
    () => shelf(`<rect x="8" y="40" width="16" height="16" rx="2" fill="#ef4444"/><text x="16" y="52" font-size="11" font-weight="900" text-anchor="middle" fill="#fff" stroke="none">A</text>
      <rect x="26" y="40" width="16" height="16" rx="2" fill="#3b82f6"/><text x="34" y="52" font-size="11" font-weight="900" text-anchor="middle" fill="#fff" stroke="none">B</text>
      <rect x="17" y="24" width="16" height="16" rx="2" fill="#22c55e"/><text x="25" y="36" font-size="11" font-weight="900" text-anchor="middle" fill="#fff" stroke="none">C</text>
      <rect x="50" y="26" width="7" height="30" rx="1" fill="#f7c948"/><rect x="57" y="30" width="7" height="26" rx="1" fill="#a855f7"/><rect x="64" y="28" width="7" height="28" rx="1" transform="rotate(10 67 56)" fill="#22c55e"/>`),
  ],
  closet: [
    () => `<ellipse cx="40" cy="38" rx="28" ry="36" fill="#f2b705"/><ellipse cx="40" cy="38" rx="22" ry="30" fill="#dff3fb"/>
      <path d="M28 22c4-6 10-9 16-9M26 32c2-4 4-6 7-8" fill="none" stroke="#fff" stroke-opacity="1" stroke-width="4"/>
      <circle cx="40" cy="3" r="4" fill="#f2b705"/>`,
    () => `<path d="M4 6h72" stroke="#8a5a36" stroke-opacity="1" stroke-width="4"/>
      <path d="M22 6v6l-10 8h20l-10-8" fill="none" stroke="#9ca3af" stroke-opacity="1" stroke-width="2"/>
      <path d="M12 20h20l4 10-6 2v26H14V32l-6-2z" fill="#f78fb3"/><path d="M18 20c2 4 6 4 8 0" fill="none"/>
      <path d="M56 6v6l-10 8h20l-10-8" fill="none" stroke="#9ca3af" stroke-opacity="1" stroke-width="2"/>
      <path d="M46 20h20l2 14-4 0 4 28H44l4-28h-4z" fill="#7dd3c0"/>
      <path d="M50 44h12" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>`,
  ],
};

/** The room's own fittings: a wall piece on the left, one on the right. */
export function fixturesHtml(room, night) {
  const [left, right] = FIXTURES[room] ?? [];
  const l = night ? window_(true) : left?.();
  return `<div class="room-fix" aria-hidden="true">
    ${l ? `<span class="fix fix-l">${svg(l, '0 0 80 74')}</span>` : ''}
    ${right ? `<span class="fix fix-r">${svg(right(), '0 0 80 74')}</span>` : ''}
  </div>`;
}
