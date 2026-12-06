import { CONFIG } from './config.js';
import { nextReconnectDelay } from './state.js';

export function createMonitorSocket({ url = CONFIG.websocketUrl, WebSocketImpl = WebSocket, onStatus = () => {}, onEvent = () => {}, timers = globalThis, random = Math.random } = {}) {
  let socket = null;
  let retryTimer = null;
  let attempts = 0;
  let stopped = false;

  function scheduleReconnect() {
    if (stopped || retryTimer !== null) return;
    onStatus('reconnecting');
    retryTimer = timers.setTimeout(() => { retryTimer = null; connect(); }, nextReconnectDelay(attempts++, { base: CONFIG.reconnectBaseMs, max: CONFIG.reconnectMaxMs, random }));
  }

  function connect() {
    if (stopped || socket && (socket.readyState === WebSocketImpl.CONNECTING || socket.readyState === WebSocketImpl.OPEN)) return;
    onStatus('connecting');
    try { socket = new WebSocketImpl(url); }
    catch { socket = null; scheduleReconnect(); return; }
    const current = socket;
    current.addEventListener('open', () => { if (socket !== current) return; attempts = 0; onStatus('connected'); });
    current.addEventListener('message', (message) => {
      if (socket !== current || typeof message.data !== 'string') return;
      try { onEvent(JSON.parse(message.data)); } catch { /* ignora mensajes que no sean JSON */ }
    });
    current.addEventListener('error', () => { if (socket === current) onStatus('reconnecting'); });
    current.addEventListener('close', () => { if (socket !== current) return; socket = null; if (!stopped) scheduleReconnect(); });
  }

  connect();
  return Object.freeze({
    reconnect(force = false) {
      if (stopped) return;
      if (retryTimer !== null) timers.clearTimeout(retryTimer);
      retryTimer = null;
      if (force && socket) { const old = socket; socket = null; try { old.close(); } catch { /* reconnect below */ } }
      if (!socket || socket.readyState >= WebSocketImpl.CLOSING) { socket = null; connect(); }
    },
    close() { stopped = true; if (retryTimer !== null) timers.clearTimeout(retryTimer); retryTimer = null; if (socket) socket.close(); socket = null; onStatus('disconnected'); },
    get socket() { return socket; },
  });
}
