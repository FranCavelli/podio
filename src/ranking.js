// Junta lo que necesita el podio: elo de cada cola, icono y última vez que jugó soloQ, flex y cualquier cosa.
import {
  QUEUE_ID,
  getLastMatchId,
  getMatchEndTimestamp,
  getLeagueEntries,
  getSummoner,
} from './riot.js';
import { rankScore } from './lol.js';
import { updatePlayerMeta } from './store.js';

// Devuelve "3d", "5h", "12m", "2mes", o "—" si nunca jugó.
export function haceCuanto(ts) {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  if (diff < 0) return 'ahora';
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'ahora';
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d`;
  const meses = Math.floor(d / 30);
  if (meses < 12) return `${meses}mes`;
  return `${Math.floor(meses / 12)}a`;
}

async function lastPlayed(puuid, platform, queueId, fresh) {
  const id = await getLastMatchId(puuid, platform, queueId, { fresh });
  if (!id) return null;
  return getMatchEndTimestamp(id, platform);
}

async function fetchPlayer(guildId, player, fresh) {
  const { puuid, platform } = player;

  const [entries, summoner] = await Promise.all([
    getLeagueEntries(puuid, platform, { fresh }),
    getSummoner(puuid, platform, { fresh }),
  ]);

  const solo = entries.find((e) => e.queueType === 'RANKED_SOLO_5x5') ?? null;
  const flex = entries.find((e) => e.queueType === 'RANKED_FLEX_SR') ?? null;

  const [lastSolo, lastFlex, lastAny] = await Promise.all([
    lastPlayed(puuid, platform, QUEUE_ID.RANKED_SOLO_5x5, fresh),
    lastPlayed(puuid, platform, QUEUE_ID.RANKED_FLEX_SR, fresh),
    lastPlayed(puuid, platform, null, fresh),
  ]);

  if (summoner?.profileIconId != null) {
    updatePlayerMeta(guildId, puuid, {
      iconId: summoner.profileIconId,
      level: summoner.summonerLevel,
    });
  }

  return {
    player,
    solo,
    flex,
    iconId: summoner?.profileIconId ?? player.iconId ?? 29,
    level: summoner?.summonerLevel ?? player.level ?? null,
    lastSolo,
    lastFlex,
    lastAny,
    error: null,
  };
}

// Ordena por el elo de queueType. Un jugador que falla no tumba el ranking: queda con error y sin datos.
export async function buildRanking(guildId, players, { queueType, fresh = false } = {}) {
  const rows = await Promise.all(
    players.map((p) =>
      fetchPlayer(guildId, p, fresh).catch((err) => ({
        player: p,
        solo: null,
        flex: null,
        iconId: p.iconId ?? 29,
        level: p.level ?? null,
        lastSolo: null,
        lastFlex: null,
        lastAny: null,
        error: err.message ?? String(err),
      })),
    ),
  );

  const entryOf = (row) => (queueType === 'RANKED_FLEX_SR' ? row.flex : row.solo);

  rows.forEach((row) => {
    row.entry = entryOf(row);
    row.score = rankScore(row.entry);
  });

  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const wa = (a.entry?.wins ?? 0) - (a.entry?.losses ?? 0);
    const wb = (b.entry?.wins ?? 0) - (b.entry?.losses ?? 0);
    if (wb !== wa) return wb - wa;
    return a.player.gameName.localeCompare(b.player.gameName, 'es');
  });

  rows.forEach((row, i) => {
    row.pos = i + 1;
  });

  return rows;
}
