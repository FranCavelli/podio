// Un JSON con los jugadores y la config, separado por servidor de Discord.
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FILE = join(ROOT, 'data', 'jugadores.json');

function load() {
  if (!existsSync(FILE)) return {};
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

let db = load();

function save() {
  mkdirSync(dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  renameSync(tmp, FILE);
}

function guild(guildId) {
  db[guildId] ??= { players: [] };
  return db[guildId];
}

export function listPlayers(guildId) {
  return guild(guildId).players;
}

// Config del podio diario de un servidor.
export function getConfig(guildId) {
  const g = guild(guildId);
  g.config ??= {};
  return g.config;
}

export function setConfig(guildId, patch) {
  Object.assign(getConfig(guildId), patch);
  save();
}

// Servidores con el podio diario activado.
export function guildsConDiario() {
  return Object.entries(db)
    .filter(([, g]) => g.config?.diarioCanal)
    .map(([guildId, g]) => ({ guildId, config: g.config, players: g.players ?? [] }));
}

// Devuelve 'ok' o 'duplicado'; la identidad real es el puuid, no el nombre.
export function addPlayer(guildId, player) {
  const players = guild(guildId).players;
  if (players.some((p) => p.puuid === player.puuid)) return 'duplicado';
  players.push(player);
  save();
  return 'ok';
}

// Borra por Riot ID completo, o solo por nombre si no es ambiguo.
export function removePlayer(guildId, query) {
  const players = guild(guildId).players;
  const q = String(query ?? '').trim().toLowerCase();

  const full = (p) => `${p.gameName}#${p.tagLine}`.toLowerCase();
  let idx = players.findIndex((p) => full(p) === q);

  if (idx < 0) {
    const matches = players.filter((p) => p.gameName.toLowerCase() === q);
    if (matches.length > 1) return { ambiguo: matches };
    if (matches.length === 1) idx = players.indexOf(matches[0]);
  }

  if (idx < 0) return null;
  const [removed] = players.splice(idx, 1);
  save();
  return { removed };
}

// Cachea icono y nivel para no depender de la API al renderizar.
export function updatePlayerMeta(guildId, puuid, meta) {
  const player = guild(guildId).players.find((p) => p.puuid === puuid);
  if (!player) return;
  Object.assign(player, meta);
  save();
}
