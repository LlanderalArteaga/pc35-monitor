# pc35-monitor · entrega provisional

Monitor estático en español de México, con el tema oscuro del Chat. El diseño es provisional y no usa frameworks ni dependencias externas.

## Publicación independiente

Esta carpeta está preparada para ser la raíz del repositorio `pc35-monitor`. Contiene `index.html` en la raíz y usa únicamente rutas relativas para sus archivos propios. No se publicó ni se creó un repositorio automáticamente.

## Datos y conexión

- REST: estadísticas reales desde `GET /monitor/stats` en el API HTTP existente.
- WebSocket: conexión a la etapa `test` existente.
- Al recibir `conversation.created`, `message.created` o `message.completed`, el Monitor deduplica por `event_id` y vuelve a consultar las estadísticas por REST.
- Las métricas muestran guiones cuando el servicio no responde; nunca se sustituyen con datos de ejemplo.
- No se envían claves ni credenciales desde el navegador.

El API HTTP permite métricas públicas DEMO. Las conversaciones son compartidas entre visitantes y no deben contener información personal o sensible. CORS no autentica al usuario ni evita abuso.

## Probar en local

Desde PowerShell, en la raíz del proyecto:

```powershell
Set-Location .\entrega_publica\monitor
py -m http.server 8001 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8001/`. Esta prueba consume una consulta REST y abre la conexión WebSocket; usa red móvil con moderación. Para detener el servidor, `Ctrl+C`.

## Pendiente para GitHub Pages

Al publicar, configura CORS en API Gateway con el origen exacto asignado al sitio GitHub Pages. La configuración CORS actual del backend debe verificarse antes de publicar desde ese dominio. No cambiar las URLs ni colocar secretos en archivos públicos.
