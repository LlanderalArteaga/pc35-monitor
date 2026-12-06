import { CONFIG } from './config.js';
import { createMonitorApi, MonitorApiError } from './api.js';
import { createMonitorState, acceptEvent, conversationPageQuery, messagePageQuery, isCurrentGeneration, markRefreshFailure, createDebouncedTask, clearConversationFilters } from './state.js';
import { createMonitorSocket } from './websocket.js';
import { renderAlert, renderConnection, renderConversationDetail, renderConversations, renderEvents, renderStats, renderTopics, renderTopicOptions } from './render.js';

const state = createMonitorState(CONFIG.maxRecentEvents);
const api = createMonitorApi();
const controllers = new Map();
let socketClient; let refreshTimer; let refreshInFlight = false; let pendingRefresh = false;
const eventRefresh = createDebouncedTask(() => refreshAll({ fromEvent: true }), CONFIG.eventRefreshDebounceMs);

function controllerFor(key) { controllers.get(key)?.abort(); const controller = new AbortController(); controllers.set(key, controller); return controller; }
function restStatus() { renderConnection(state.restAvailable ? 'online' : state.restFailed ? 'offline' : 'loading', state.wsStatus, state.stale); }
function setRestSuccess() { state.restAvailable = true; state.restFailed = false; state.stale = false; state.lastUpdated = new Date(); restStatus(); }
function showRestFailure(error) {
  markRefreshFailure(state); restStatus();
  let text = error?.message || 'No fue posible actualizar los datos.';
  if (error?.status === 429) text = 'La API está limitando solicitudes (HTTP 429). Se conservaron los últimos datos disponibles.';
  else if (error?.status >= 500) text = 'La API no está disponible temporalmente. Se conservaron los últimos datos disponibles.';
  renderAlert(text, 'warning');
}

async function loadStatsAndTopics() {
  const controller = controllerFor('overview');
  const outcomes = await Promise.allSettled([api.getStats({ signal: controller.signal }), api.getTopics({ signal: controller.signal })]);
  let succeeded = 0; let failure = null;
  if (outcomes[0].status === 'fulfilled') { state.stats = outcomes[0].value; renderStats(state.stats, state.lastUpdated); succeeded++; }
  else if (outcomes[0].reason?.code !== 'ABORTED_OR_TIMEOUT') failure ||= outcomes[0].reason;
  if (outcomes[1].status === 'fulfilled') { state.topics = outcomes[1].value; renderTopics(state.topics); renderTopicOptions(state.topics); succeeded++; }
  else if (outcomes[1].reason?.code !== 'ABORTED_OR_TIMEOUT') failure ||= outcomes[1].reason;
  if (failure) showRestFailure(failure);
  return succeeded === 2;
}

async function loadConversations({ reset = false } = {}) {
  if (reset) { state.listGeneration++; state.conversations = []; state.conversationPagination = null; renderConversations(state); }
  const generation = state.listGeneration; const ctrl = controllerFor('conversations');
  const query = reset ? { ...state.listQuery, limite: CONFIG.pageSize } : conversationPageQuery(state, state.listQuery, CONFIG.pageSize);
  try {
    const result = await api.getConversations({ ...query, signal: ctrl.signal });
    if (!isCurrentGeneration(state, 'conversations', generation) || ctrl.signal.aborted) return false;
    state.conversations = reset ? result.conversaciones : [...state.conversations, ...result.conversaciones.filter((item) => !state.conversations.some((old) => old.id === item.id))];
    state.conversationPagination = result.paginacion;
    if (state.selectedConversationId) { const updated = state.conversations.find((c) => c.id === state.selectedConversationId); if (updated) state.selectedConversation = updated; }
    renderConversations(state); renderConversationDetail(state); return true;
  } catch (error) { if (error.code !== 'ABORTED_OR_TIMEOUT') showRestFailure(error); return false; }
}

async function loadMessages({ reset = false } = {}) {
  const id = state.selectedConversationId; if (!id) return false;
  if (reset) state.messageGeneration++;
  const generation = state.messageGeneration; const ctrl = controllerFor('messages');
  try {
    const query = messagePageQuery(state, CONFIG.messagePageSize, { reset });
    const result = await api.getMessages(id, { ...query, signal: ctrl.signal });
    if (!isCurrentGeneration(state, 'messages', generation, id) || ctrl.signal.aborted) return false;
    const existing = new Set(state.messages.map((m) => String(m.id)));
    state.messages = reset ? result.mensajes : [...state.messages, ...result.mensajes.filter((m) => !existing.has(String(m.id)))];
    state.messagePagination = result.paginacion; renderConversationDetail(state); return true;
  } catch (error) { if (error.code !== 'ABORTED_OR_TIMEOUT') showRestFailure(error); return false; }
}

async function refreshAll({ fromEvent = false } = {}) {
  if (refreshInFlight) { pendingRefresh = true; return; }
  refreshInFlight = true;
  try {
    const checks = [await loadStatsAndTopics(), await loadConversations({ reset: true })];
    if (state.selectedConversationId) checks.push(await loadMessages({ reset: true }));
    if (checks.every(Boolean)) { setRestSuccess(); renderStats(state.stats, state.lastUpdated); renderAlert('', 'success'); }
    else if (!fromEvent && document.querySelector('#global-alert')?.hidden) renderAlert('No se pudo actualizar todo el Monitor; se conservan los últimos datos válidos.', 'warning');
  } finally {
    refreshInFlight = false;
    if (pendingRefresh) { pendingRefresh = false; refreshAll({ fromEvent: true }); }
  }
}

async function selectConversation(id) {
  const item = state.conversations.find((c) => c.id === id);
  if (!item || !id) return;
  state.selectedConversationId = id; state.selectedConversation = item; state.messages = []; state.messagePagination = null; state.messageGeneration++;
  controllers.get('messages')?.abort(); renderConversations(state); renderConversationDetail(state, { preserveScroll: false });
  if (await loadMessages({ reset: false })) setRestSuccess();
}

function scheduleEventRefresh() {
  eventRefresh.schedule();
}

function handleEvent(event) {
  if (!acceptEvent(state, event)) return;
  renderEvents(state.recentEvents);
  if (event.conversation_id && event.conversation_id === state.selectedConversationId) {
    // Mantiene la selección y el scroll; REST sigue siendo la fuente de verdad.
    scheduleEventRefresh();
  } else {
    scheduleEventRefresh();
  }
}

function bind() {
  document.querySelector('#refresh-button')?.addEventListener('click', () => refreshAll());
  document.querySelector('#apply-filters')?.addEventListener('click', async () => {
    state.listQuery = { tema_id: document.querySelector('#topic-filter').value, desde: document.querySelector('#date-from').value, hasta: document.querySelector('#date-to').value };
    state.localSearch = document.querySelector('#conversation-search').value; if (await loadConversations({ reset: true })) setRestSuccess();
  });
  document.querySelector('#clear-filters')?.addEventListener('click', async () => {
    clearConversationFilters(state);
    document.querySelector('#topic-filter').value = ''; document.querySelector('#date-from').value = ''; document.querySelector('#date-to').value = ''; document.querySelector('#conversation-search').value = '';
    document.querySelector('#search-scope').textContent = 'Las fechas Desde/Hasta se interpretan como fechas UTC, según el contrato de la API. La búsqueda se limita a las páginas cargadas; tema y fechas se filtran en el servidor.';
    if (await loadConversations({ reset: true })) setRestSuccess();
  });
  document.querySelector('#conversation-search')?.addEventListener('input', (event) => { state.localSearch = event.target.value; renderConversations(state); document.querySelector('#search-scope').textContent = state.localSearch ? 'Búsqueda local: solo examina las páginas cargadas; no consulta todo el servidor. Las fechas Desde/Hasta se interpretan en UTC.' : 'Las fechas Desde/Hasta se interpretan como fechas UTC, según el contrato de la API. La búsqueda se limita a las páginas cargadas; tema y fechas se filtran en el servidor.'; });
  document.querySelector('#load-more-conversations')?.addEventListener('click', async () => { if (await loadConversations()) setRestSuccess(); });
  document.addEventListener('monitor:select-conversation', (event) => selectConversation(event.detail.id));
  document.addEventListener('monitor:load-more-messages', async () => { if (await loadMessages()) setRestSuccess(); });
  for (const link of document.querySelectorAll('.nav-link')) link.addEventListener('click', () => setActiveNavigation(link.getAttribute('href')?.slice(1)));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (state.wsStatus !== 'connected') socketClient?.reconnect(true); refreshAll(); } });
  window.addEventListener('online', () => { socketClient?.reconnect(true); refreshAll(); });
  window.addEventListener('offline', () => { state.restAvailable = false; state.restFailed = true; state.stale = Boolean(state.stats || state.topics.length || state.conversations.length); state.wsStatus = 'disconnected'; restStatus(); renderAlert('Sin conexión de red. Se conservan los últimos datos válidos.', 'warning'); });
  window.addEventListener('beforeunload', cleanup, { once: true });
}

function setActiveNavigation(sectionId) {
  for (const link of document.querySelectorAll('.nav-link')) {
    const active = link.getAttribute('href') === `#${sectionId}`;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current');
  }
}

function observeNavigation() {
  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visible) setActiveNavigation(visible.target.id);
  }, { rootMargin: '-12% 0px -68% 0px', threshold: [0, .2, .5] });
  for (const section of ['resumen', 'conversaciones', 'actividad']) { const node = document.getElementById(section); if (node) observer.observe(node); }
  return observer;
}

function cleanup() {
  clearInterval(refreshTimer); eventRefresh.cancel(); navigationObserver?.disconnect(); for (const c of controllers.values()) c.abort(); controllers.clear(); socketClient?.close();
}

bind();
const navigationObserver = observeNavigation();
renderConnection('loading', 'connecting', false);
renderStats(null, null); renderConversations(state); renderEvents(state.recentEvents);
let hasOpenedSocket = false;
socketClient = createMonitorSocket({ onStatus(status) { state.wsStatus = status; restStatus(); if (status === 'connected') { if (hasOpenedSocket) refreshAll({ fromEvent: true }); hasOpenedSocket = true; } } , onEvent: handleEvent });
refreshAll();
refreshTimer = setInterval(() => { if (document.visibilityState === 'visible') refreshAll(); }, CONFIG.refreshIntervalMs);

export { state, refreshAll, loadConversations, loadMessages, selectConversation, cleanup, setActiveNavigation };
