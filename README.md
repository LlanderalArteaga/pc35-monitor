# pc35-monitor | Práctica 3.5

Monitor web estático, independiente y de solo lectura para GitHub Pages. Muestra estadísticas y conversaciones DEMO compartidas; no envía ni edita mensajes.

## Sitio

- GitHub Pages: https://llanderalarteaga.github.io/pc35-monitor/
- API REST pública: https://q5jb2gm1x6.execute-api.us-east-1.amazonaws.com
- WebSocket DEMO: wss://425e3qj3pk.execute-api.us-east-1.amazonaws.com/test

La API REST es la fuente de verdad para las métricas. Los eventos `conversation.created`, `message.created` y `message.completed` solo disparan resincronización REST. La entrega WebSocket es best-effort; no se garantiza exactly-once. El evento `message.error` no se difunde y se detecta mediante REST.

## Uso local

Desde esta carpeta, ejecutar `py -m http.server 8000 --bind 127.0.0.1` y abrir http://127.0.0.1:8000/.

## Privacidad y seguridad

Es una DEMO pública con conversaciones ficticias compartidas entre visitantes. No introducir información personal o sensible. El sitio no contiene credenciales; consulta únicamente rutas públicas de lectura y no se conecta directamente a MySQL, Lambda, n8n ni OpenAI. CORS no autentica ni evita abuso.

## Limitaciones conocidas

La actividad reciente de WebSocket solo existe en memoria durante la sesión. La búsqueda de título/tema se limita a las páginas cargadas. La paginación usa los cursores de la API. La reconexión y los eventos perdidos se recuperan mediante consultas REST periódicas. Aún están pendientes la validación manual de paginación, accesibilidad, móvil, reconexión y recepción de eventos nuevos desde el Monitor definitivo.
