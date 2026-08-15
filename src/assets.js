// Baja de Community Dragon los emblemas de rango y los iconos de perfil, y los cachea en disco.
import { createCanvas, loadImage, Path2D } from '@napi-rs/canvas';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { profileIconUrl } from './riot.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIR = join(ROOT, 'assets');
const CD =
  'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images';

const ALTO_CREST = 256; // a cuántos px de alto rasterizamos los crests vectoriales

const memo = new Map(); // nombre de archivo -> Image ya decodificada

function rutaDe(fileName) {
  return join(DIR, fileName);
}

function guardar(fileName, buf) {
  const path = rutaDe(fileName);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
}

async function desdeBuffer(fileName, buf) {
  let img = null;
  if (buf) {
    try {
      img = await loadImage(buf);
    } catch {
      img = null;
    }
  }
  memo.set(fileName, img);
  return img;
}

// Si ninguna URL responde devuelve null: el render dibuja un placeholder en vez de reventar.
async function image(fileName, urls) {
  if (memo.has(fileName)) return memo.get(fileName);

  const path = rutaDe(fileName);
  if (existsSync(path)) return desdeBuffer(fileName, readFileSync(path));

  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      guardar(fileName, buf);
      return desdeBuffer(fileName, buf);
    } catch {
      // probamos la siguiente URL
    }
  }
  return desdeBuffer(fileName, null);
}

// Recorta el borde transparente y devuelve el PNG resultante.
function recortar(src) {
  const probe = createCanvas(src.width, src.height);
  const pctx = probe.getContext('2d');
  pctx.drawImage(src, 0, 0);
  const { data } = pctx.getImageData(0, 0, src.width, src.height);

  let minX = src.width;
  let minY = src.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      if (data[(y * src.width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;

  const out = createCanvas(maxX - minX + 1, maxY - minY + 1);
  out.getContext('2d').drawImage(src, -minX, -minY);
  return out.toBuffer('image/png');
}

// Los emblemas vienen en lienzos 1280x720 casi vacíos: sin recortar quedan minúsculos.
async function trimmed(fileName, urls) {
  const trimName = join('trim', fileName.replace(/[\\/]/g, '_'));
  if (memo.has(trimName)) return memo.get(trimName);
  if (existsSync(rutaDe(trimName))) return image(trimName, []);

  const src = await image(fileName, urls);
  if (!src) return desdeBuffer(trimName, null);

  const buf = recortar(src);
  if (!buf) {
    memo.set(trimName, src);
    return src;
  }
  guardar(trimName, buf);
  return desdeBuffer(trimName, buf);
}

// Los mini-crests son un único <path> con fill sólido, así que alcanza con Path2D.
function parsearSvg(texto) {
  const vb = /viewBox="([-\d.\s]+)"/.exec(texto);
  if (!vb) return null;
  const [minX, minY, w, h] = vb[1].trim().split(/\s+/).map(Number);
  if (!(w > 0) || !(h > 0)) return null;

  const paths = [...texto.matchAll(/<path\b[^>]*>/g)]
    .map((m) => ({
      d: /\sd="([^"]+)"/.exec(m[0])?.[1],
      fill: /\sfill="([^"]+)"/.exec(m[0])?.[1] ?? '#ffffff',
      evenodd: /fill-rule="evenodd"/.test(m[0]),
    }))
    .filter((p) => p.d && p.fill !== 'none');

  return paths.length ? { minX, minY, w, h, paths } : null;
}

async function rasterizarSvg(url) {
  const res = await fetch(url);
  if (!res.ok) return null;
  const parsed = parsearSvg(await res.text());
  if (!parsed) return null;

  const escala = ALTO_CREST / parsed.h;
  const canvas = createCanvas(Math.max(1, Math.round(parsed.w * escala)), ALTO_CREST);
  const ctx = canvas.getContext('2d');
  ctx.scale(escala, escala);
  ctx.translate(-parsed.minX, -parsed.minY);
  for (const p of parsed.paths) {
    ctx.fillStyle = p.fill;
    ctx.fill(new Path2D(p.d), p.evenodd ? 'evenodd' : 'nonzero');
  }
  return recortar(await loadImage(canvas.toBuffer('image/png')));
}

async function desdeSvg(fileName, url) {
  if (memo.has(fileName)) return memo.get(fileName);
  if (existsSync(rutaDe(fileName))) return image(fileName, []);

  let buf = null;
  try {
    buf = await rasterizarSvg(url);
  } catch {
    buf = null;
  }
  if (!buf) return null;

  guardar(fileName, buf);
  return desdeBuffer(fileName, buf);
}

// Emblema grande del podio. Unranked no tiene, así que cae al crest chico.
export function emblem(tierKey) {
  const t = tierKey.toLowerCase();
  if (t === 'unranked') return crest(tierKey);
  return trimmed(`emblem-${t}.png`, [`${CD}/ranked-emblem/emblem-${t}.png`]);
}

// Crest de las filas: siempre del SVG, para que los 10 tiers tengan el mismo estilo.
// (En PNG falta el de esmeralda, y el emblema grande como reemplazo cantaba muchísimo.)
export async function crest(tierKey) {
  const t = tierKey.toLowerCase();
  const svg = await desdeSvg(`crest-${t}.png`, `${CD}/ranked-mini-crests/${t}.svg`);
  return svg ?? trimmed(`crest-png-${t}.png`, [`${CD}/ranked-mini-crests/${t}.png`]);
}

export async function profileIcon(iconId) {
  const id = iconId ?? 29;
  return image(join('icons', `${id}.png`), [await profileIconUrl(id)]);
}

// Precarga en paralelo todo lo que la imagen va a necesitar.
export async function preload(tierKeys, iconIds) {
  await Promise.all([
    ...[...new Set(tierKeys)].flatMap((t) => [emblem(t), crest(t)]),
    ...[...new Set(iconIds)].map((i) => profileIcon(i)),
  ]);
}
