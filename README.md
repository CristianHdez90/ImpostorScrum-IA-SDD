# Juegos Ágiles: Farsante Scrum y Millonario Ágil

Juegos web multijugador para equipos, sin registro: Farsante Scrum de 3 a 12 participantes y Millonario Ágil de 3 a 50. La portada es un menú para elegir el juego; las salas, la invitación (código, enlace y QR), la sesión y la sincronización son comunes.

- **Farsante Scrum** (SPEC-FEAT-001…010): grupos de palabras editables, roles secretos, pistas por turnos, debate, votación secreta con cuórum, adivinanza del impostor, reflexión Scrum, rondas con podio.
- **Millonario Ágil** (SPEC-FEAT-011 y 012): concurso presentado. El anfitrión no juega: proyecta su pantalla y maneja una consola (pausar, saltar pregunta, cambiar concursante, finalizar). De 3 a 50 participantes juegan desde el móvil; el concursante se sortea con suspenso, responde una escalera de preguntas con 30 s por pregunta y comodines 50:50, público y llamada; ranking en vivo, historial y podio final con sonidos sintetizados.

- Gobernanza y diseño: [`docs/README.md`](docs/README.md) · Constitución 1.0.0 ratificada · [SPEC-FEAT-001](docs/specs/SPEC-FEAT-001-salas-e-invitaciones.md)
- Stack (ADR-0001): HTML/CSS/JavaScript sin framework, Node.js 22+, Upstash Redis REST con `fetch` nativo, Vercel.

## Requisitos

- Node.js 22 o superior y npm.

## Instalar y ejecutar en local

```bash
npm ci
npm run build      # copia qrcode-generator a public/vendor/
npm start          # http://127.0.0.1:3000
```

| Modo | Cómo | Almacén | Sincronización |
|---|---|---|---|
| Local por defecto | `npm start` sin variables `UPSTASH_*` | Memoria del proceso | SSE |
| Como en Vercel | `SYNC_MODE=poll npm start` | Memoria | Consultas cada ~1,5 s |
| Local con Redis | Variables `UPSTASH_*` de una base **de pruebas** | Redis | Consultas |

Para usar un archivo `.env` (copia de [`.env.example`](.env.example)), cárgalo explícitamente: `node --env-file=.env server.js`. No se carga solo.

### Probar desde el móvil (QR)

Un QR generado desde `localhost` no sirve en otro dispositivo. Arranca con `HOST=0.0.0.0 npm start`, abre la aplicación en el ordenador con la IP de tu red que muestra la consola (por ejemplo `http://192.168.1.20:3000`) y escanea el QR. Es solo para desarrollo: por HTTP la cookie no lleva `Secure`.

## Configuración de la partida

Al crear la sala (y después, en la sala de espera, solo el anfitrión) se eligen:

- **Rondas:** de 1 a 10. Cada ronda es una partida completa con nueva palabra e impostor; entre rondas hay una pausa de 20 s o el anfitrión pulsa «Continuar». Cada ganador suma 1 punto y al final se muestra un podio.
- **Tiempo por turno:** 30, 45, 60, 90 o 120 s.
- **Tiempo de votación:** 45, 60, 75, 90 o 120 s.

### Millonario Ágil

Al crear la sala (y en la sala de espera, solo el anfitrión) se eligen las **categorías** (Música, Geografía, Películas taquilleras, Historia y los temas ágiles: Scrum, Agilidad y Kanban, QA y pruebas, DevOps, IA para equipos), las **preguntas por concursante** (5, 10 o 15) y el **tiempo por pregunta** (20, 30, 45 o 60 s). Los bancos están en `lib/millonario/bank.js` y `bank-cultura.js` (solo servidor) y deben revisarse antes de usarlos en producción.

Para jugar con un grupo grande: abre la sala como anfitrión en el computador conectado al televisor o proyector y activa el sonido; los participantes entran con el QR desde el móvil. Con 50 personas, en Vercel cada móvil consulta el estado cada 1,5 s: revisa el plan de Upstash antes (ver SPEC-FEAT-012 §04).

## Recursos de terceros

- **Sonidos de Millonario Ágil:** sintetizados en el navegador con Web Audio (`public/sounds.js`); no hay archivos de audio de terceros.
- **DM Sans** (fuente variable, subconjunto latino), licencia SIL OFL 1.1: `public/fonts/` (`DM-Sans-OFL.txt`). Se aloja en el propio sitio porque la CSP no permite fuentes externas.
- **qrcode-generator** (MIT): se copia a `public/vendor/` al compilar.

## Pruebas

```bash
npm run lint       # ESLint
npm run check      # node --check sobre el código propio
npm test           # dominio, API e integración (memoria y Redis SIMULADO)
npm run test:e2e   # Playwright: escritorio y móvil emulado, servidores locales en memoria
```

Si no puedes descargar el navegador de Playwright, indica uno instalado: `CHROME_PATH=/ruta/a/chrome npm run test:e2e`.

**Importante:** `npm test` usa un Redis **simulado**. Validar con Upstash real y en Vercel requiere una autorización aparte (G5/G6).

## Variables de entorno

| Variable | Uso |
|---|---|
| `UPSTASH_REDIS_REST_URL` | URL REST HTTPS de Upstash (solo servidor) |
| `UPSTASH_REDIS_REST_TOKEN` | Token REST de lectura y escritura (solo servidor; nunca en el frontend, logs ni Git) |
| `REDIS_KEY_PREFIX` | Prefijo por entorno (`farsante:dev`, `farsante:preview`, `farsante:prod`) |
| `RATE_LIMIT_SALT` | Sal para el hash de IP en la limitación de solicitudes (servidor) |
| `PORT`, `HOST`, `SYNC_MODE` | Solo servidor local |
| `RATE_LIMIT_MULTIPLIER` | Solo desarrollo y pruebas: multiplica los límites |

En Vercel, si faltan las variables de Redis la API responde `503`: nunca usa memoria como respaldo. `GET /health` comprueba el almacén.

## Estructura

```text
api/index.js          Entrada de Vercel Functions
server.js             Servidor local (estáticos, API, SSE)
lib/                  Reglas, sesión, proyección, HTTP y almacenes (Farsante Scrum)
lib/millonario/       Banco de preguntas, reglas y proyección de Millonario Ágil
public/               Interfaz (index.html, app.js, millonario.js, styles.css, word-themes.js)
scripts/build.js      Copia del QR y comprobación de sintaxis
tests/                unit · integration · e2e
docs/                 Gobernanza, SPECS, ADR, UX, QA, seguridad y operación
```

## Despliegue

No autorizado todavía (G6). Ver [`docs/operations/deployment-and-rollback.md`](docs/operations/deployment-and-rollback.md) y [`docs/operations/runbook.md`](docs/operations/runbook.md). `vercel.json` desactiva los despliegues automáticos por Git (`git.deploymentEnabled: false`).
