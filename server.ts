import { createServer } from 'node:http';
import { parse } from 'node:url';
import next from 'next';
import { WebSocketServer } from 'ws';
import { createSession } from './lib/session-store';
import { handleConnection } from './lib/ws-handler';
import type { VotingMode } from './lib/types';

const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT ?? 3000);

const app = next({ dev });
const handleRequest = app.getRequestHandler();
const handleUpgrade = app.getUpgradeHandler();

void app.prepare().then(() => {
  const server = createServer((req, res) => {
    const url = parse(req.url ?? '/', true);

    // Session creation lives here, outside Next.js, so the HTTP API and the
    // WebSocket handler are guaranteed to share the same in-memory store instance.
    if (req.method === 'POST' && url.pathname === '/api/session') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        let votingMode: VotingMode = 'fibonacci';
        try {
          const parsed = JSON.parse(body || '{}') as { votingMode?: unknown };
          if (parsed.votingMode === 'tshirt') {
            votingMode = 'tshirt';
          }
        } catch {
          // Malformed body just falls back to the default mode.
        }
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(createSession(votingMode)));
      });
      return;
    }

    void handleRequest(req, res, url);
  });

  const wss = new WebSocketServer({ noServer: true });
  wss.on('connection', handleConnection);

  server.on('upgrade', (req, socket, head) => {
    const { pathname } = parse(req.url ?? '/');
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
    } else {
      // Everything else (e.g. Next.js HMR in dev) goes back to Next.
      void handleUpgrade(req, socket, head);
    }
  });

  server.listen(port, () => {
    console.log(`♠ Sprint Poker ready on http://localhost:${port}`);
  });
});
