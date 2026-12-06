# Monitor - Práctica 3.5

Monitor web estático e independiente, publicado en GitHub Pages. Consulta las rutas públicas de lectura de la API HTTP y escucha eventos ligeros del WebSocket. Es exclusivamente de solo lectura: no edita ni envía mensajes.

## Ejecutar localmente

Desde PowerShell en la raíz del proyecto:

```powershell
py -m http.server 8000
```

Abre <http://127.0.0.1:8000/monitor/>.

## Fuentes y contratos

Los endpoints están en `js/config.js`. `GET /monitor/stats` devuelve totales y actividad UTC; `GET /monitor/topics` devuelve la distribución de los cinco temas; `GET /monitor/conversations` acepta filtros de tema/fecha y cursores reales; el historial usa el cursor de fecha e ID. La búsqueda por título/tema es local y se limita a las páginas cargadas. Desde/Hasta se interpretan como fechas UTC; las horas de mensajes se muestran en horario local.

## Tiempo real

El Monitor reconoce `conversation.created`, `message.created` y `message.completed`, deduplica con `event_id` y utiliza cada evento solo para activar resincronización REST. Los eventos recientes solo representan la sesión actual y no son un historial persistente. `message.error` se detecta mediante REST. La entrega WebSocket es best-effort; REST es la fuente de verdad.

## Evidencia de producción reportada (6 de diciembre de 2026)

El usuario confirma que el Monitor publicado se conectó a REST y WebSocket, actualizó métricas e historial durante las pruebas finales y mostró seis notificaciones durante la sesión. Totales finales comunicados: 5 conversaciones, 23 mensajes, 12 preguntas y 11 respuestas. La revisión previa confirmó temas, actividad, conversaciones, filtro Redes e historial.

No se declaran aprobadas pruebas de reconexión forzada, paginación real, accesibilidad ni responsividad móvil. No se informó una auditoría del transporte para garantizar entrega exactamente una vez.

## Pruebas

Desde la raíz: `node --test tests/monitor.test.mjs`. La suite local usa mocks y no llama a AWS. En el cierre local se ejecutaron 49 pruebas Node y 95 Python; no equivalen a pruebas manuales adicionales del Monitor.

## Privacidad

La DEMO es pública y las conversaciones son compartidas; no ingreses datos personales. CORS y throttling no autentican visitantes. El navegador no contiene secretos ni accede directamente a MySQL.

## Sitio

GitHub Pages: <https://llanderalarteaga.github.io/pc35-monitor/>. Repositorio: <https://github.com/LlanderalArteaga/pc35-monitor>. La sincronización final preservó `.git`, la rama `main` y el remoto; no se hizo commit ni push.


## Ajuste visual final (6 de diciembre de 2026)

Se retiraron la tarjeta DEMO, el encabezado de datos compartidos y el texto ficticio del pie. Se conserva Aula Conversacional, Práctica 3.5 y Solo lectura, junto con las referencias funcionales.
