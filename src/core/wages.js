// Contemporary career database wages in euros per week, FIFACM Arsenal, 1 December 2026.
// Only players matched to the same club's squad or loan list receive an override.
export const wageSource = 'https://www.fifacm.com/27/team/1/arsenal-fc';
const arsenal = {
  232580:250000, 220901:145000, 234378:220000, 243715:210000, 246669:195000,
  222665:190000, 241651:195000, 247851:200000, 227678:160000, 235794:170000,
  248148:155000, 251805:145000, 256197:130000, 225193:150000, 256948:125000,
  257711:120000, 231936:125000, 235790:145000, 254796:115000, 206585:64000,
  264846:81000, 278773:71000, 271807:28000, 242656:34500, 74892:500,
};

export function applyStartingWages(players, club) {
  if (!club) return;
  club.previousWageBill = club.wageBill;
  for (const p of players) {
    if (p.clubId !== club.id || !arsenal[p.id]) continue;
    p.previousWage = p.wage;
    p.wage = arsenal[p.id];
    club.wageBill += p.wage - p.previousWage;
  }
}

export function wageOrigin(game, p) {
  const base = game.base(p.id);
  const ps = p.live;
  if (ps && ps.contract.wageOrigin !== 'opening') return 'Career contract';
  if (p.youth) return 'Career contract';
  if (base?.previousWage != null) return 'Database wage';
  return game.data.id === 'fc27' ? 'Estimated starting wage' : 'Database wage';
}
