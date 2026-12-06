export function createMonitorState(maxEvents = 40) {
  return {
    stats: null, topics: [], conversations: [], conversationPagination: null,
    selectedConversationId: null, selectedConversation: null, messages: [], messagePagination: null,
    recentEvents: [], seenEventIds: new Set(), eventIdOrder: [], maxEvents, maxSeenEventIds: Math.max(100, maxEvents * 25),
    lastUpdated: null, restAvailable: false, restFailed: false, stale: false,
    wsStatus: 'connecting', listQuery: { tema_id: '', desde: '', hasta: '' },
    localSearch: '', listGeneration: 0, messageGeneration: 0,
  };
}

export function acceptEvent(state, event) {
  if (!event || !['conversation.created', 'message.created', 'message.completed'].includes(event.type) || typeof event.event_id !== 'string' || !event.event_id) return false;
  if (state.seenEventIds.has(event.event_id)) return false;
  state.seenEventIds.add(event.event_id);
  state.eventIdOrder.push(event.event_id);
  state.recentEvents.unshift({ event_id: event.event_id, type: event.type, timestamp: event.timestamp, conversation_id: event.conversation_id });
  if (state.recentEvents.length > state.maxEvents) {
    const removed = state.recentEvents.pop();
  }
  while (state.eventIdOrder.length > state.maxSeenEventIds) state.seenEventIds.delete(state.eventIdOrder.shift());
  return true;
}

export function nextReconnectDelay(attempt, { base = 1000, max = 30000, random = Math.random } = {}) {
  const exponent = Math.min(Math.max(0, attempt), 10);
  const ceiling = Math.min(max, base * (2 ** exponent));
  return Math.max(0, Math.floor(ceiling * (0.75 + random() * 0.5)));
}

export function conversationPageQuery(state, query = state.listQuery, pageSize = 20) {
  const p = state.conversationPagination || {};
  return { ...query, limite: pageSize, cursor_actualizada_en: p.siguiente_cursor_actualizada_en || undefined, cursor_id: p.siguiente_cursor_id || undefined };
}

export function messagePageQuery(state, pageSize = 50, { reset = false } = {}) {
  if (reset) return { limite: pageSize };
  const p = state.messagePagination || {};
  return { limite: pageSize, cursor_creado_en: p.siguiente_cursor_creado_en || undefined, cursor_id: p.siguiente_cursor_id || undefined };
}

export function localConversationSearch(conversations, search) {
  const needle = String(search || '').trim().toLocaleLowerCase('es-MX');
  if (!needle) return conversations;
  return conversations.filter((item) => `${item.titulo || ''} ${item.tema || ''}`.toLocaleLowerCase('es-MX').includes(needle));
}

export function clearConversationFilters(state) {
  state.listQuery = { tema_id: '', desde: '', hasta: '' };
  state.localSearch = '';
  return state.listQuery;
}

export function isCurrentGeneration(state, kind, generation, selectedId = undefined) {
  const key = kind === 'messages' ? 'messageGeneration' : 'listGeneration';
  if (state[key] !== generation) return false;
  return selectedId === undefined || state.selectedConversationId === selectedId;
}

export function markRefreshFailure(state) {
  state.restAvailable = false;
  state.restFailed = true;
  state.stale = Boolean(state.stats || state.topics?.length || state.conversations?.length || state.messages?.length);
  return state;
}

export function createDebouncedTask(callback, delay, timers = globalThis) {
  let timer = null;
  return Object.freeze({
    schedule() { if (timer !== null) timers.clearTimeout(timer); timer = timers.setTimeout(() => { timer = null; callback(); }, delay); },
    cancel() { if (timer !== null) timers.clearTimeout(timer); timer = null; },
    get pending() { return timer !== null; },
  });
}
