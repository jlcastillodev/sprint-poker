import type { ServerMessage } from '../types';
import type { Transport, TransportEvents } from './transport';

export function createWebSocketTransport(events: TransportEvents): Transport {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${protocol}://${window.location.host}/ws`);
  let closedByUs = false;

  ws.onopen = () => events.open();
  ws.onmessage = (event: MessageEvent<string>) => {
    try {
      events.message(JSON.parse(event.data) as ServerMessage);
    } catch {
      // Ignore anything that isn't valid JSON from the server.
    }
  };
  ws.onclose = () => {
    if (!closedByUs) {
      events.close('lost');
    }
  };

  return {
    send(message) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
      }
    },
    close() {
      closedByUs = true;
      ws.close();
    },
  };
}
