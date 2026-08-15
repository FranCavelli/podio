// Candado de instancia única por puerto local: se libera solo al morir el proceso, sin .lock fantasma.
import { createServer } from 'node:net';

const PUERTO = Number(process.env.PUERTO_CANDADO ?? 45671);

// Resuelve si somos la única instancia; rechaza si ya hay otra corriendo.
export function tomarCandado() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') reject(new Error('YA_CORRIENDO'));
      else resolve(null); // cualquier otro problema no debería frenar al bot
    });
    server.once('listening', () => {
      server.unref(); // que no mantenga vivo el proceso por sí mismo
      resolve(server);
    });
    server.listen(PUERTO, '127.0.0.1');
  });
}
