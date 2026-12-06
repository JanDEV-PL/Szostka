// Hand-rolled SVG charts. Every mark carries a data-tip for the shared tooltip.
// Colors come from CSS custom properties so light/dark mode swap in one place.

import { esc, dayKey, addDays, dayStart, weekdayIdx, formatShortDay, formatDay, formatMinutes, WEEKDAYS_SHORT } from './util.js';

export const courseColor = (course) => `var(--c${(course.color % 8) + 1})`;

const pct = (v) => `${Math.round(v * 100)}%`;

/** Rounded-top column path, square at the baseline. */
function columnPath(x, y, w, h, r) {
  if (h <= 0) return '';
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function niceMax(v) {
  if (v <= 0) return 10;
  const step = v <= 30 ? 10 : v <= 90 ? 30 : 60;
  return Math.ceil(v / step) * step;
}

// ---------------------------------------------------------------------------

export function ring(value, { size = 72, stroke = 8, color = 'var(--accent)', label = '', sub = '', tip = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(tip || label)}" ${tip ? `data-tip="${esc(tip)}"` : ''}>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
    ${v > 0 ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${(c * v).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` : ''}
    <text x="50%" y="${sub ? '47%' : '50%'}" text-anchor="middle" dominant-baseline="central" class="ring-label">${esc(label)}</text>
    ${sub ? `<text x="50%" y="68%" text-anchor="middle" dominant-baseline="central" class="ring-sub">${esc(sub)}</text>` : ''}
  </svg>`;
}

// ---------------------------------------------------------------------------

/**
 * Stacked columns: planned minutes per day per course, with a tick for the
 * time the student said they have that day. Test days are marked on the axis.
 */
export function planChart(days, courses) {
  if (!days.length) return '';
  const colW = 28;
  const barW = 16;
  const padL = 34;
  const padT = 14;
  const plotH = 140;
  const axisH = 36;
  const width = padL + days.length * colW + 8;
  const totals = days.map((d) => Object.values(d.perCourse).reduce((a, b) => a + b, 0));
  const max = niceMax(Math.max(...totals, ...days.map((d) => d.available)));
  const y = (m) => padT + plotH - (m / max) * plotH;
  const byId = new Map(courses.map((c) => [c.id, c]));
  const testDays = new Map();
  for (const c of courses) testDays.set(c.testDate, [...(testDays.get(c.testDate) || []), c]);

  const ticks = [0, max / 2, max];
  let svg = '';
  for (const t of ticks) {
    svg += `<line x1="${padL}" x2="${width}" y1="${y(t)}" y2="${y(t)}" class="grid"/>`;
    svg += `<text x="${padL - 6}" y="${y(t)}" class="axis" text-anchor="end" dominant-baseline="central">${t}</text>`;
  }

  days.forEach((d, i) => {
    const x = padL + i * colW + (colW - barW) / 2;
    let acc = 0;
    const segments = Object.entries(d.perCourse).filter(([, m]) => m > 0.05);
    const tipLines = segments.map(([id, m]) => `${byId.get(id)?.subject ?? ''}: ${Math.round(m)} min`);
    segments.forEach(([id, m], si) => {
      const course = byId.get(id);
      const top = y(acc + m);
      const h = y(acc) - top - (acc > 0 ? 2 : 0); // 2px surface gap between segments
      const isTop = si === segments.length - 1;
      svg += isTop
        ? `<path d="${columnPath(x, top, barW, Math.max(0, h), 4)}" fill="${courseColor(course)}"/>`
        : `<rect x="${x}" y="${top}" width="${barW}" height="${Math.max(0, h)}" fill="${courseColor(course)}"/>`;
      acc += m;
    });
    if (d.available > 0) {
      svg += `<line x1="${x - 4}" x2="${x + barW + 4}" y1="${y(d.available)}" y2="${y(d.available)}" class="avail"/>`;
    }
    const tests = testDays.get(addDays(d.key, 1)); // last prep day = day before the test
    const isToday = i === 0;
    const wd = weekdayIdx(d.key);
    svg += `<text x="${x + barW / 2}" y="${padT + plotH + 14}" class="axis ${isToday ? 'strong' : ''}" text-anchor="middle">${isToday ? 'dziś' : WEEKDAYS_SHORT[wd]}</text>`;
    if (isToday || wd === 0) svg += `<text x="${x + barW / 2}" y="${padT + plotH + 27}" class="axis" text-anchor="middle">${formatShortDay(d.key)}</text>`;
    if (tests) {
      tests.forEach((c, k) => {
        svg += `<circle cx="${x + barW + 7 + k * 4}" cy="${padT + plotH - 4}" r="4" fill="${courseColor(c)}" class="ringed"/>`;
      });
    }
    const testNote = tests ? `\nJutro sprawdzian: ${tests.map((c) => c.subject).join(', ')}` : '';
    const tip = `${formatDay(d.key)}\n${tipLines.join('\n') || 'Brak zaplanowanej nauki'}\nMasz: ${d.available} min${testNote}`;
    svg += `<rect x="${padL + i * colW}" y="${padT}" width="${colW}" height="${plotH + axisH - 10}" class="hit" data-tip="${esc(tip)}"/>`;
  });

  const legend = courses.length > 1
    ? `<div class="legend">${courses.map((c) => `<span><i style="background:${courseColor(c)}"></i>${esc(c.subject)}</span>`).join('')}<span><i class="avail-key"></i>twój czas</span></div>`
    : `<div class="legend"><span><i class="avail-key"></i>twój czas na dany dzień</span></div>`;

  const table = `<details class="table-view"><summary>Pokaż jako tabelę</summary><table>
    <tr><th>Dzień</th>${courses.map((c) => `<th>${esc(c.subject)}</th>`).join('')}<th>Masz</th></tr>
    ${days.map((d) => `<tr><td>${formatShortDay(d.key)}</td>${courses.map((c) => `<td>${Math.round(d.perCourse[c.id] || 0)}</td>`).join('')}<td>${d.available}</td></tr>`).join('')}
  </table></details>`;

  return `<div class="chart-scroll"><svg class="chart" width="${width}" height="${padT + plotH + axisH}" role="img" aria-label="Plan nauki na kolejne dni">${svg}</svg></div>${legend}${table}`;
}

// ---------------------------------------------------------------------------

/** Average recall from now to the test if the student stopped studying, vs the target threshold. */
export function curveChart(points, threshold, gradeLabel, color) {
  const W = 320;
  const H = 150;
  const padL = 34;
  const padR = 12;
  const padT = 12;
  const padB = 24;
  const t0 = points[0].t;
  const t1 = points.at(-1).t;
  const x = (t) => padL + ((t - t0) / Math.max(1, t1 - t0)) * (W - padL - padR);
  const y = (v) => padT + (1 - v) * (H - padT - padB);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const area = `${line}L${x(t1)},${y(0)}L${x(t0)},${y(0)}Z`;
  let svg = '';
  for (const v of [0, 0.5, 1]) {
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    svg += `<text x="${padL - 6}" y="${y(v)}" class="axis" text-anchor="end" dominant-baseline="central">${pct(v)}</text>`;
  }
  svg += `<line x1="${padL}" x2="${W - padR}" y1="${y(threshold)}" y2="${y(threshold)}" class="target"/>`;
  svg += `<text x="${W - padR}" y="${y(threshold) - 5}" class="axis strong" text-anchor="end">próg na ${esc(gradeLabel)}</text>`;
  svg += `<path d="${area}" fill="${color}" opacity="0.1"/>`;
  svg += `<path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const end = points.at(-1);
  svg += `<circle cx="${x(end.t)}" cy="${y(end.value)}" r="4" fill="${color}" class="ringed"/>`;
  svg += `<text x="${padL}" y="${H - 6}" class="axis">teraz</text>`;
  svg += `<text x="${W - padR}" y="${H - 6}" class="axis" text-anchor="end">sprawdzian</text>`;
  const step = (W - padL - padR) / (points.length - 1);
  points.forEach((p) => {
    const tip = `${formatDay(dayKey(p.t))}: pamiętasz ok. ${pct(p.value)}`;
    svg += `<rect x="${x(p.t) - step / 2}" y="${padT}" width="${step}" height="${H - padT - padB}" class="hit" data-tip="${esc(tip)}"/>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Krzywa zapominania do dnia sprawdzianu">${svg}</svg>`;
}

// ---------------------------------------------------------------------------

export const BUCKET_NAMES = ['Nowe', 'Słabo', 'Średnio', 'Pewnie'];

export function bucketsBar(buckets) {
  const total = buckets.reduce((a, b) => a + b, 0) || 1;
  const segs = buckets
    .map((n, i) => (n ? `<div class="seg b${i}" style="flex:${n}" data-tip="${esc(`${BUCKET_NAMES[i]}: ${n} (${pct(n / total)})`)}"></div>` : ''))
    .join('');
  const legend = buckets.map((n, i) => `<span><i class="b${i}"></i>${BUCKET_NAMES[i]} <b>${n}</b></span>`).join('');
  return `<div class="stackbar" role="img" aria-label="${esc(buckets.map((n, i) => `${BUCKET_NAMES[i]} ${n}`).join(', '))}">${segs}</div><div class="legend">${legend}</div>`;
}

// ---------------------------------------------------------------------------

export function conceptBars(concepts, color, limit = 8) {
  if (!concepts.length) return '';
  return `<div class="concepts">${concepts.slice(0, limit).map((c) => `
    <div class="concept" data-tip="${esc(`${c.name}: ${c.n} ${c.n === 1 ? 'zadanie' : 'zadań'}, pamięć na sprawdzianie ok. ${pct(c.recall)}`)}">
      <span class="concept-name">${esc(c.name)}</span>
      <span class="concept-track"><span class="concept-fill" style="width:${Math.max(2, c.recall * 100)}%;background:${color}"></span></span>
      <span class="concept-val">${pct(c.recall)}</span>
    </div>`).join('')}</div>`;
}

// ---------------------------------------------------------------------------

/** GitHub-style activity heatmap of minutes studied per day. */
export function heatmap(log, weeks = 18) {
  const cell = 13;
  const gap = 3;
  const today = dayKey();
  const start = addDays(today, -(weeks - 1) * 7 - weekdayIdx(today));
  const level = (min) => (min <= 0 ? 0 : min < 10 ? 1 : min < 20 ? 2 : min < 40 ? 3 : 4);
  let svg = '';
  const padL = 22;
  const padT = 14;
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const k = addDays(start, w * 7 + d);
      if (k > today) continue;
      const entry = log[k];
      const min = (entry?.seconds ?? 0) / 60;
      const lv = level(min);
      const tip = `${formatDay(k)}: ${min ? `${formatMinutes(min)}, ${entry.answers} odp., ${entry.xp} XP` : 'bez nauki'}`;
      svg += `<rect x="${padL + w * (cell + gap)}" y="${padT + d * (cell + gap)}" width="${cell}" height="${cell}" rx="3" class="h${lv}" data-tip="${esc(tip)}"/>`;
    }
    const m = dayStart(addDays(start, w * 7)).getMonth();
    if (m !== lastMonth) {
      svg += `<text x="${padL + w * (cell + gap)}" y="9" class="axis">${['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'][m]}</text>`;
      lastMonth = m;
    }
  }
  [0, 2, 4].forEach((d) => {
    svg += `<text x="0" y="${padT + d * (cell + gap) + cell / 2}" class="axis" dominant-baseline="central">${WEEKDAYS_SHORT[d]}</text>`;
  });
  const width = padL + weeks * (cell + gap);
  const height = padT + 7 * (cell + gap);
  const legend = `<div class="legend heat-legend">mniej ${[0, 1, 2, 3, 4].map((l) => `<i class="h${l}"></i>`).join('')} więcej</div>`;
  return `<div class="chart-scroll"><svg class="chart heat" width="${width}" height="${height}" role="img" aria-label="Aktywność w ostatnich tygodniach">${svg}</svg></div>${legend}`;
}
