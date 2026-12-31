// XC Sky Race 3D — Cloudflare Workers + Durable Objects WebSocket Room Relay
// Uses the WebSocket Hibernation API + SQLite Durable Objects (100% Workers Free Plan compatible).

import { DurableObject } from 'cloudflare:workers';

const CODE_RE = /^[A-Z0-9]{4}$/;
const MAX_MESSAGE_BYTES = 65536; // 64 KB cap (ample for init packets; blocks oversized floods)
const ALLOWED_ORIGINS = new Set([
  'https://hangglide3d.jameskeller.ca',
  'https://j7892.github.io',
]);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

export class GameRoom extends DurableObject {
  async fetch(request) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const role = url.searchParams.get('role') === 'guest' ? 'guest' : 'host';
    const existing = this.ctx.getWebSockets();
    const hasHost = this.ctx.getWebSockets('host').length > 0;
    const hasGuest = this.ctx.getWebSockets('guest').length > 0;

    if (role === 'host') {
      if (hasHost && hasGuest) {
        // Don't let another client hijack/reset a live 2-player match
        const [client, server] = Object.values(new WebSocketPair());
        server.accept();
        server.send(JSON.stringify({ t: '_error', msg: 'ROOM IN USE' }));
        server.close(4009, 'Room in use');
        return new Response(null, { status: 101, webSocket: client });
      }
      // Clear any stale waiting host socket if recreating this room code
      for (const ws of existing) {
        try {
          ws.close(1000, 'Room reset');
        } catch {
          // Ignore already-closed sockets
        }
      }
    } else {
      if (!hasHost) {
        const [client, server] = Object.values(new WebSocketPair());
        server.accept();
        server.send(JSON.stringify({ t: '_error', msg: 'ROOM NOT FOUND' }));
        server.close(4004, 'Room not found');
        return new Response(null, { status: 101, webSocket: client });
      }
      if (hasGuest) {
        const [client, server] = Object.values(new WebSocketPair());
        server.accept();
        server.send(JSON.stringify({ t: '_error', msg: 'ROOM FULL' }));
        server.close(4009, 'Room full');
        return new Response(null, { status: 101, webSocket: client });
      }
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [role]);

    if (role === 'host') {
      server.send(JSON.stringify({ t: '_waiting' }));
    } else {
      const readyMsg = JSON.stringify({ t: '_ready' });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(readyMsg);
        } catch {
          // Ignore transient send errors
        }
      }
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    // Only accept reasonably sized UTF-8 text frames
    if (typeof message !== 'string') {
      try {
        ws.close(1003, 'Text messages only');
      } catch {
        // Ignore
      }
      return;
    }
    if (message.length > MAX_MESSAGE_BYTES) {
      try {
        ws.close(1009, 'Message too large');
      } catch {
        // Ignore
      }
      return;
    }

    // Keepalive ping from client (no need to broadcast)
    if (message === '{"t":"_ping"}') return;

    // Relay game payload directly to the other player in the room
    for (const peer of this.ctx.getWebSockets()) {
      if (peer !== ws) {
        try {
          peer.send(message);
        } catch {
          // Ignore transient send errors
        }
      }
    }
  }

  webSocketClose(ws) {
    this.notifyPeerLeft(ws);
  }

  webSocketError(ws) {
    this.notifyPeerLeft(ws);
  }

  notifyPeerLeft(ws) {
    const leftMsg = JSON.stringify({ t: '_peer_left' });
    for (const peer of this.ctx.getWebSockets()) {
      if (peer !== ws) {
        try {
          peer.send(leftMsg);
          peer.close(1000, 'Opponent disconnected');
        } catch {
          // Ignore
        }
      }
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'xc-sky-race-3d-relay' }), {
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': '*',
        },
      });
    }

    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{4})$/);
    if (!match) {
      return new Response('Not found', { status: 404 });
    }

    const code = match[1].toUpperCase();
    if (!CODE_RE.test(code)) {
      return new Response('Invalid room code', { status: 400 });
    }

    const origin = request.headers.get('Origin') || '';
    if (!isAllowedOrigin(origin)) {
      return new Response('Forbidden origin', { status: 403 });
    }

    const id = env.GAME_ROOMS.idFromName(code);
    const stub = env.GAME_ROOMS.get(id);
    return stub.fetch(request);
  },
};
