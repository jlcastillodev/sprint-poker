import { createServer } from 'node:http';
import next from 'next';
import { handleApiRequest } from './lib/http-api';
import { startSweeper } from './lib/session-store';
import { attachWebSocketServer } from './lib/ws-server';

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT ?? 3000);

const app = next({ dev });

void app.prepare().then(() => {
  const handleRequest = app.getRequestHandler();
  const handleUpgrade = app.getUpgradeHandler();

  const server = createServer((req, res) => {
    // Session creation lives here, outside Next.js, so the HTTP API and the
    // WebSocket handler are guaranteed to share the same in-memory store instance.
    if (handleApiRequest(req, res)) {
      return;
    }
    void handleRequest(req, res);
  });

  attachWebSocketServer(server, {
    path: '/ws',
    // Everything else (e.g. Next.js HMR in dev) goes back to Next.
    fallback: (req, socket, head) => void handleUpgrade(req, socket, head),
  });
  startSweeper();

  server.listen(port, () => {
    console.log(`♠ Sprint Poker ready on http://localhost:${port}`);
  });
});
