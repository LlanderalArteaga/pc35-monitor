(function () {
  "use strict";

  const config = window.PC35_MONITOR_CONFIG;
  const byId = (id) => document.getElementById(id);
  const el = {
    restStatus: byId("rest-status"), restDot: byId("rest-dot"), wsStatus: byId("ws-status"), wsDot: byId("ws-dot"),
    notice: byId("notice"), refresh: byId("refresh"), updatedAt: byId("updated-at"), chart: byId("activity-chart"),
    empty: byId("activity-empty"), events: byId("events-list"),
    totals: {
      conversations: byId("total-conversations"), messages: byId("total-messages"),
      questions: byId("total-questions"), answers: byId("total-answers"),
    },
  };
  const seenEventIds = new Set();
  let socket = null;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let refreshActive = false;
  let queuedRefreshReason = null;
  let stopped = false;

  function setState(label, online, status, dot) {
    status.textContent = label;
    dot.classList.toggle("offline", !online);
    dot.classList.toggle("online", online);
  }

  function numeric(value) {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }

  function formatCount(value) {
    const parsed = numeric(value);
    return parsed === null ? "—" : new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 }).format(parsed);
  }

  function renderActivity(rows) {
    el.chart.replaceChildren();
    const valid = Array.isArray(rows) ? rows.filter((row) => row && typeof row === "object" && row.fecha_utc) : [];
    const daily = valid.slice(0, 7).reverse();
    el.empty.hidden = daily.length > 0;
    el.chart.hidden = daily.length === 0;
    if (!daily.length) return;

    const maxMessages = Math.max(1, ...daily.map((row) => numeric(row.total_mensajes) || 0));
    const fragment = document.createDocumentFragment();
    for (const row of daily) {
      const total = numeric(row.total_mensajes);
      const questions = numeric(row.total_preguntas);
      const answers = numeric(row.total_respuestas);
      const item = document.createElement("div");
      item.className = "day-column";
      const value = document.createElement("span");
      value.className = "day-value";
      value.textContent = formatCount(total);
      const bar = document.createElement("div");
      bar.className = "bar-track";
      bar.setAttribute("aria-hidden", "true");
      const fill = document.createElement("div");
      fill.className = "bar-fill";
      fill.style.height = `${total === null ? 0 : Math.max(total ? 5 : 0, (total / maxMessages) * 100)}%`;
      fill.title = `${formatCount(total)} mensajes · ${formatCount(questions)} preguntas · ${formatCount(answers)} respuestas`;
      bar.append(fill);
      const label = document.createElement("span");
      label.className = "day-label";
      const date = new Date(`${String(row.fecha_utc).slice(0, 10)}T00:00:00Z`);
      label.textContent = Number.isNaN(date.getTime()) ? String(row.fecha_utc) : new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", timeZone: "UTC" }).format(date);
      item.append(value, bar, label);
      item.setAttribute("aria-label", `${label.textContent}: ${value.textContent} mensajes, ${formatCount(questions)} preguntas y ${formatCount(answers)} respuestas`);
      fragment.append(item);
    }
    el.chart.append(fragment);
  }

  function showUnavailable(message) {
    for (const node of Object.values(el.totals)) node.textContent = "—";
    el.chart.replaceChildren();
    el.chart.hidden = true;
    el.empty.hidden = false;
    el.empty.textContent = "No se pudieron cargar métricas reales.";
    el.notice.textContent = message;
    el.notice.className = "notice notice-error";
  }

  async function refreshStats(reason = "manual") {
    if (refreshActive) {
      queuedRefreshReason = reason;
      return;
    }
    refreshActive = true;
    el.refresh.disabled = true;
    if (reason === "manual") el.notice.textContent = "Consultando estadísticas por REST…";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
    try {
      const response = await fetch(`${config.httpBaseUrl}/monitor/stats`, {
        method: "GET", mode: "cors", credentials: "omit", cache: "no-store", signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      let payload;
      try { payload = await response.json(); } catch { throw new Error("El servicio devolvió una respuesta ilegible."); }
      if (!response.ok || payload?.ok === false) throw new Error(response.status === 429 ? "El servicio limitó temporalmente las consultas." : `El servicio respondió HTTP ${response.status}.`);
      const values = [payload.total_conversaciones, payload.total_mensajes, payload.total_preguntas, payload.total_respuestas];
      if (values.some((value) => numeric(value) === null)) throw new Error("La respuesta REST no contiene los contadores esperados.");
      el.totals.conversations.textContent = formatCount(payload.total_conversaciones);
      el.totals.messages.textContent = formatCount(payload.total_mensajes);
      el.totals.questions.textContent = formatCount(payload.total_preguntas);
      el.totals.answers.textContent = formatCount(payload.total_respuestas);
      renderActivity(payload.actividad_diaria);
      el.updatedAt.textContent = `Actualizado ${new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date())}`;
      el.notice.textContent = reason === "event" ? "Evento recibido; las métricas se sincronizaron mediante REST." : reason === "reconnect" ? "Conexión WebSocket restaurada; métricas resincronizadas mediante REST." : "Métricas recibidas desde la API REST.";
      el.notice.className = "notice notice-ok";
      setState("API disponible", true, el.restStatus, el.restDot);
    } catch (error) {
      showUnavailable(error?.name === "AbortError" ? "La API REST tardó demasiado. No se muestran cifras locales." : `No hay conexión con la API REST: ${error.message}`);
      setState("Sin conexión REST", false, el.restStatus, el.restDot);
    } finally {
      clearTimeout(timeout);
      refreshActive = false;
      el.refresh.disabled = false;
      if (queuedRefreshReason) {
        const nextReason = queuedRefreshReason;
        queuedRefreshReason = null;
        void refreshStats(nextReason);
      }
    }
  }

  function addEvent(event) {
    if (!event || typeof event !== "object" || typeof event.event_id !== "string" || !event.event_id) return;
    const allowed = new Set(["conversation.created", "message.created", "message.completed"]);
    if (!allowed.has(event.type) || seenEventIds.has(event.event_id)) return;
    seenEventIds.add(event.event_id);
    if (seenEventIds.size > 200) seenEventIds.delete(seenEventIds.values().next().value);

    const empty = el.events.querySelector(".event-empty");
    if (empty) empty.remove();
    const item = document.createElement("li");
    item.className = "event-item";
    const type = document.createElement("strong");
    type.textContent = event.type;
    const detail = document.createElement("span");
    detail.textContent = `ID ${event.event_id}`;
    const time = document.createElement("time");
    time.textContent = event.timestamp ? new Date(event.timestamp).toLocaleTimeString("es-MX") : "Hora no disponible";
    if (event.timestamp) time.dateTime = String(event.timestamp);
    item.append(type, detail, time);
    el.events.prepend(item);
    while (el.events.children.length > config.eventHistoryLimit) el.events.lastElementChild.remove();
    void refreshStats("event");
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer !== null) return;
    const delay = Math.min(1000 * (2 ** Math.min(reconnectAttempt, 5)), config.maxReconnectDelayMs);
    reconnectAttempt += 1;
    setState(`Reconexión en ${Math.ceil(delay / 1000)} s`, false, el.wsStatus, el.wsDot);
    reconnectTimer = setTimeout(() => { reconnectTimer = null; connectSocket(); }, delay);
  }

  function connectSocket() {
    if (stopped) return;
    setState("Conectando…", false, el.wsStatus, el.wsDot);
    try {
      socket = new WebSocket(config.websocketUrl);
      socket.addEventListener("open", () => {
        reconnectAttempt = 0;
        setState("Conectado · esperando eventos", true, el.wsStatus, el.wsDot);
        void refreshStats("reconnect");
      });
      socket.addEventListener("message", (message) => {
        try { addEvent(JSON.parse(message.data)); } catch { /* Ignora mensajes que no sean JSON válido. */ }
      });
      socket.addEventListener("error", () => setState("Error de conexión", false, el.wsStatus, el.wsDot));
      socket.addEventListener("close", () => {
        socket = null;
        scheduleReconnect();
      });
    } catch {
      scheduleReconnect();
    }
  }

  el.refresh.addEventListener("click", () => void refreshStats("manual"));
  window.addEventListener("online", () => { void refreshStats("manual"); if (!socket) connectSocket(); });
  window.addEventListener("offline", () => {
    setState("Sin conexión de red", false, el.restStatus, el.restDot);
    setState("Desconectado", false, el.wsStatus, el.wsDot);
    el.notice.textContent = "Sin conexión de red. No se muestran estadísticas inventadas.";
    el.notice.className = "notice notice-error";
  });
  window.addEventListener("beforeunload", () => {
    stopped = true;
    if (reconnectTimer !== null) clearTimeout(reconnectTimer);
    if (socket) socket.close();
  });

  void refreshStats("initial");
  connectSocket();
})();
