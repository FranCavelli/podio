// Genera podio-test.png con datos inventados, para ver el diseño sin tokens ni pedidos a Riot.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPodio } from './render.js';
import { rankScore } from './lol.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const h = (horas) => Date.now() - horas * 3_600_000;

const entry = (tier, rank, lp, wins, losses, queueType) => ({
  queueType,
  tier,
  rank,
  leaguePoints: lp,
  wins,
  losses,
});

const fake = [
  {
    name: 'Fran',
    tag: 'LAS',
    icon: 4568,
    level: 312,
    solo: entry('EMERALD', 'II', 45, 84, 71, 'RANKED_SOLO_5x5'),
    flex: entry('PLATINUM', 'I', 12, 22, 18, 'RANKED_FLEX_SR'),
    lastSolo: h(3),
    lastFlex: h(50),
    lastAny: h(2),
  },
  {
    name: 'ElTitoJuan',
    tag: 'ARG',
    icon: 5330,
    level: 189,
    solo: entry('EMERALD', 'IV', 88, 51, 47, 'RANKED_SOLO_5x5'),
    flex: entry('GOLD', 'II', 60, 9, 11, 'RANKED_FLEX_SR'),
    lastSolo: h(28),
    lastFlex: h(700),
    lastAny: h(10),
  },
  {
    name: 'Yasuo Diferente',
    tag: 'LAS',
    icon: 3798,
    level: 421,
    solo: entry('PLATINUM', 'III', 33, 120, 130, 'RANKED_SOLO_5x5'),
    flex: entry('DIAMOND', 'IV', 5, 40, 30, 'RANKED_FLEX_SR'),
    lastSolo: h(1),
    lastFlex: h(4),
    lastAny: h(0.2),
  },
  {
    name: 'SoporteAdicto',
    tag: 'LAS',
    icon: 907,
    level: 77,
    solo: entry('GOLD', 'I', 71, 33, 30, 'RANKED_SOLO_5x5'),
    flex: null,
    lastSolo: h(120),
    lastFlex: null,
    lastAny: h(96),
  },
  {
    name: 'Nombre Muy Largo De Verdad',
    tag: 'LAN',
    icon: 1200,
    level: 55,
    solo: entry('SILVER', 'II', 10, 12, 20, 'RANKED_SOLO_5x5'),
    flex: entry('BRONZE', 'III', 40, 5, 9, 'RANKED_FLEX_SR'),
    lastSolo: h(400),
    lastFlex: h(900),
    lastAny: h(390),
  },
  {
    name: 'ChallengerFake',
    tag: 'KR1',
    icon: 6,
    level: 900,
    solo: entry('CHALLENGER', 'I', 1204, 300, 240, 'RANKED_SOLO_5x5'),
    flex: entry('MASTER', 'I', 210, 60, 40, 'RANKED_FLEX_SR'),
    lastSolo: h(6),
    lastFlex: h(200),
    lastAny: h(5),
  },
  {
    name: 'ReciénLlegado',
    tag: 'LAS',
    icon: 29,
    level: 14,
    solo: null,
    flex: null,
    lastSolo: null,
    lastFlex: null,
    lastAny: h(1500),
  },
  {
    name: 'IronForever',
    tag: 'LAS',
    icon: 24,
    level: 66,
    solo: entry('IRON', 'IV', 3, 4, 40, 'RANKED_SOLO_5x5'),
    flex: entry('IRON', 'I', 80, 10, 12, 'RANKED_FLEX_SR'),
    lastSolo: h(20),
    lastFlex: h(21),
    lastAny: h(19),
  },
];

// `node src/test-render.js flex` para ver la variante de cola flexible.
const queueType = process.argv[2] === 'flex' ? 'RANKED_FLEX_SR' : 'RANKED_SOLO_5x5';

const rows = fake.map((p) => ({
  player: { gameName: p.name, tagLine: p.tag, platform: p.tag === 'KR1' ? 'kr' : 'la2' },
  solo: p.solo,
  flex: p.flex,
  iconId: p.icon,
  level: p.level,
  lastSolo: p.lastSolo,
  lastFlex: p.lastFlex,
  lastAny: p.lastAny,
  error: null,
}));

for (const row of rows) {
  row.entry = queueType === 'RANKED_FLEX_SR' ? row.flex : row.solo;
  row.score = rankScore(row.entry);
}
rows.sort((a, b) => b.score - a.score);
rows.forEach((r, i) => {
  r.pos = i + 1;
});

const png = await renderPodio(rows, { queueType });
const out = join(ROOT, queueType === 'RANKED_FLEX_SR' ? 'podio-test-flex.png' : 'podio-test.png');
writeFileSync(out, png);
console.log(`Listo: ${out} (${(png.length / 1024).toFixed(0)} KB)`);
