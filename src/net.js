// Network 2P Multiplayer Manager
// Primary transport: Cloudflare Workers WebSocket Room Relay (works across internet NATs & firewalls)
// Fallback transport: PeerJS WebRTC (used automatically until RELAY_URL is set)

// Paste your deployed Cloudflare Worker URL here (e.g. 'https://xc-sky-race-3d-relay.yourname.workers.dev')
const RELAY_URL = '';

const ROOM_PREFIX = 'hangglide-3d-';
const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

function resolveRelayWsBase() {
  let raw = RELAY_URL;
  try {
    const param = new URLSearchParams(window.location.search).get('relay');
    if (param) raw = param;
  } catch {
    // Ignore
  }
  raw = String(raw || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  if (raw.startsWith('https://')) return `wss://${raw.slice(8)}`;
  if (raw.startsWith('http://')) return `ws://${raw.slice(7)}`;
  if (raw.startsWith('wss://') || raw.startsWith('ws://')) return raw;
  return `wss://${raw}`;
}

export class NetManager {
  constructor() {
    this.ws = null;
    this.matched = false;
    this.keepaliveId = null;
    this.connectTimerId = null;
    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' | 'guest'
    this.roomCode = '';
    this.onStatus = () => {};
    this.onConnected = () => {};
    this.onMessage = () => {};
    this.onDisconnected = () => {};
  }

  isConnected() {
    if (this.ws) {
      return this.ws.readyState === WebSocket.OPEN && this.matched;
    }
    return Boolean(this.conn && this.conn.open);
  }

  generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 4; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  clearTimers() {
    if (this.keepaliveId) {
      clearInterval(this.keepaliveId);
      this.keepaliveId = null;
    }
    if (this.connectTimerId) {
      clearTimeout(this.connectTimerId);
      this.connectTimerId = null;
    }
  }

  cleanup() {
    this.clearTimers();
    if (this.ws) {
      const oldWs = this.ws;
      this.ws = null;
      try {
        oldWs.onopen = oldWs.onmessage = oldWs.onclose = oldWs.onerror = null;
        oldWs.close(1000, 'Client cleanup');
      } catch {
        // Ignore
      }
    }
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // Ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore
      }
      this.peer = null;
    }
    this.matched = false;
    this.role = null;
    this.roomCode = '';
  }

  hostGame() {
    this.cleanup();
    this.role = 'host';
    this.roomCode = this.generateCode();

    const relayBase = resolveRelayWsBase();
    if (relayBase) {
      this.connectRelay(relayBase, this.roomCode, 'host');
      return;
    }

    // Fallback: PeerJS WebRTC
    if (typeof window.Peer === 'undefined') {
      this.onStatus('PEERJS UNAVAILABLE (OFFLINE?)', true);
      return;
    }

    this.onStatus(`CREATING ROOM ${this.roomCode}...`);
    this.peer = new window.Peer(`${ROOM_PREFIX}${this.roomCode}`, PEER_CONFIG);

    this.peer.on('open', () => {
      this.onStatus(`ROOM CODE: ${this.roomCode} — WAITING FOR P2...`);
    });

    this.peer.on('connection', (conn) => {
      if (this.conn) {
        conn.close();
        return;
      }
      this.setupPeerConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.onStatus(`NET ERROR: ${err.type || 'FAILED'}`, true);
    });
  }

  joinGame(rawCode) {
    this.cleanup();
    const code = String(rawCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    if (code.length !== 4) {
      this.onStatus('ENTER A 4-CHAR ROOM CODE', true);
      return;
    }

    this.role = 'guest';
    this.roomCode = code;

    const relayBase = resolveRelayWsBase();
    if (relayBase) {
      this.connectRelay(relayBase, code, 'guest');
      return;
    }

    // Fallback: PeerJS WebRTC
    if (typeof window.Peer === 'undefined') {
      this.onStatus('PEERJS UNAVAILABLE (OFFLINE?)', true);
      return;
    }

    this.onStatus(`CONNECTING TO ${code}...`);
    this.peer = new window.Peer(PEER_CONFIG);

    this.connectTimerId = setTimeout(() => {
      if (!this.isConnected()) {
        this.onStatus('CONNECTION TIMED OUT (NAT / FIREWALL)', true);
      }
    }, 12000);

    this.peer.on('open', () => {
      const conn = this.peer.connect(`${ROOM_PREFIX}${code}`, { reliable: true });
      this.setupPeerConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.clearTimers();
      this.onStatus(`NET ERROR: ${err.type || 'ROOM NOT FOUND'}`, true);
    });
  }

  connectRelay(relayBase, code, role) {
    this.onStatus(role === 'host' ? `CREATING ROOM ${code}...` : `CONNECTING TO ${code}...`);

    let ws;
    try {
      ws = new WebSocket(`${relayBase}/room/${code}?role=${role}`);
    } catch {
      this.onStatus('RELAY CONNECTION FAILED', true);
      return;
    }

    this.ws = ws;
    let receivedError = false;

    this.connectTimerId = setTimeout(() => {
      if (this.ws === ws && ws.readyState !== WebSocket.OPEN) {
        this.cleanup();
        this.onStatus('RELAY TIMED OUT — CHECK CONNECTION', true);
      }
    }, 10000);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      if (this.connectTimerId) {
        clearTimeout(this.connectTimerId);
        this.connectTimerId = null;
      }
      // Keep socket alive through mobile proxies while waiting for P2
      this.keepaliveId = setInterval(() => {
        if (this.ws === ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send('{"t":"_ping"}');
          } catch {
            // Ignore
          }
        }
      }, 25000);
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === '_waiting') {
        this.onStatus(`ROOM CODE: ${this.roomCode} — WAITING FOR P2...`);
      } else if (msg.t === '_ready') {
        this.matched = true;
        this.onStatus(`CONNECTED TO ROOM ${this.roomCode}!`);
        this.onConnected(this.role);
      } else if (msg.t === '_error') {
        receivedError = true;
        const errMsg = msg.msg || 'CONNECTION REFUSED';
        this.cleanup();
        this.onStatus(errMsg, true);
      } else if (msg.t === '_peer_left') {
        const wasMatched = this.matched;
        this.cleanup();
        if (wasMatched) this.onDisconnected();
      } else {
        this.onMessage(msg);
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws || receivedError) return;
      this.onStatus('RELAY CONNECTION ERROR', true);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasMatched = this.matched;
      this.cleanup();
      if (wasMatched) {
        this.onDisconnected();
      } else if (!receivedError) {
        this.onStatus('DISCONNECTED FROM RELAY', true);
      }
    };
  }

  setupPeerConnection(conn) {
    this.conn = conn;
    conn.on('open', () => {
      this.clearTimers();
      this.onStatus(`CONNECTED TO ROOM ${this.roomCode}!`);
      this.onConnected(this.role);
    });

    conn.on('data', (data) => {
      this.onMessage(data);
    });

    conn.on('close', () => {
      this.conn = null;
      this.onDisconnected();
    });

    conn.on('error', () => {
      this.conn = null;
      this.onDisconnected();
    });
  }

  send(payload) {
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN && this.matched) {
        try {
          this.ws.send(JSON.stringify(payload));
        } catch {
          // Ignore transient send errors
        }
      }
      return;
    }
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(payload);
      } catch {
        // Ignore transient send errors
      }
    }
  }
}

export const netManager = new NetManager();
