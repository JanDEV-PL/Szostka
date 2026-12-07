// Weekly leagues, shared by the class and the friends league: five tiers, and at the end of a
// week the top third moves up and the bottom third (and anyone with no XP) moves down.

export const TIERS = [
  { icon: '🥉', name: 'Brązowa' },
  { icon: '🥈', name: 'Srebrna' },
  { icon: '🥇', name: 'Złota' },
  { icon: '💎', name: 'Diamentowa' },
  { icon: '👑', name: 'Mistrzowska' },
];

export const clampTier = (t) => Math.max(0, Math.min(TIERS.length - 1, Number(t) || 0));

/** Up a tier: the top third (at least one), with some XP. Down: the bottom third, or no XP. */
export function weekMoves(people) {
  const n = people.length;
  const up = Math.max(1, Math.floor(n / 3));
  const down = n >= 3 ? Math.max(1, Math.floor(n / 3)) : 0;
  return new Map(people.map((p) => {
    const place = 1 + people.filter((o) => o.xp > p.xp).length; // ties share a place
    let move = 0;
    if (n >= 2 && p.xp > 0 && place <= up) move = 1;
    else if (n >= 2 && (p.xp <= 0 || place > n - down)) move = -1;
    return [p.id, { place, move }];
  }));
}

/** XP someone earned in the week starting `week`, from what their record says. */
export const xpIn = (p, week) => (p.week === week ? Number(p.weekXp) || 0 : p.lastWeek === week ? Number(p.lastWeekXp) || 0 : 0);

/** A week's standings: who earned what, places and moves, best first. */
export function standings(people, week) {
  const withXp = people.map((p) => ({ ...p, weekXp: xpIn(p, week) }));
  const moves = weekMoves(withXp.map((p) => ({ id: p.id, xp: p.weekXp })));
  return withXp
    .map((p) => ({ ...p, ...moves.get(p.id) }))
    .sort((a, b) => a.place - b.place || Number(b.me ?? 0) - Number(a.me ?? 0) || a.name.localeCompare(b.name, 'pl'));
}

/** The result of a settled week for me, to show once. */
export function settle(people, week, tier) {
  const { place, move } = weekMoves(people.map((p) => ({ id: p.id, xp: xpIn(p, week) }))).get('me');
  const next = clampTier(tier + move);
  return { week, place, of: people.length, move: next - tier, tier: next, seen: false };
}
