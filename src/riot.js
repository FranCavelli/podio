// Cliente mínimo de la API de Riot: Riot ID -> puuid -> entradas de liga.
import { PLATFORMS } from './lol.js';

const KEY = process.env.RIOT_API_KEY;
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_SEGUNDOS ?? 600) * 1000;

const cache = new Map(); // url -> { at, data }

export class RiotError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// La key de desarrollo permite 20 req/s y 100 req/2 min: nos quedamos abajo para no comernos un 429.
const hits = [];
const PER_SECOND = 16;
const PER_TWO_MIN = 90;

async function throttle() {
  for (;;) {
    const now = Date.now();
    while (hits.length && now - hits[0] > 120_000) hits.shift();
    const lastSecond = hits.filter((t) => now - t < 1_000).length;
    if (lastSecond < PER_SECOND && hits.length < PER_TWO_MIN) {
      hits.push(now);
      return;
    }
    const wait = lastSecond >= PER_SECOND ? 120 : 120_000 - (now - hits[0]) + 50;
    await new Promise((r) => setTimeout(r, wait));
  }
}

function assertKey() {
  if (!KEY) {
    throw new RiotError(
      'No hay RIOT_API_KEY configurada. Ponela en el archivo .env y reiniciá el bot.',
      0,
    );
  }
}

// GET con caché en memoria y un reintento ante 429; allow404 devuelve null en vez de tirar error.
async function get(url, { allow404 = false, useCache = true, retry = true } = {}) {
  assertKey();

  if (useCache) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  }

  await throttle();
  const res = await fetch(url, { headers: { 'X-Riot-Token': KEY } });

  if (res.status === 404) {
    if (allow404) return null;
    throw new RiotError('Riot no encontró eso (404).', 404);
  }

  if (res.status === 429 && retry) {
    const wait = Number(res.headers.get('retry-after') ?? 2);
    await new Promise((r) => setTimeout(r, Math.min(wait, 10) * 1000));
    return get(url, { allow404, useCache, retry: false });
  }

  if (res.status === 401 || res.status === 403) {
    throw new RiotError(
      'Riot rechazó la API key (401/403). Las keys de desarrollo vencen cada 24 h: generá una nueva en developer.riotgames.com y actualizá el .env.',
      res.status,
    );
  }

  if (!res.ok) {
    throw new RiotError(`La API de Riot respondió ${res.status}.`, res.status);
  }

  const data = await res.json();
  if (useCache) cache.set(url, { at: Date.now(), data });
  return data;
}

export function routingOf(platform) {
  return PLATFORMS[platform]?.routing ?? 'americas';
}

// Riot ID -> { puuid, gameName, tagLine }, o null si la cuenta no existe.
export async function getAccount(gameName, tagLine, platform) {
  const routing = routingOf(platform);
  const url =
    `https://${routing}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/` +
    `${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`;
  return get(url, { allow404: true });
}

// Nivel e icono. Null si la cuenta nunca jugó en esa región.
export async function getSummoner(puuid, platform, { fresh = false } = {}) {
  const url = `https://${platform}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${puuid}`;
  return get(url, { allow404: true, useCache: !fresh });
}

// Endpoint nuevo por puuid y, si la región todavía no lo tiene, cae al viejo por summonerId.
export async function getLeagueEntries(puuid, platform, { fresh = false } = {}) {
  const byPuuid = `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${puuid}`;
  try {
    const entries = await get(byPuuid, { allow404: true, useCache: !fresh });
    if (Array.isArray(entries)) return entries;
  } catch (err) {
    if (err.status !== 404 && err.status !== 400) throw err;
  }

  const summoner = await getSummoner(puuid, platform, { fresh });
  if (!summoner?.id) return [];
  const bySummoner = `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-summoner/${summoner.id}`;
  const entries = await get(bySummoner, { allow404: true, useCache: !fresh });
  return Array.isArray(entries) ? entries : [];
}

export const QUEUE_ID = { RANKED_SOLO_5x5: 420, RANKED_FLEX_SR: 440 };

// Última partida del jugador; queueId null = cualquier cola. Riot guarda ~2 años de historial.
export async function getLastMatchId(puuid, platform, queueId = null, { fresh = false } = {}) {
  const routing = routingOf(platform);
  const q = queueId ? `&queue=${queueId}` : '';
  const url =
    `https://${routing}.api.riotgames.com/lol/match/v5/matches/by-puuid/${puuid}/ids` +
    `?start=0&count=1${q}`;
  const ids = await get(url, { allow404: true, useCache: !fresh });
  return Array.isArray(ids) && ids.length ? ids[0] : null;
}

// Una partida jugada no cambia nunca, así que el timestamp se cachea para siempre.
const matchTimes = new Map();

export async function getMatchEndTimestamp(matchId, platform) {
  if (matchTimes.has(matchId)) return matchTimes.get(matchId);
  const routing = routingOf(platform);
  const url = `https://${routing}.api.riotgames.com/lol/match/v5/matches/${matchId}`;
  const match = await get(url, { allow404: true, useCache: false });
  const ts = match?.info
    ? (match.info.gameEndTimestamp ?? match.info.gameStartTimestamp ?? null)
    : null;
  matchTimes.set(matchId, ts);
  return ts;
}

let ddragonVersion = null;
let ddragonAt = 0;

// Última versión de Data Dragon, para armar las URLs de los iconos de perfil.
export async function getDDragonVersion() {
  if (ddragonVersion && Date.now() - ddragonAt < 12 * 60 * 60 * 1000) return ddragonVersion;
  try {
    const res = await fetch('https://ddragon.leagueoflegends.com/api/versions.json');
    const versions = await res.json();
    if (Array.isArray(versions) && versions[0]) {
      ddragonVersion = versions[0];
      ddragonAt = Date.now();
    }
  } catch {
    // si falla, queda lo último que teníamos o el fallback de abajo
  }
  return ddragonVersion ?? '15.1.1';
}

export async function profileIconUrl(iconId) {
  const v = await getDDragonVersion();
  return `https://ddragon.leagueoflegends.com/cdn/${v}/img/profileicon/${iconId ?? 29}.png`;
}
