import { CONFIG } from './config.js';

export class MonitorApiError extends Error {
  constructor(status, code = 'REQUEST_FAILED', message = 'No se pudo consultar el servicio.') {
    super(message);
    this.name = 'MonitorApiError';
    this.status = status;
    this.code = code;
  }
}

function validateEnvelope(data, collection) {
  if (!data || typeof data !== 'object' || !Array.isArray(data[collection])) {
    throw new MonitorApiError(0, 'INVALID_RESPONSE', 'La respuesta del servicio no tiene el formato esperado.');
  }
  return data;
}

export function createMonitorApi({ baseUrl = CONFIG.httpBaseUrl, fetchImpl = fetch, timeoutMs = CONFIG.requestTimeoutMs } = {}) {
  async function get(path, { query, signal } = {}) {
    const url = new URL(`${baseUrl.replace(/\/$/, '')}${path}`);
    for (const [key, value] of Object.entries(query || {})) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    }
    const controller = new AbortController();
    const relayAbort = () => controller.abort(signal?.reason);
    if (signal?.aborted) relayAbort();
    else signal?.addEventListener('abort', relayAbort, { once: true });
    const timeout = setTimeout(() => controller.abort(new DOMException('Tiempo agotado', 'TimeoutError')), timeoutMs);
    try {
      const response = await fetchImpl(url.toString(), { method: 'GET', headers: { accept: 'application/json' }, signal: controller.signal, credentials: 'omit', cache: 'no-store' });
      let data;
      try { data = await response.json(); } catch { throw new MonitorApiError(response.status, 'INVALID_JSON', 'El servicio devolvió una respuesta no válida.'); }
      if (!response.ok) {
        const safe = data?.error?.message;
        const message = typeof safe === 'string' ? safe : response.status === 429 ? 'El servicio está limitando temporalmente las solicitudes.' : response.status >= 500 ? 'El servicio no está disponible temporalmente.' : 'No se pudo completar la consulta.';
        throw new MonitorApiError(response.status, data?.error?.code || 'HTTP_ERROR', message);
      }
      return data;
    } catch (error) {
      if (error instanceof MonitorApiError) throw error;
      if (controller.signal.aborted) throw new MonitorApiError(0, 'ABORTED_OR_TIMEOUT', 'La solicitud se canceló o excedió el tiempo permitido.');
      throw new MonitorApiError(0, 'NETWORK_ERROR', 'No hay conexión con el servicio de datos.');
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', relayAbort);
    }
  }

  return Object.freeze({
    async getStats(options = {}) {
      const data = await get('/monitor/stats', options);
      for (const key of ['total_conversaciones', 'total_mensajes', 'total_preguntas', 'total_respuestas']) {
        if (!Number.isFinite(Number(data?.[key]))) throw new MonitorApiError(0, 'INVALID_RESPONSE', 'Las estadísticas no tienen el formato esperado.');
      }
      if (!Array.isArray(data.actividad_diaria)) throw new MonitorApiError(0, 'INVALID_RESPONSE', 'La actividad diaria no tiene el formato esperado.');
      return data;
    },
    async getTopics(options = {}) { return validateEnvelope(await get('/monitor/topics', options), 'temas').temas; },
    async getConversations({ tema_id, desde, hasta, limite = CONFIG.pageSize, cursor_actualizada_en, cursor_id, signal } = {}) {
      const data = validateEnvelope(await get('/monitor/conversations', { query: { tema_id, desde, hasta, limite, cursor_actualizada_en, cursor_id }, signal }), 'conversaciones');
      if (!data.paginacion || typeof data.paginacion !== 'object') throw new MonitorApiError(0, 'INVALID_RESPONSE', 'La paginación de conversaciones no tiene el formato esperado.');
      return data;
    },
    async getMessages(conversationId, { cursor_creado_en, cursor_id, limite = CONFIG.messagePageSize, signal } = {}) {
      const path = `/monitor/conversations/${encodeURIComponent(conversationId)}/messages`;
      const data = validateEnvelope(await get(path, { query: { limite, cursor_creado_en, cursor_id }, signal }), 'mensajes');
      if (!data.paginacion || typeof data.paginacion !== 'object') throw new MonitorApiError(0, 'INVALID_RESPONSE', 'La paginación del historial no tiene el formato esperado.');
      return data;
    },
  });
}
