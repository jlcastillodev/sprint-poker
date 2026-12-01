/**
 * How clients talk to each other, fixed at build time:
 * - "server": a Node.js process (server.ts) hosts every room over WebSocket.
 * - "p2p":    the Scrum Master's browser hosts the room over WebRTC (PeerJS),
 *             so the app is plain static files (GitHub Pages).
 */
export const TRANSPORT: 'server' | 'p2p' = process.env.NEXT_PUBLIC_TRANSPORT === 'p2p' ? 'p2p' : 'server';

/** Prefix for PeerJS ids so rooms don't clash with other apps on the shared broker. */
export const PEER_ID_PREFIX = 'sprint-poker-';

/**
 * Optional self-hosted PeerJS signaling server (https://github.com/peers/peerjs-server).
 * Defaults to the free public PeerJS cloud broker.
 */
export function peerOptions(): { host?: string; port?: number; path?: string; secure?: boolean; debug: 0 } {
  const host = process.env.NEXT_PUBLIC_PEERJS_HOST;
  if (!host) {
    return { debug: 0 };
  }
  return {
    host,
    port: Number(process.env.NEXT_PUBLIC_PEERJS_PORT ?? 443),
    path: process.env.NEXT_PUBLIC_PEERJS_PATH ?? '/',
    secure: process.env.NEXT_PUBLIC_PEERJS_SECURE !== 'false',
    debug: 0,
  };
}
