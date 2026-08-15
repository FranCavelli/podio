// Copia la consola a data/bot.log con appendFileSync, que no toma el archivo en exclusiva como un redirect ">>".
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIR = join(ROOT, 'data');
const FILE = join(DIR, 'bot.log');

mkdirSync(DIR, { recursive: true });

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function escribir(nivel, args) {
  const texto = args
    .map((a) => (typeof a === 'string' ? a : (a?.stack ?? JSON.stringify(a))))
    .join(' ');
  try {
    appendFileSync(FILE, `[${stamp()}] ${nivel}${texto}\n`, 'utf8');
  } catch {
    // si el log falla, el bot sigue igual
  }
}

const origLog = console.log.bind(console);
const origErr = console.error.bind(console);

console.log = (...args) => {
  origLog(...args);
  escribir('', args);
};

console.error = (...args) => {
  origErr(...args);
  escribir('ERROR: ', args);
};

process.on('uncaughtException', (err) => {
  console.error('Excepción no atrapada:', err);
  process.exit(1);
});

process.on('unhandledRejection', (err) => {
  console.error('Promesa rechazada sin atrapar:', err);
});
