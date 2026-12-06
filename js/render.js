import { localConversationSearch } from './state.js';

const $ = (selector, root = document) => root.querySelector(selector);
const make = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = String(text); return node; };
const number = (value) => Number.isFinite(Number(value)) ? new Intl.NumberFormat('es-MX').format(Number(value)) : '—';

export function formatDate(value, { dateOnly = false, timeZone } = {}) {
  if (!value) return '—';
  const normalized = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? `${value}T00:00:00Z` : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', ...(dateOnly ? {} : { timeStyle: 'short' }), ...(timeZone ? { timeZone } : {}) }).format(date);
}

export function renderConnection(restStatus, wsStatus, stale) {
  const rest = $('#rest-status'); const ws = $('#ws-status'); const restDot = $('#rest-indicator'); const wsDot = $('#ws-indicator');
  if (!rest || !ws) return;
  const restLabels = { loading: 'REST · Conectando', online: 'REST · Disponible', offline: 'REST · No disponible' };
  const wsLabels = { connecting: 'WebSocket · Conectando', connected: 'WebSocket · Conectado', reconnecting: 'WebSocket · Reconectando', disconnected: 'WebSocket · Desconectado' };
  rest.textContent = `${restLabels[restStatus] || restLabels.offline}${stale && restStatus === 'online' ? ' · datos desactualizados' : ''}`;
  ws.textContent = wsLabels[wsStatus] || wsLabels.disconnected;
  restDot.className = `status-dot state-${restStatus}`;
  wsDot.className = `status-dot state-${wsStatus}`;
}

export function renderAlert(message, kind = 'warning') {
  const box = $('#global-alert'); if (!box) return;
  box.hidden = !message; box.className = `alert alert-${kind}`; box.textContent = message || '';
}

export function renderStats(stats, lastUpdated) {
  const map = [['#kpi-conversations', 'total_conversaciones'], ['#kpi-messages', 'total_mensajes'], ['#kpi-questions', 'total_preguntas'], ['#kpi-answers', 'total_respuestas']];
  for (const [selector, key] of map) { const node = $(selector); if (node) node.textContent = stats ? number(stats[key]) : '—'; }
  const updated = $('#last-updated'); if (updated) { updated.textContent = lastUpdated ? formatDate(lastUpdated) : '—'; if (lastUpdated) updated.dateTime = new Date(lastUpdated).toISOString(); }
  renderActivity(stats?.actividad_diaria || []);
}

export function renderActivity(rows) {
  const root = $('#activity-chart'); const legend = $('#activity-legend'); if (!root || !legend) return;
  root.replaceChildren(); legend.replaceChildren();
  if (!Array.isArray(rows) || rows.length === 0) { root.append(make('div', 'chart-empty', 'No hay actividad diaria disponible.')); return; }
  const data = [...rows].filter((r) => typeof r.fecha_utc === 'string').sort((a, b) => a.fecha_utc.localeCompare(b.fecha_utc));
  if (!data.length) { root.append(make('div', 'chart-empty', 'No hay actividad diaria disponible.')); return; }
  const width = Math.max(720, data.length * 58 + 56); const height = 236; const pad = { l: 42, r: 14, t: 16, b: 44 };
  const plotWidth = width - pad.l - pad.r; const plotHeight = height - pad.t - pad.b;
  const maxVal = Math.max(1, ...data.flatMap((d) => [Number(d.total_mensajes) || 0, Number(d.total_preguntas) || 0, Number(d.total_respuestas) || 0]));
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${width} ${height}`); svg.setAttribute('width', width); svg.setAttribute('height', height); svg.setAttribute('class', 'activity-svg'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Barras agrupadas de mensajes, preguntas y respuestas por fecha UTC');
  for (let i = 0; i <= 4; i++) { const y = pad.t + plotHeight * i / 4; const line = document.createElementNS(ns, 'line'); line.setAttribute('x1', pad.l); line.setAttribute('x2', width - pad.r); line.setAttribute('y1', y); line.setAttribute('y2', y); line.setAttribute('class', 'grid-line'); svg.append(line); const label = document.createElementNS(ns, 'text'); label.setAttribute('x', pad.l - 8); label.setAttribute('y', y + 4); label.setAttribute('text-anchor', 'end'); label.setAttribute('class', 'axis-label'); label.textContent = String(Math.round(maxVal * (4 - i) / 4)); svg.append(label); }
  const series = [ ['total_mensajes', 'series-total', 'Mensajes'], ['total_preguntas', 'series-questions', 'Preguntas'], ['total_respuestas', 'series-answers', 'Respuestas'] ];
  const groupWidth = plotWidth / data.length; const barWidth = Math.min(13, groupWidth * .2); const barGap = Math.max(2, Math.min(5, groupWidth * .06)); const clusterWidth = barWidth * 3 + barGap * 2;
  const labelDate = (value) => { const date = new Date(`${value}T00:00:00Z`); return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date).replace(/\.$/, ''); };
  data.forEach((row, index) => {
    const center = pad.l + groupWidth * (index + .5);
    series.forEach(([key, klass, label], seriesIndex) => {
      const value = Math.max(0, Number(row[key]) || 0); const barHeight = value / maxVal * plotHeight; const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', center - clusterWidth / 2 + seriesIndex * (barWidth + barGap)); rect.setAttribute('y', pad.t + plotHeight - barHeight); rect.setAttribute('width', barWidth); rect.setAttribute('height', barHeight); rect.setAttribute('rx', '2'); rect.setAttribute('class', `chart-bar ${klass}`); rect.setAttribute('data-date-utc', row.fecha_utc); rect.setAttribute('data-value', value); rect.setAttribute('aria-label', `${label}, ${row.fecha_utc} UTC: ${value}`);
      const title = document.createElementNS(ns, 'title'); title.textContent = `${label}: ${value} · ${row.fecha_utc} UTC`; rect.append(title); svg.append(rect);
    });
    const dateLabel = document.createElementNS(ns, 'text'); dateLabel.setAttribute('x', center); dateLabel.setAttribute('y', height - 14); dateLabel.setAttribute('text-anchor', 'middle'); dateLabel.setAttribute('class', 'axis-label'); dateLabel.textContent = labelDate(row.fecha_utc); svg.append(dateLabel);
  });
  root.append(svg);
  const details = make('details', 'chart-data'); details.append(make('summary', '', 'Ver datos tabulares'));
  const table = make('table', 'chart-data-table'); const head = make('thead'); const headRow = make('tr');
  for (const label of ['Fecha UTC', 'Mensajes', 'Preguntas', 'Respuestas']) { const th = make('th', '', label); th.scope = 'col'; headRow.append(th); }
  head.append(headRow); const body = make('tbody');
  for (const row of data) { const tr = make('tr'); for (const value of [row.fecha_utc, number(row.total_mensajes), number(row.total_preguntas), number(row.total_respuestas)]) tr.append(make('td', '', value)); body.append(tr); }
  table.append(head, body); details.append(table); root.append(details);
  for (const [key, klass, label] of series) { const item = make('span', 'legend-item'); const swatch = make('span', `legend-swatch ${klass}`); swatch.setAttribute('aria-hidden', 'true'); item.append(swatch, document.createTextNode(`${label} · ${number(data.reduce((sum, d) => sum + (Number(d[key]) || 0), 0))}`)); legend.append(item); }
}

export function renderTopics(topics) {
  const root = $('#topics-chart'); if (!root) return; root.replaceChildren();
  if (!Array.isArray(topics)) { root.append(make('div', 'chart-empty', 'Temas no disponibles.')); return; }
  const rows = [...topics].sort((a, b) => Number(a.tema_id) - Number(b.tema_id));
  if (!rows.length) { root.append(make('div', 'chart-empty', 'No hay temas disponibles.')); return; }
  const max = Math.max(1, ...rows.map((x) => Number(x.total_conversaciones) || 0));
  for (const topic of rows) {
    const item = make('div', 'topic-row'); const top = make('div', 'topic-row-top'); top.append(make('span', 'topic-name', topic.tema || topic.clave || 'Tema'), make('strong', 'topic-value', number(topic.total_conversaciones)));
    const track = make('div', 'topic-track'); track.setAttribute('role', 'img'); track.setAttribute('aria-label', `${topic.tema || 'Tema'}: ${number(topic.total_conversaciones)} conversaciones`);
    const bar = make('span', 'topic-bar'); bar.style.width = `${Math.max(0, Math.min(100, (Number(topic.total_conversaciones) || 0) / max * 100))}%`; track.append(bar); item.append(top, track); root.append(item);
  }
}

export function renderTopicOptions(topics) {
  const select = $('#topic-filter'); if (!select) return;
  const selected = select.value; const all = make('option', '', 'Todos los temas'); all.value = ''; select.replaceChildren(all);
  for (const topic of [...topics].sort((a, b) => Number(a.tema_id) - Number(b.tema_id))) { const option = make('option', '', topic.tema || topic.clave || `Tema ${topic.tema_id}`); option.value = String(topic.tema_id); select.append(option); }
  select.value = selected;
}

export function renderConversations(state) {
  const body = $('#conversation-rows'); if (!body) return;
  body.replaceChildren();
  const shown = localConversationSearch(state.conversations, state.localSearch);
  const count = $('#conversation-count'); if (count) count.textContent = number(state.conversationPagination?.total_filtrado ?? state.conversations.length);
  if (!shown.length) { const empty = make('div', 'table-state conversation-empty', state.localSearch ? 'Sin coincidencias en las páginas cargadas.' : 'No hay conversaciones para estos filtros.'); body.append(empty); }
  for (const conversation of shown) {
    const tr = make('button', `conversation-row${conversation.id === state.selectedConversationId ? ' selected' : ''}`); tr.type = 'button'; tr.setAttribute('aria-pressed', conversation.id === state.selectedConversationId ? 'true' : 'false'); tr.dataset.id = conversation.id;
    const titleCell = make('span', 'conversation-title-cell'); titleCell.append(make('strong', 'conversation-title', conversation.titulo || 'Sin título'), make('small', 'conversation-topic', conversation.tema || 'Tema no disponible'));
    const meta = make('span', 'conversation-meta'); const status = make('span', `state-pill ${conversation.estado === 'activa' ? 'is-active' : ''}`, conversation.estado || '—'); meta.append(status, make('span', 'conversation-message-count', `${number(conversation.total_mensajes)} mensajes`));
    const dates = make('span', 'conversation-dates'); dates.append(make('small', '', `Creada ${formatDate(conversation.creada_en)}`), make('small', '', `Actualizada ${formatDate(conversation.actualizada_en)}`));
    tr.append(titleCell, meta, dates);
    const activate = () => document.dispatchEvent(new CustomEvent('monitor:select-conversation', { detail: { id: conversation.id } }));
    tr.addEventListener('click', activate); body.append(tr);
  }
  const more = $('#load-more-conversations'); if (more) more.hidden = !(Number(state.conversationPagination?.hay_mas) === 1);
  const page = $('#list-page-status'); if (page) page.textContent = `${number(state.conversations.length)} conversaciones cargadas · ${number(shown.length)} visibles${Number(state.conversationPagination?.hay_mas) === 1 ? ' · hay más en el servidor' : ''}`;
}

export function renderConversationDetail(state, { preserveScroll = true } = {}) {
  const root = $('#conversation-detail'); if (!root) return;
  const oldScroll = preserveScroll ? root.scrollTop : 0; root.replaceChildren();
  if (!state.selectedConversationId || !state.selectedConversation) {
    const empty = make('div', 'detail-empty'); empty.append(make('span', 'empty-icon', '☷'), make('h3', '', 'Selecciona una conversación'), make('p', '', 'El historial aparecerá aquí. Este Monitor no permite editar ni enviar mensajes.')); root.append(empty); return;
  }
  const conversation = state.selectedConversation; const heading = make('div', 'detail-heading'); const headingText = make('div'); headingText.append(make('h3', '', conversation.titulo || 'Conversación'), make('p', '', `${conversation.tema || 'Tema no disponible'} · ${conversation.estado || 'Estado no disponible'}`)); heading.append(headingText, make('span', 'detail-count', `${number(conversation.total_mensajes)} mensajes`)); root.append(heading);
  const list = make('div', 'message-list'); list.setAttribute('aria-label', 'Historial cronológico');
  if (!state.messages.length) list.append(make('div', 'detail-empty compact', 'Esta conversación no tiene mensajes disponibles.'));
  for (const message of state.messages) {
    const role = message.rol === 'assistant' ? 'assistant' : 'user'; const item = make('article', `message-card message-${role}`); const head = make('div', 'message-meta'); const created = make('time', '', formatDate(message.creado_en)); if (message.creado_en && !Number.isNaN(new Date(message.creado_en).getTime())) created.dateTime = new Date(message.creado_en).toISOString(); head.append(make('strong', '', role === 'assistant' ? 'Asistente' : 'Usuario'), make('span', `state-pill state-${message.estado || 'unknown'}`, message.estado || '—'), created); item.append(head, make('p', 'message-content', message.contenido || '')); list.append(item);
  }
  root.append(list);
  if (Number(state.messagePagination?.hay_mas) === 1) { const more = make('button', 'button button-subtle message-more', 'Cargar más mensajes'); more.type = 'button'; more.addEventListener('click', () => document.dispatchEvent(new CustomEvent('monitor:load-more-messages'))); root.append(more); }
  if (preserveScroll) root.scrollTop = oldScroll;
}

export function renderEvents(events) {
  const root = $('#event-list'); if (!root) return; root.replaceChildren();
  if (!events.length) { root.append(make('div', 'event-empty', 'Aún no se reciben eventos en esta sesión.')); return; }
  const labels = { 'conversation.created': 'Conversación creada', 'message.created': 'Pregunta registrada', 'message.completed': 'Respuesta completada' };
  for (const item of events) { const row = make('article', 'event-row'); row.append(make('span', 'event-mark', '•'), make('div', 'event-copy', labels[item.type] || item.type), make('time', 'event-time', formatDate(item.timestamp))); root.append(row); }
}
