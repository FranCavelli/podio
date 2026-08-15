// Dibuja el podio como PNG: escalones para el top 3 y tabla completa abajo.
import { createCanvas } from '@napi-rs/canvas';
import { crest, emblem, preload, profileIcon } from './assets.js';
import { QUEUES, TIER_COLOR, rankLabel, tierKey } from './lol.js';
import { haceCuanto } from './ranking.js';

const W = 1420;
const PAD = 30;
const CONTENT = W - PAD * 2; // 1360

const HEADER_H = 116;
const PODIUM_H = 392;
const THEAD_H = 40;
const ROW_H = 58;
const FOOTER_H = 46;

const FONT = '"Segoe UI", "Noto Sans", Arial, sans-serif';
const f = (size, weight = '') => `${weight} ${size}px ${FONT}`.trim();

const COL = {
  pos: { x: 0, w: 50 },
  icon: { x: 50, w: 52 },
  name: { x: 110, w: 300 },
  solo: { x: 420, w: 215 },
  flex: { x: 640, w: 215 },
  vd: { x: 860, w: 170 },
  lsolo: { x: 1030, w: 110 },
  lflex: { x: 1140, w: 100 },
  lany: { x: 1240, w: 120 },
};

const INK = '#e8edf5';
const INK_DIM = '#8a93a5';
const LINE = '#232c3d';
const MEDALS = ['#e8c15a', '#c3ccd8', '#c2803f']; // oro, plata, bronce

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Corta el texto con "…" para que entre en `max` px. */
function fit(ctx, text, max) {
  const s = String(text ?? '');
  if (ctx.measureText(s).width <= max) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(`${s.slice(0, mid)}…`).width <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${s.slice(0, lo)}…`;
}

// Centra usando la caja real de los glifos: con textBaseline 'middle' los dígitos quedan altos.
function centerText(ctx, text, cx, cy, size) {
  const m = ctx.measureText(text);
  const asc = m.actualBoundingBoxAscent || size * 0.72;
  const desc = m.actualBoundingBoxDescent || 0;
  const prevBaseline = ctx.textBaseline;
  const prevAlign = ctx.textAlign;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, cy + (asc - desc) / 2);
  ctx.textBaseline = prevBaseline;
  ctx.textAlign = prevAlign;
}

function drawCircularImage(ctx, img, x, y, size) {
  if (!img) {
    ctx.fillStyle = '#222c3c';
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(img, x, y, size, size);
  ctx.restore();
}

/** Dibuja la imagen conservando proporción dentro de una caja cuadrada. */
function drawContain(ctx, img, cx, cy, box) {
  if (!img) return;
  const scale = Math.min(box / img.width, box / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

function winrate(entry) {
  if (!entry) return null;
  const total = (entry.wins ?? 0) + (entry.losses ?? 0);
  if (!total) return null;
  return Math.round(((entry.wins ?? 0) / total) * 100);
}

function background(ctx, h) {
  const g = ctx.createLinearGradient(0, 0, W, h);
  g.addColorStop(0, '#080d14');
  g.addColorStop(0.55, '#0e1622');
  g.addColorStop(1, '#111a29');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, h);

  // Resplandor detrás del primer puesto.
  const glow = ctx.createRadialGradient(W / 2, HEADER_H + 130, 0, W / 2, HEADER_H + 130, 420);
  glow.addColorStop(0, 'rgba(200,163,74,0.16)');
  glow.addColorStop(1, 'rgba(200,163,74,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, HEADER_H - 120, W, PODIUM_H + 160);

  ctx.strokeStyle = '#2b3546';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, h - 2);
}

function drawHeader(ctx, { queueType, total, fecha }) {
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#c8a34a';
  ctx.font = f(15, 'bold');
  ctx.letterSpacing = '3px';
  ctx.fillText('LEAGUE OF LEGENDS · CLASIFICATORIA', PAD, 44);
  ctx.letterSpacing = '0px';

  ctx.fillStyle = INK;
  ctx.font = f(44, 'bold');
  ctx.fillText(`PODIO — ${QUEUES[queueType]}`, PAD, 90);

  ctx.fillStyle = INK_DIM;
  ctx.font = f(19);
  const txt = `${total} ${total === 1 ? 'jugador' : 'jugadores'} · ${fecha}`;
  ctx.textAlign = 'right';
  ctx.fillText(txt, W - PAD, 88);
  ctx.textAlign = 'left';

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, HEADER_H - 12);
  ctx.lineTo(W - PAD, HEADER_H - 12);
  ctx.stroke();
}

async function drawPodium(ctx, rows, y) {
  const top = rows.slice(0, 3);
  // Todos los escalones entran nombre + rango + V/D; lo que varía es cuánto sobresalen.
  const slots = [
    { row: top[1], place: 2, stand: 155, emb: 116 },
    { row: top[0], place: 1, stand: 190, emb: 142 },
    { row: top[2], place: 3, stand: 130, emb: 116 },
  ].filter((s) => s.row);

  const boxW = 268;
  const gap = 26;
  const totalW = slots.length * boxW + (slots.length - 1) * gap;
  let x = (W - totalW) / 2;
  const baseY = y + PODIUM_H - 22;

  for (const slot of slots) {
    const { row, place, stand, emb } = slot;
    const cx = x + boxW / 2;
    const tk = tierKey(row.entry);
    const color = TIER_COLOR[tk] ?? TIER_COLOR.UNRANKED;
    const medal = MEDALS[place - 1];

    // Escalón.
    const standTop = baseY - stand;
    const grad = ctx.createLinearGradient(0, standTop, 0, baseY);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(1, 'rgba(255,255,255,0.02)');
    ctx.fillStyle = grad;
    roundRect(ctx, x, standTop, boxW, stand, 10);
    ctx.fill();
    ctx.strokeStyle = medal;
    ctx.lineWidth = place === 1 ? 2.5 : 1.5;
    ctx.globalAlpha = place === 1 ? 0.95 : 0.6;
    roundRect(ctx, x, standTop, boxW, stand, 10);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Chapa con el puesto, en la esquina del escalón.
    const badgeR = place === 1 ? 19 : 17;
    const badgeSize = place === 1 ? 21 : 19;
    ctx.fillStyle = medal;
    ctx.beginPath();
    ctx.arc(x + 8, standTop + 8, badgeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b111a';
    ctx.font = f(badgeSize, 'bold');
    centerText(ctx, String(place), x + 8, standTop + 8, badgeSize);
    ctx.textAlign = 'center';

    // Emblema de rango, arriba del escalón.
    drawContain(ctx, await emblem(tk), cx, standTop - 32 - emb / 2, emb);

    // Icono de perfil montado sobre el borde del escalón.
    const iconSize = place === 1 ? 48 : 42;
    const iconY = standTop - iconSize / 2;
    drawCircularImage(ctx, await profileIcon(row.iconId), cx - iconSize / 2, iconY, iconSize);
    ctx.strokeStyle = medal;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, standTop, iconSize / 2, 0, Math.PI * 2);
    ctx.stroke();

    // Nombre.
    ctx.fillStyle = INK;
    ctx.font = f(place === 1 ? 28 : 25, 'bold');
    ctx.fillText(fit(ctx, row.player.gameName, boxW - 16), cx, standTop + 52);

    // Rango.
    ctx.fillStyle = color;
    ctx.font = f(place === 1 ? 22 : 20, 'bold');
    ctx.fillText(fit(ctx, rankLabel(row.entry), boxW - 16), cx, standTop + 80);

    // Victorias/derrotas.
    const wr = winrate(row.entry);
    if (row.entry) {
      ctx.fillStyle = INK_DIM;
      ctx.font = f(18);
      const vd = `${row.entry.wins ?? 0}V ${row.entry.losses ?? 0}D${wr != null ? ` · ${wr}%` : ''}`;
      ctx.fillText(vd, cx, standTop + 104);
    }

    ctx.textAlign = 'left';
    x += boxW + gap;
  }
}

function drawTableHead(ctx, y, queueType) {
  const hi = '#c8a34a';
  ctx.font = f(13, 'bold');
  ctx.letterSpacing = '1px';
  ctx.textBaseline = 'middle';

  const cell = (col, label, align = 'left', highlight = false) => {
    ctx.fillStyle = highlight ? hi : INK_DIM;
    ctx.textAlign = align;
    const cx = align === 'right' ? PAD + col.x + col.w : PAD + col.x;
    ctx.fillText(label, cx, y + THEAD_H / 2);
  };

  cell(COL.pos, '#');
  cell(COL.name, 'JUGADOR');
  cell(COL.solo, 'SOLO/DÚO', 'left', queueType === 'RANKED_SOLO_5x5');
  cell(COL.flex, 'FLEXIBLE', 'left', queueType === 'RANKED_FLEX_SR');
  cell(COL.vd, 'V / D · WR');
  cell(COL.lsolo, 'ÚLT. SOLOQ', 'right');
  cell(COL.lflex, 'ÚLT. FLEX', 'right');
  cell(COL.lany, 'ÚLT. PARTIDA', 'right');

  ctx.letterSpacing = '0px';
  ctx.textAlign = 'left';
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y + THEAD_H - 1);
  ctx.lineTo(W - PAD, y + THEAD_H - 1);
  ctx.stroke();
}

async function drawRow(ctx, row, y, queueType) {
  const isTop3 = row.pos <= 3;
  const medal = isTop3 ? MEDALS[row.pos - 1] : null;

  if (row.pos % 2 === 1) {
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    roundRect(ctx, PAD - 8, y + 3, CONTENT + 16, ROW_H - 6, 8);
    ctx.fill();
  }
  if (medal) {
    ctx.fillStyle = medal;
    roundRect(ctx, PAD - 8, y + 8, 3, ROW_H - 16, 2);
    ctx.fill();
  }

  const mid = y + ROW_H / 2;
  ctx.textBaseline = 'middle';

  // Puesto.
  const posSize = isTop3 ? 22 : 20;
  ctx.fillStyle = medal ?? INK_DIM;
  ctx.font = f(posSize, 'bold');
  centerText(ctx, String(row.pos), PAD + COL.pos.x + 24, mid, posSize);
  ctx.textAlign = 'left';

  // Icono.
  drawCircularImage(ctx, await profileIcon(row.iconId), PAD + COL.icon.x, mid - 20, 40);

  // Nombre + tag.
  ctx.fillStyle = INK;
  ctx.font = f(21, 'bold');
  const nameW = ctx.measureText(fit(ctx, row.player.gameName, COL.name.w - 60)).width;
  ctx.fillText(fit(ctx, row.player.gameName, COL.name.w - 60), PAD + COL.name.x, mid - 8);
  ctx.fillStyle = INK_DIM;
  ctx.font = f(15);
  ctx.fillText(`#${row.player.tagLine}`, PAD + COL.name.x + nameW + 7, mid - 7);
  ctx.font = f(14);
  ctx.fillStyle = '#666f80';
  const meta = [row.player.platform.toUpperCase(), row.level ? `nvl ${row.level}` : null]
    .filter(Boolean)
    .join(' · ');
  ctx.fillText(meta, PAD + COL.name.x, mid + 14);

  // Celda de rango (crest + texto), una por cola.
  const rankCell = async (col, entry, dim) => {
    const tk = tierKey(entry);
    ctx.globalAlpha = dim ? 0.55 : 1;
    drawContain(ctx, await crest(tk), PAD + col.x + 17, mid, 34);
    ctx.fillStyle = entry ? (TIER_COLOR[tk] ?? INK) : '#5a6070';
    ctx.font = f(18, entry ? 'bold' : '');
    ctx.fillText(fit(ctx, rankLabel(entry), col.w - 44), PAD + col.x + 40, mid);
    ctx.globalAlpha = 1;
  };

  const rankedQueueIsSolo = queueType !== 'RANKED_FLEX_SR';
  await rankCell(COL.solo, row.solo, !rankedQueueIsSolo);
  await rankCell(COL.flex, row.flex, rankedQueueIsSolo);

  // V/D + winrate de la cola del podio, todo en una sola línea corrida.
  const wr = winrate(row.entry);
  if (row.entry) {
    let x = PAD + COL.vd.x;
    ctx.font = f(18);
    ctx.fillStyle = INK;
    const vd = `${row.entry.wins ?? 0}V ${row.entry.losses ?? 0}D`;
    ctx.fillText(vd, x, mid);
    x += ctx.measureText(vd).width;
    if (wr != null) {
      ctx.fillStyle = '#5a6070';
      ctx.fillText(' · ', x, mid);
      x += ctx.measureText(' · ').width;
      ctx.fillStyle = wr >= 50 ? '#3fc17d' : '#d1554f';
      ctx.font = f(18, 'bold');
      ctx.fillText(`${wr}%`, x, mid);
    }
  } else {
    ctx.fillStyle = '#5a6070';
    ctx.font = f(18);
    ctx.fillText('—', PAD + COL.vd.x, mid);
  }

  // Hace cuánto jugó cada cosa.
  const ago = (col, ts, strong = false) => {
    const v = haceCuanto(ts);
    ctx.textAlign = 'right';
    ctx.fillStyle = v === '—' ? '#4d5464' : strong ? INK : INK_DIM;
    ctx.font = f(18, strong ? 'bold' : '');
    ctx.fillText(v, PAD + col.x + col.w, mid);
    ctx.textAlign = 'left';
  };
  ago(COL.lsolo, row.lastSolo);
  ago(COL.lflex, row.lastFlex);
  ago(COL.lany, row.lastAny, true);

  if (row.error) {
    ctx.fillStyle = '#d1554f';
    ctx.font = f(13);
    ctx.textAlign = 'right';
    ctx.fillText('error al consultar', W - PAD, mid + 18);
    ctx.textAlign = 'left';
  }
}

// Recibe las filas ya ordenadas de buildRanking() y devuelve el PNG.
export async function renderPodio(rows, { queueType }) {
  await preload(
    rows.flatMap((r) => [tierKey(r.solo), tierKey(r.flex)]),
    rows.map((r) => r.iconId),
  );

  const hasPodium = rows.length > 0;
  const podiumH = hasPodium ? PODIUM_H : 0;
  const height = HEADER_H + podiumH + THEAD_H + rows.length * ROW_H + FOOTER_H;

  const canvas = createCanvas(W, height);
  const ctx = canvas.getContext('2d');

  background(ctx, height);
  drawHeader(ctx, {
    queueType,
    total: rows.length,
    fecha: new Date().toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  });

  if (hasPodium) await drawPodium(ctx, rows, HEADER_H);

  const tableY = HEADER_H + podiumH;
  drawTableHead(ctx, tableY, queueType);

  for (let i = 0; i < rows.length; i++) {
    await drawRow(ctx, rows[i], tableY + THEAD_H + i * ROW_H, queueType);
  }

  ctx.fillStyle = '#555d6e';
  ctx.font = f(14);
  ctx.textBaseline = 'middle';
  ctx.fillText(
    'Ordenado por el elo de la cola resaltada. "Últ." = hace cuánto jugó la última partida de esa cola.',
    PAD,
    height - FOOTER_H / 2 - 4,
  );

  return canvas.encode('png');
}
