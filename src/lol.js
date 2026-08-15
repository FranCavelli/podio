// Tablas de regiones y tiers de LoL, más los helpers para ordenar por elo.

// platform -> routing regional (para account-v1)
export const PLATFORMS = {
  la2: { label: 'LAS (Latinoamérica Sur)', routing: 'americas' },
  la1: { label: 'LAN (Latinoamérica Norte)', routing: 'americas' },
  br1: { label: 'BR (Brasil)', routing: 'americas' },
  na1: { label: 'NA (Norteamérica)', routing: 'americas' },
  euw1: { label: 'EUW (Europa Oeste)', routing: 'europe' },
  eun1: { label: 'EUNE (Europa Nórdica y Este)', routing: 'europe' },
  tr1: { label: 'TR (Turquía)', routing: 'europe' },
  ru: { label: 'RU (Rusia)', routing: 'europe' },
  me1: { label: 'ME (Medio Oriente)', routing: 'europe' },
  kr: { label: 'KR (Corea)', routing: 'asia' },
  jp1: { label: 'JP (Japón)', routing: 'asia' },
  oc1: { label: 'OCE (Oceanía)', routing: 'sea' },
  ph2: { label: 'PH (Filipinas)', routing: 'sea' },
  sg2: { label: 'SG (Singapur)', routing: 'sea' },
  th2: { label: 'TH (Tailandia)', routing: 'sea' },
  tw2: { label: 'TW (Taiwán)', routing: 'sea' },
  vn2: { label: 'VN (Vietnam)', routing: 'sea' },
};

export const DEFAULT_PLATFORM = 'la2';

// De peor a mejor: el índice se usa para ordenar.
export const TIERS = [
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
];

export const TIER_ES = {
  IRON: 'Hierro',
  BRONZE: 'Bronce',
  SILVER: 'Plata',
  GOLD: 'Oro',
  PLATINUM: 'Platino',
  EMERALD: 'Esmeralda',
  DIAMOND: 'Diamante',
  MASTER: 'Maestro',
  GRANDMASTER: 'Gran Maestro',
  CHALLENGER: 'Aspirante',
};

// Color de acento por tier para los bordes y textos de la imagen.
export const TIER_COLOR = {
  IRON: '#7b7a78',
  BRONZE: '#a46628',
  SILVER: '#94a7ac',
  GOLD: '#e5b355',
  PLATINUM: '#4a9d9c',
  EMERALD: '#2ec27e',
  DIAMOND: '#5a7ff5',
  MASTER: '#a75ce0',
  GRANDMASTER: '#d0403f',
  CHALLENGER: '#43c7ea',
  UNRANKED: '#5a6070',
};

const DIVISIONS = { IV: 0, III: 1, II: 2, I: 3 };

export const QUEUES = {
  RANKED_SOLO_5x5: 'Solo/Dúo',
  RANKED_FLEX_SR: 'Flexible 5v5',
};

// 400 por tier + 100 por división + LP. Unranked va a -1 para que quede último.
export function rankScore(entry) {
  if (!entry || !entry.tier) return -1;
  const tierIdx = TIERS.indexOf(entry.tier.toUpperCase());
  if (tierIdx < 0) return -1;
  const divIdx = DIVISIONS[entry.rank] ?? 0;
  return tierIdx * 400 + divIdx * 100 + (entry.leaguePoints ?? 0);
}

// Devuelve "Esmeralda II · 45 LP" o "Sin clasificar".
export function rankLabel(entry) {
  if (!entry || !entry.tier) return 'Sin clasificar';
  const tier = TIER_ES[entry.tier.toUpperCase()] ?? entry.tier;
  const apex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(entry.tier.toUpperCase());
  const div = apex ? '' : ` ${entry.rank}`;
  return `${tier}${div} · ${entry.leaguePoints ?? 0} LP`;
}

export function tierKey(entry) {
  return entry?.tier ? entry.tier.toUpperCase() : 'UNRANKED';
}

// Parsea "Nombre#TAG"; null si no tiene ese formato.
export function parseRiotId(input) {
  const raw = String(input ?? '').trim();
  const hash = raw.lastIndexOf('#');
  if (hash <= 0 || hash === raw.length - 1) return null;
  const gameName = raw.slice(0, hash).trim();
  const tagLine = raw.slice(hash + 1).trim();
  if (!gameName || !tagLine || tagLine.length > 5) return null;
  return { gameName, tagLine };
}
