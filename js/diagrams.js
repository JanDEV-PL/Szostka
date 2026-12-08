// Drawn diagrams for lessons. A lesson names one with "diagram": "<id>" (ready sets only:
// pictures are part of the app, not of pasted JSON, so nothing pasted can draw on the page).

const T = (x, y, s, { size = 12, w = 700, a = 'middle', c = 'currentColor' } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${w}" text-anchor="${a}" fill="${c}">${s}</text>`;
const atomC = (x, y, s, fill, r = 13, tc = '#fff') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>${T(x, y + 4, s, { size: r > 11 ? 12 : 10, c: tc })}`;
const arrow = (x1, y1, x2, y2, c = 'currentColor') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="2.5" marker-end="url(#dg-arrow)"/>`;
const DEFS = `<defs><marker id="dg-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="currentColor"/></marker></defs>`;
const O = '#ef4444';
const H = '#94a3b8';
const C = '#334155';
const N = '#3b82f6';
const BOND = '#f59e0b';

/** A hexagon ring (a sugar) centred at x, y. */
const ring = (x, y, label, fill) => {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    return `${(x + 30 * Math.cos(a)).toFixed(1)},${(y + 30 * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  return `<polygon points="${pts}" fill="${fill}" stroke="currentColor" stroke-width="2" opacity="0.9"/>${T(x, y + 4, label, { size: 11 })}`;
};

const DIAGRAMS = {
  water: {
    caption: 'Cząsteczka wody jest polarna: tlen ma ładunek cząstkowy ujemny (δ−), wodory dodatni (δ+). Kreski przerywane to wiązania wodorowe między cząsteczkami.',
    svg: () => {
      const mol = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})">
        <line x1="0" y1="0" x2="-22" y2="18" stroke="currentColor" stroke-width="3"/><line x1="0" y1="0" x2="22" y2="18" stroke="currentColor" stroke-width="3"/>
        ${atomC(0, 0, 'O', O, 16)}${atomC(-22, 18, 'H', H, 10)}${atomC(22, 18, 'H', H, 10)}</g>`;
      return `${mol(90, 70, 0)}${mol(230, 60, 150)}${mol(170, 160, -40)}
        <line x1="112" y1="88" x2="214" y2="44" stroke="${N}" stroke-width="2.5" stroke-dasharray="5 5"/>
        <line x1="110" y1="92" x2="156" y2="146" stroke="${N}" stroke-width="2.5" stroke-dasharray="5 5"/>
        ${T(62, 58, 'δ−', { c: O })}${T(56, 104, 'δ+', { c: '#64748b' })}${T(122, 104, 'δ+', { c: '#64748b' })}
        ${T(255, 150, 'wiązanie', { c: N, size: 11 })}${T(255, 164, 'wodorowe', { c: N, size: 11 })}`;
    },
    box: '0 0 320 200',
  },
  glycosidic: {
    caption: 'Dwa cukry proste łączą się wiązaniem glikozydowym (przez atom tlenu). Przy tym odłącza się cząsteczka wody: to reakcja kondensacji.',
    svg: () => `${ring(55, 70, 'glukoza', '#fde68a')}${T(118, 76, '+', { size: 22 })}${ring(180, 70, 'glukoza', '#fde68a')}
      ${arrow(160, 118, 160, 150)}
      ${ring(95, 190, 'glukoza', '#fde68a')}<line x1="125" y1="190" x2="145" y2="190" stroke="${BOND}" stroke-width="4"/>${atomC(158, 190, 'O', O, 12)}
      <line x1="171" y1="190" x2="191" y2="190" stroke="${BOND}" stroke-width="4"/>${ring(221, 190, 'glukoza', '#fde68a')}
      ${T(158, 235, 'wiązanie glikozydowe', { c: BOND })}${T(270, 135, '+ H₂O', { c: N, size: 14 })}${T(160, 255, 'maltoza (dwucukier)', { size: 11, w: 600 })}`,
    box: '0 0 320 265',
  },
  peptide: {
    caption: 'Grupa karboksylowa (–COOH) jednego aminokwasu łączy się z grupą aminową (–NH₂) drugiego. Powstaje wiązanie peptydowe –CO–NH– i woda.',
    svg: () => {
      const aa = (x, y, r) => `<rect x="${x - 50}" y="${y - 22}" width="100" height="44" rx="14" fill="#dbeafe" stroke="currentColor" stroke-width="2"/>
        ${T(x - 30, y + 4, 'H₂N', { size: 11, c: N })}${T(x, y - 6, 'C', { size: 12 })}${T(x, y + 15, r, { size: 10, w: 600 })}${T(x + 30, y + 4, 'COOH', { size: 10, c: O })}`;
      return `${aa(70, 50, 'R₁')}${T(140, 55, '+', { size: 22 })}${aa(210, 50, 'R₂')}${arrow(140, 85, 140, 115)}
        <rect x="20" y="125" width="260" height="48" rx="16" fill="#dbeafe" stroke="currentColor" stroke-width="2"/>
        ${T(48, 153, 'H₂N–C', { size: 12, c: N })}<rect x="98" y="133" width="86" height="32" rx="8" fill="${BOND}" opacity="0.25"/>${T(141, 154, '–CO–NH–', { size: 13, c: '#b45309' })}${T(225, 153, 'C–COOH', { size: 12, c: O })}
        ${T(141, 192, 'wiązanie peptydowe', { c: '#b45309' })}${T(250, 105, '+ H₂O', { c: N, size: 14 })}${T(150, 212, 'dipeptyd', { size: 11, w: 600 })}`;
    },
    box: '0 0 300 220',
  },
  triglyceride: {
    caption: 'Tłuszcz właściwy (triacyloglicerol): glicerol połączony wiązaniami estrowymi z trzema kwasami tłuszczowymi. Wiązanie podwójne robi „zgięcie” w kwasie nienasyconym.',
    svg: () => {
      const chain = (y, bent) => {
        let d = `M95 ${y}`;
        for (let i = 1; i <= 8; i++) d += ` L${95 + i * 22} ${y + (i % 2 ? -8 : 8) + (bent && i > 4 ? (i - 4) * 7 : 0)}`;
        return `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>${bent ? `<path d="M183 ${y + 8 - 3} l22 -14" stroke="currentColor" stroke-width="2" transform="translate(0 6)"/>` : ''}`;
      };
      return `<rect x="10" y="20" width="56" height="150" rx="12" fill="#fde68a" stroke="currentColor" stroke-width="2"/>${T(38, 100, 'glicerol', { size: 11 })}
        ${[45, 95, 145].map((y, i) => `<line x1="66" y1="${y}" x2="95" y2="${y}" stroke="${BOND}" stroke-width="4"/>${chain(y, i === 2)}`).join('')}
        ${T(80, 190, 'wiązania estrowe', { c: BOND, size: 11 })}${T(200, 30, 'kwas nasycony', { size: 11, w: 600 })}${T(200, 195, 'kwas nienasycony (C=C)', { size: 11, w: 600 })}`;
    },
    box: '0 0 300 205',
  },
  dna: {
    caption: 'DNA to dwie nici z nukleotydów. Zasady łączą się w stałe pary: A–T (2 wiązania wodorowe) i G–C (3 wiązania wodorowe). Nici są komplementarne.',
    svg: () => {
      const pairs = [['A', 'T', 2], ['G', 'C', 3], ['T', 'A', 2], ['C', 'G', 3], ['A', 'T', 2]];
      const col = { A: '#22c55e', T: '#ef4444', G: '#3b82f6', C: '#f59e0b' };
      return `<rect x="30" y="10" width="16" height="250" rx="8" fill="#a78bfa"/><rect x="254" y="10" width="16" height="250" rx="8" fill="#a78bfa"/>
        ${T(38, 278, 'cukier + fosforan', { size: 10, w: 600 })}
        ${pairs.map(([l, r, n], i) => {
          const y = 35 + i * 50;
          return `<rect x="46" y="${y - 14}" width="90" height="28" rx="6" fill="${col[l]}"/>${T(91, y + 5, l, { size: 14, c: '#fff' })}
            <rect x="164" y="${y - 14}" width="90" height="28" rx="6" fill="${col[r]}"/>${T(209, y + 5, r, { size: 14, c: '#fff' })}
            ${Array.from({ length: n }, (_, k) => `<line x1="138" y1="${y - 8 + k * (16 / (n - 1))}" x2="162" y2="${y - 8 + k * (16 / (n - 1))}" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>`).join('')}`;
        }).join('')}`;
    },
    box: '0 0 300 285',
  },
  membrane: {
    caption: 'Model płynnej mozaiki: dwie warstwy fosfolipidów (główki hydrofilowe na zewnątrz, ogony hydrofobowe w środku) z wbudowanymi białkami i cholesterolem; na zewnątrz glikokaliks.',
    svg: () => {
      const lipid = (x, y, up) => `<circle cx="${x}" cy="${y}" r="7" fill="#60a5fa"/><path d="M${x - 3} ${y + (up ? 7 : -7)} v${up ? 28 : -28} M${x + 3} ${y + (up ? 7 : -7)} v${up ? 28 : -28}" stroke="#f59e0b" stroke-width="2.5"/>`;
      let s = '';
      for (let x = 20; x <= 300; x += 16) {
        if (x > 120 && x < 170) continue;
        s += lipid(x, 60, true) + lipid(x, 140, false);
      }
      return `${s}<rect x="122" y="42" width="46" height="116" rx="20" fill="#a78bfa" stroke="currentColor" stroke-width="2"/>${T(145, 104, 'białko', { size: 10, c: '#fff' })}
        <rect x="236" y="70" width="10" height="26" rx="4" fill="#fb7185"/>${T(270, 186, 'cholesterol', { size: 10, w: 600 })}<line x1="241" y1="98" x2="262" y2="176" stroke="currentColor" stroke-width="1"/>
        <path d="M145 42 l-8 -14 m8 14 l8 -16 m-16 2 l-6 -8 m22 6 l6 -8" stroke="#22c55e" stroke-width="3" fill="none"/>${T(190, 22, 'glikokaliks', { size: 10, w: 600, c: '#16a34a' })}
        ${T(20, 24, 'na zewnątrz', { size: 10, a: 'start', w: 600 })}${T(20, 186, 'cytoplazma', { size: 10, a: 'start', w: 600 })}`;
    },
    box: '0 0 320 195',
  },
  cell: {
    caption: 'Komórka eukariotyczna (roślinna). Zwierzęca nie ma ściany komórkowej, chloroplastów ani dużej wakuoli.',
    svg: () => `<rect x="10" y="10" width="300" height="200" rx="26" fill="#bbf7d0" stroke="#15803d" stroke-width="6"/>
      <rect x="18" y="18" width="284" height="184" rx="20" fill="#ecfccb" stroke="currentColor" stroke-width="1.5"/>
      <ellipse cx="200" cy="110" rx="70" ry="55" fill="#bae6fd" opacity="0.8"/>${T(200, 114, 'wakuola', { size: 11 })}
      <circle cx="80" cy="80" r="34" fill="#c4b5fd" stroke="currentColor" stroke-width="2"/><circle cx="86" cy="76" r="11" fill="#7c3aed"/>${T(80, 128, 'jądro', { size: 11 })}
      <ellipse cx="80" cy="170" rx="26" ry="12" fill="#4ade80" stroke="#15803d" stroke-width="2"/>${T(80, 196, 'chloroplast', { size: 10 })}
      <ellipse cx="270" cy="40" rx="18" ry="10" fill="#fdba74" stroke="#c2410c" stroke-width="2"/><path d="M256 40 q4 -6 8 0 t8 0 t8 0" stroke="#c2410c" fill="none"/>${T(250, 66, 'mitochondrium', { size: 10 })}
      <path d="M130 170 q10 -10 20 0 t20 0 t20 0" stroke="#be185d" stroke-width="3" fill="none"/>${T(160, 192, 'ap. Golgiego', { size: 10 })}
      ${T(160, 236, 'ściana komórkowa (celuloza) i błona komórkowa', { size: 10, w: 600 })}`,
    box: '0 0 320 245',
  },
  cycle: {
    caption: 'Cykl komórkowy: interfaza (G1 – wzrost, S – kopiowanie DNA, G2 – przygotowanie) trwa większość czasu, a podział (M) jest krótki.',
    svg: () => {
      const arc = (a0, a1, fill, label, r = 90) => {
        const p = (a) => [150 + r * Math.cos(a), 110 + r * Math.sin(a)];
        const [x0, y0] = p(a0); const [x1, y1] = p(a1); const mid = p((a0 + a1) / 2);
        return `<path d="M150 110 L${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}Z" fill="${fill}" stroke="#fff" stroke-width="3"/>
          ${T(150 + (mid[0] - 150) * 0.62, 110 + (mid[1] - 110) * 0.62 + 4, label, { size: 13, c: '#fff' })}`;
      };
      const tau = Math.PI * 2; const s = -Math.PI / 2;
      return `${arc(s, s + tau * 0.4, '#22c55e', 'G1')}${arc(s + tau * 0.4, s + tau * 0.72, '#3b82f6', 'S')}${arc(s + tau * 0.72, s + tau * 0.9, '#a855f7', 'G2')}${arc(s + tau * 0.9, s + tau, '#ef4444', 'M')}
        <circle cx="150" cy="110" r="34" fill="var(--surface, #fff)"/>${T(150, 106, 'cykl', { size: 11 })}${T(150, 120, 'komórkowy', { size: 10 })}
        ${T(270, 40, 'interfaza:', { size: 10, w: 800 })}${T(270, 54, 'G1 + S + G2', { size: 10, w: 600 })}`;
    },
    box: '0 0 320 220',
  },
  mitosis: {
    caption: 'Fazy mitozy (P-M-A-T): profaza – chromosomy się kondensują; metafaza – ustawiają się w płaszczyźnie równikowej; anafaza – chromatydy rozchodzą się do biegunów; telofaza – powstają dwa jądra.',
    svg: () => {
      const cellAt = (x, label, inner) => `<g transform="translate(${x} 0)"><ellipse cx="60" cy="70" rx="52" ry="58" fill="#fef3c7" stroke="currentColor" stroke-width="2"/>${inner}${T(60, 148, label, { size: 11 })}</g>`;
      const X = (x, y, c = '#7c3aed') => `<path d="M${x - 6} ${y - 9} L${x + 6} ${y + 9} M${x + 6} ${y - 9} L${x - 6} ${y + 9}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
      const V = (x, y, up) => `<path d="M${x - 6} ${y + (up ? 6 : -6)} L${x} ${y} L${x + 6} ${y + (up ? 6 : -6)}" stroke="#7c3aed" stroke-width="4" fill="none" stroke-linecap="round"/>`;
      return `${cellAt(0, 'profaza', X(45, 55) + X(72, 80) + X(55, 92))}
        ${cellAt(125, 'metafaza', `<line x1="60" y1="14" x2="60" y2="126" stroke="#94a3b8" stroke-dasharray="4 4"/>${X(60, 45)}${X(60, 70)}${X(60, 95)}`)}
        ${cellAt(250, 'anafaza', `${V(30, 45, true)}${V(30, 70, true)}${V(30, 95, true)}${V(90, 45, false)}${V(90, 70, false)}${V(90, 95, false)}`)}
        ${cellAt(375, 'telofaza', `<line x1="8" y1="70" x2="112" y2="70" stroke="currentColor" stroke-width="2"/><circle cx="60" cy="40" r="18" fill="#c4b5fd"/><circle cx="60" cy="100" r="18" fill="#c4b5fd"/>`)}`;
    },
    box: '0 0 495 160',
  },
  atom: {
    caption: 'Model atomu sodu (Z = 11): w jądrze 11 protonów i 12 neutronów; elektrony na powłokach K, L, M: 2, 8, 1. Ten jeden elektron walencyjny sód łatwo oddaje.',
    svg: () => {
      const shell = (r, n, label) => `<circle cx="150" cy="120" r="${r}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 4"/>
        ${Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return `<circle cx="${(150 + r * Math.cos(a)).toFixed(1)}" cy="${(120 + r * Math.sin(a)).toFixed(1)}" r="6" fill="#3b82f6"/>`; }).join('')}
        ${T(150 + r + 4, 124, label, { size: 11, a: 'start' })}`;
      return `${shell(40, 2, 'K')}${shell(70, 8, 'L')}${shell(100, 1, 'M')}<circle cx="150" cy="120" r="20" fill="#f87171"/>${T(150, 118, '11 p⁺', { size: 9, c: '#fff' })}${T(150, 129, '12 n⁰', { size: 9, c: '#fff' })}`;
    },
    box: '0 0 300 240',
  },
  bonds: {
    caption: 'Wiązanie kowalencyjne: atomy uwspólniają parę elektronów (Cl–Cl). Wiązanie jonowe: metal oddaje elektron niemetalowi i powstają jony Na⁺ i Cl⁻, które się przyciągają.',
    svg: () => `${T(150, 18, 'kowalencyjne: Cl₂', { size: 12 })}
      <circle cx="115" cy="65" r="34" fill="#bbf7d0" stroke="currentColor" stroke-width="2"/><circle cx="185" cy="65" r="34" fill="#bbf7d0" stroke="currentColor" stroke-width="2"/>${T(105, 70, 'Cl', { size: 14 })}${T(195, 70, 'Cl', { size: 14 })}
      <circle cx="150" cy="56" r="5" fill="#3b82f6"/><circle cx="150" cy="74" r="5" fill="#3b82f6"/>${T(150, 116, 'wspólna para elektronów', { size: 10, w: 600, c: '#3b82f6' })}
      ${T(150, 148, 'jonowe: NaCl', { size: 12 })}
      <circle cx="80" cy="195" r="26" fill="#fecaca" stroke="currentColor" stroke-width="2"/>${T(80, 200, 'Na⁺', { size: 14 })}
      <circle cx="220" cy="195" r="34" fill="#bbf7d0" stroke="currentColor" stroke-width="2"/>${T(220, 200, 'Cl⁻', { size: 14 })}
      <path d="M110 172 Q150 150 186 172" stroke="#3b82f6" stroke-width="2" fill="none" marker-end="url(#dg-arrow)"/>${T(150, 160, 'e⁻', { size: 11, c: '#3b82f6' })}
      ${T(150, 245, 'przyciąganie + i −', { size: 10, w: 600 })}`,
    box: '0 0 300 255',
  },
  states: {
    caption: 'Ułożenie cząsteczek: w ciele stałym ciasno i w porządku (drgają w miejscu), w cieczy blisko, ale swobodnie, w gazie daleko od siebie i w szybkim ruchu.',
    svg: () => {
      const box = (x, label, pts) => `<rect x="${x}" y="20" width="90" height="90" rx="10" fill="none" stroke="currentColor" stroke-width="2"/>
        ${pts.map(([a, b]) => `<circle cx="${x + a}" cy="${20 + b}" r="7" fill="#60a5fa"/>`).join('')}${T(x + 45, 130, label, { size: 11 })}`;
      const solid = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) solid.push([15 + i * 20, 15 + j * 20]);
      const liquid = [[14, 76], [30, 80], [48, 74], [66, 78], [80, 70], [20, 58], [38, 60], [56, 56], [74, 52], [28, 40], [50, 38]];
      const gas = [[15, 15], [70, 25], [40, 50], [80, 75], [20, 80]];
      return `${box(5, 'ciało stałe', solid)}${box(110, 'ciecz', liquid)}${box(215, 'gaz', gas)}`;
    },
    box: '0 0 310 140',
  },
};

// --- Kinematics (projectiles, vectors) -----------------------------------------------------
const BLUE = '#2563eb', GREEN = '#16a34a', RED = '#dc2626', PURPLE = '#9333ea', ORANGE = '#f59e0b';
/** A vector with its own coloured head (markers cannot take the line's colour). */
const vec = (x1, y1, x2, y2, c, label = '', lx = 0, ly = 0, w = 3) => {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 9, s = 4.5;
  const bx = x2 - Math.cos(a) * h, by = y2 - Math.sin(a) * h;
  const p = [[x2, y2], [bx - Math.sin(a) * s, by + Math.cos(a) * s], [bx + Math.sin(a) * s, by - Math.cos(a) * s]].map((q) => q.map((n) => n.toFixed(1)).join(',')).join(' ');
  return `<line x1="${x1}" y1="${y1}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/><polygon points="${p}" fill="${c}"/>${label ? T(x2 + lx, y2 + ly, label, { c, size: 12 }) : ''}`;
};
/** A parabola through (x0,y0), apex (xa,ya) and back down to the ground y1 (SVG y grows down). */
const parabola = (x0, y0, xa, ya, y1, c = ORANGE, dash = '6 5') => {
  const k = (y0 - ya) / (xa - x0) ** 2;                      // y = ya + k (x - xa)^2
  const x1 = xa + Math.sqrt((y1 - ya) / k);
  const pts = [];
  for (let i = 0; i <= 40; i++) { const x = x0 + ((x1 - x0) * i) / 40; pts.push(`${x.toFixed(1)},${(ya + k * (x - xa) ** 2).toFixed(1)}`); }
  return { d: `<polyline points="${pts.join(' ')}" fill="none" stroke="${c}" stroke-width="2.5" stroke-dasharray="${dash}"/>`, x1, at: (x) => ya + k * (x - xa) ** 2, slope: (x) => 2 * k * (x - xa) };
};
/** y = y0 + s·(x − x0) + c·(x − x0)² from x0 to x1: for throws that are not apex-symmetric in the box. */
const curve = (x0, y0, s, c, x1, col = ORANGE) => {
  const pts = Array.from({ length: 41 }, (_, i) => { const x = x0 + ((x1 - x0) * i) / 40; return `${x.toFixed(1)},${(y0 + s * (x - x0) + c * (x - x0) ** 2).toFixed(1)}`; });
  return `<polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="2.5" stroke-dasharray="6 5"/>`;
};
const ground = (y, x1 = 10, x2 = 310) => `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="currentColor" stroke-width="2"/>${Array.from({ length: Math.floor((x2 - x1) / 14) }, (_, i) => `<line x1="${x1 + 6 + i * 14}" y1="${y}" x2="${x1 + i * 14}" y2="${y + 7}" stroke="currentColor" stroke-width="1" opacity="0.4"/>`).join('')}`;
const ball = (x, y, c = '#334155') => `<circle cx="${x}" cy="${y}" r="6" fill="${c}"/>`;
const dim = (x1, y1, x2, y2, label, lx, ly) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3"/>${T(lx, ly, label, { size: 12, w: 800 })}`;

const KIN = {
  'kin-delta': {
    caption: 'Przemieszczenie Δr = r₂ − r₁ łączy punkt początkowy z końcowym, bez względu na kształt toru (linia przerywana).',
    box: '0 0 320 200',
    svg: () => `${vec(40, 175, 40, 15, 'currentColor', 'y', -10, 4, 1.5)}${vec(40, 175, 305, 175, 'currentColor', 'x', 0, 16, 1.5)}
      <path d="M110 120 C130 40 200 150 250 60" fill="none" stroke="${ORANGE}" stroke-width="2.5" stroke-dasharray="6 5"/>
      ${vec(40, 175, 110, 120, BLUE, 'r₁', -16, 2)}${vec(40, 175, 250, 60, GREEN, 'r₂', -78, 64)}${vec(110, 120, 250, 60, RED, 'Δr', -60, 0)}
      ${ball(110, 120)}${ball(250, 60)}${T(100, 112, 'A', { size: 12 })}${T(262, 56, 'B', { size: 12 })}`,
  },
  'kin-dv': {
    caption: 'Δv = v₂ − v₁: zaczep oba wektory w jednym punkcie. Δv biegnie od końca v₁ do końca v₂. Średnie przyspieszenie a = Δv/Δt ma kierunek Δv.',
    box: '0 0 320 200',
    svg: () => `${vec(80, 165, 240, 165, BLUE, 'v₁', 4, 18)}${vec(80, 165, 80, 25, GREEN, 'v₂', -18, 6)}${vec(240, 165, 80, 25, RED, '', 0, 0)}${T(185, 85, 'Δv', { c: RED, size: 14 })}${ball(80, 165)}`,
  },
  'kin-avg': {
    caption: 'Po półokręgu droga to πR, a przemieszczenie tylko 2R. Dlatego średnia szybkość (droga/czas) jest większa niż wartość prędkości średniej (przemieszczenie/czas).',
    box: '0 0 320 190',
    svg: () => `<path d="M60 160 A100 100 0 0 1 260 160" fill="none" stroke="${ORANGE}" stroke-width="3" stroke-dasharray="7 5"/>
      ${vec(60, 160, 260, 160, RED, '', 0, 0)}${T(160, 180, 'Δr = 2R', { c: RED })}${T(160, 48, 'droga s = πR', { c: ORANGE })}
      ${dim(160, 160, 160, 62, '', 0, 0)}${T(172, 115, 'R', { size: 12 })}${ball(60, 160)}${ball(260, 160)}${T(48, 150, 'A', { size: 12 })}${T(272, 150, 'B', { size: 12 })}`,
  },
  'kin-river': {
    caption: 'Łódka płynie względem wody prostopadle do brzegu, a nurt ją znosi. Jej prędkość względem brzegu to suma wektorów: v = vł + vn.',
    box: '0 0 320 210',
    svg: () => `<rect x="10" y="40" width="300" height="130" fill="#bae6fd" opacity="0.55"/>${ground(40)}${ground(170)}
      ${[70, 105, 140].map((y) => `<path d="M30 ${y} q12 -6 24 0 t24 0" fill="none" stroke="#38bdf8" stroke-width="2"/>`).join('')}
      ${vec(70, 168, 70, 62, BLUE, 'v łodzi', -4, -8)}${vec(70, 168, 170, 168, PURPLE, 'v nurtu', -24, 16)}${vec(70, 168, 170, 62, GREEN, 'v', 6, 0)}
      <line x1="70" y1="62" x2="170" y2="62" stroke="${PURPLE}" stroke-dasharray="4 4"/><line x1="170" y1="168" x2="170" y2="62" stroke="${BLUE}" stroke-dasharray="4 4"/>
      ${dim(285, 40, 285, 170, 'd', 297, 110)}<path d="M62 176 h16 l-4 8 h-8z" fill="#7c2d12"/>`,
  },
  'kin-rain': {
    caption: 'Względem jadącego samochodu krople mają prędkość v = vk − vs: do pionowego spadania dochodzi ruch „do tyłu”, więc ślady na bocznej szybie są ukośne.',
    box: '0 0 320 200',
    svg: () => `${[40, 80, 120].map((x) => `<line x1="${x}" y1="20" x2="${x}" y2="60" stroke="#38bdf8" stroke-width="2"/>`).join('')}
      <rect x="150" y="120" width="130" height="40" rx="10" fill="#94a3b8"/><path d="M180 120 l20 -28 h50 l18 28z" fill="#cbd5e1"/><circle cx="180" cy="162" r="13" fill="#334155"/><circle cx="252" cy="162" r="13" fill="#334155"/>
      ${vec(215, 70, 290, 70, PURPLE, 'v auta', -20, -8)}${vec(60, 80, 60, 170, BLUE, 'v kropli', 0, 14)}${vec(150, 60, 60, 150, GREEN, '', 0, 0)}${T(150, 54, 'v względem auta', { c: GREEN, size: 11, a: 'start' })}
      ${ground(188)}`,
  },
  'kin-horizontal': {
    caption: 'Rzut poziomy: w poziomie ruch jednostajny (x = v₀t), w pionie spadek swobodny (y = gt²/2). Czas lotu zależy tylko od wysokości: t = √(2h/g).',
    box: '0 0 320 215',
    svg: () => {
      const c = 130 / 190 ** 2, xe = 250;
      return `<rect x="10" y="55" width="50" height="130" fill="#d6d3d1"/>${ground(185)}${curve(60, 55, 0, c, xe)}${ball(60, 55)}
        ${vec(60, 55, 120, 55, BLUE, 'v₀', 0, -8)}${vec(290, 70, 290, 110, PURPLE, 'g', 10, 0, 2)}${dim(28, 55, 28, 185, '', 0, 0)}${T(20, 124, 'h', { size: 13, w: 800 })}
        ${dim(60, 200, xe, 200, '', 0, 0)}${T(155, 213, 'z', { size: 13, w: 800 })}
        ${vec(190, 116, 240, 116, GREEN, 'vₓ', 8, 4)}${vec(190, 116, 190, 163, RED, 'v_y', -16, 0)}${vec(190, 116, 240, 163, PURPLE, 'v', 8, 6)}
        <line x1="240" y1="116" x2="240" y2="163" stroke="currentColor" stroke-dasharray="3 3" opacity="0.5"/>`;
    },
  },
  'kin-oblique': {
    caption: 'Rzut ukośny: vₓ = v₀cosα stała, v_y = v₀sinα − gt. W najwyższym punkcie prędkość jest pozioma (= vₓ), a przyspieszenie nadal wynosi g w dół.',
    box: '0 0 320 220',
    svg: () => {
      const p = parabola(30, 180, 160, 45, 180);
      return `${ground(180)}${p.d}${ball(30, 180)}${vec(30, 180, 90, 110, BLUE, 'v₀', -6, -8)}
        <path d="M62 180 A32 32 0 0 0 54 159" fill="none" stroke="currentColor" stroke-width="1.5"/>${T(72, 172, 'α', { size: 12 })}
        ${vec(30, 180, 90, 180, GREEN, '', 0, 0)}${vec(30, 180, 30, 110, RED, '', 0, 0)}${T(64, 194, 'v₀cosα', { c: GREEN, size: 10 })}${T(30, 102, 'v₀sinα', { c: RED, size: 10 })}
        ${ball(160, 45)}${vec(160, 45, 215, 45, GREEN, 'vₓ', 6, -6)}${vec(160, 55, 160, 90, PURPLE, 'g', 10, 0, 2)}
        ${dim(160, 45, 160, 180, '', 0, 0)}${T(170, 130, 'H', { size: 13, w: 800 })}${T(160, 214, 'Z', { size: 13, w: 800 })}<line x1="30" y1="202" x2="290" y2="202" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3"/>`;
    },
  },
  'kin-oblique-h': {
    caption: 'Rzut ukośny z wysokości h: ciało ląduje niżej, niż startowało, więc czas lotu liczymy z równania y(t) = h + v₀sinα·t − gt²/2 = 0 (równanie kwadratowe).',
    box: '0 0 320 210',
    svg: () => {
      const p = parabola(45, 95, 115, 50, 188);
      return `<rect x="15" y="95" width="30" height="93" fill="#d6d3d1"/>${ground(188)}${p.d}${ball(45, 95)}${vec(45, 95, 95, 66, BLUE, 'v₀', -4, -8)}
        <path d="M75 95 A30 30 0 0 0 71 80" fill="none" stroke="currentColor" stroke-width="1.5"/>${T(83, 92, 'α', { size: 12 })}
        ${dim(8, 95, 8, 188, '', 0, 0)}${T(6, 145, 'h', { size: 13, w: 800, a: 'end' })}${ball(p.x1, 188)}${dim(45, 202, p.x1, 202, '', 0, 0)}${T((45 + p.x1) / 2, 199, 'z', { size: 13, w: 800 })}`;
    },
  },
  'kin-complementary': {
    caption: 'Przy tej samej prędkości kąty α i 90° − α dają ten sam zasięg. Pod większym kątem ciało leci wyżej i dłużej. Największy zasięg daje 45°.',
    box: '0 0 320 200',
    svg: () => {
      const lo = parabola(30, 180, 150, 145.4, 180, BLUE, '0'), hi = parabola(30, 180, 150, 76.1, 180, RED, '0'), mid = parabola(30, 180, 168.5, 111, 180, GREEN, '5 4');
      return `${ground(180)}${lo.d}${hi.d}${mid.d}${T(150, 160, '30°', { c: BLUE })}${T(150, 68, '60°', { c: RED })}${T(250, 112, '45°: najdalej', { c: GREEN, size: 11 })}${ball(30, 180)}${ball(270, 180)}${T(270, 197, 'ten sam zasięg', { size: 10, w: 600 })}`;
    },
  },
  'kin-wall': {
    caption: 'Czy piłka przeleci nad murem? Liczymy, na jakiej wysokości jest w chwili, gdy x = d: y = x·tgα − g·x² / (2v₀²cos²α).',
    box: '0 0 320 200',
    svg: () => {
      const p = parabola(30, 180, 170, 40, 180);
      return `${ground(180)}${p.d}${ball(30, 180)}${vec(30, 180, 80, 130, BLUE, 'v₀', -4, -8)}<rect x="200" y="96" width="16" height="84" fill="#a8a29e"/>
        ${dim(30, 192, 200, 192, '', 0, 0)}${T(115, 189, 'd', { size: 13, w: 800 })}${dim(226, 96, 226, 180, '', 0, 0)}${T(236, 140, 'Hₘ', { size: 12, w: 800, a: 'start' })}`;
    },
  },
  'kin-monkey': {
    caption: 'Myśliwy celuje prosto w kokos, który odrywa się w chwili strzału. Bez grawitacji pocisk leciałby po prostej; z grawitacją i pocisk, i kokos spadają w tym samym czasie o gt²/2 poniżej tej prostej, więc się spotkają.',
    box: '0 0 320 200',
    svg: () => `${ground(185)}<line x1="30" y1="170" x2="270" y2="40" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 4"/>${curve(30, 170, -130 / 240, 60 / 240 ** 2, 270)}
      <rect x="284" y="30" width="12" height="155" fill="#a16207"/><line x1="290" y1="38" x2="268" y2="36" stroke="#a16207" stroke-width="4"/><circle cx="270" cy="40" r="9" fill="#78350f" opacity="0.4"/><circle cx="270" cy="100" r="9" fill="#78350f"/>
      ${vec(256, 44, 256, 96, PURPLE, 'gt²/2', -30, -20, 2)}${ball(270, 100, '#334155')}${ball(30, 170)}${T(48, 186 + 12, 'myśliwy', { size: 10, w: 600 })}${T(250, 22, 'kokos', { size: 10, w: 600 })}
      ${T(150, 80, 'tor bez grawitacji', { size: 10, w: 600, c: '#64748b' })}`,
  },
  'kin-curvature': {
    caption: 'W najwyższym punkcie toru przyspieszenie g jest prostopadłe do prędkości, więc działa w całości jak dośrodkowe: g = vₓ²/r, czyli promień krzywizny r = vₓ²/g.',
    box: '0 0 320 200',
    svg: () => {
      const p = parabola(30, 190, 160, 50, 190);
      return `${p.d}<circle cx="160" cy="125" r="75" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.7"/>
        ${ball(160, 50)}${vec(160, 50, 225, 50, GREEN, 'vₓ', 6, -4)}${vec(160, 58, 160, 100, PURPLE, 'g', 10, 0, 2.5)}${dim(160, 125, 108, 71, '', 0, 0)}${T(124, 106, 'r', { size: 13, w: 800 })}`;
    },
  },
};
Object.assign(DIAGRAMS, KIN);

export const hasDiagram = (id) => Boolean(DIAGRAMS[id]);

/** The figure for a lesson or a task, or '' for an unknown id. */
export function diagramHtml(id, { caption = true } = {}) {
  const d = DIAGRAMS[id];
  if (!d) return '';
  return `<figure class="diagram"><svg viewBox="${d.box}" role="img" aria-label="${d.caption.replace(/"/g, '&quot;')}">${DEFS}${d.svg()}</svg>${caption ? `<figcaption>${d.caption}</figcaption>` : ''}</figure>`;
}
