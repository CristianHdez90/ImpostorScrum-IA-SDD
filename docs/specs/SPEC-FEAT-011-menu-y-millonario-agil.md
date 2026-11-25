# SPEC-FEAT-011 — Menú de juegos y Millonario Ágil

| Campo | Valor |
|---|---|
| Versión | 0.2.0 |
| Estado | **Implementada** en la carpeta de trabajo (G4/G5 locales). Sin desplegar: requiere G6 |
| Autorización | APR-023; decisiones confirmadas y regla D-11 en APR-024 (CristianDev, 2026-11-24) |
| Referencias | `PROMPT-MAESTRO-MILLONARIO-AGIL-SDD.md` 1.0.0 y `PROMPT-IMPLEMENTACION-MILLONARIO-AGIL.md` |
| Modalidad | EVOLUCIÓN de Farsante Scrum: se reutilizan sala, sesión, QR, presencia, CAS, sincronización, mesa, gestión de participantes y podio |

## 01. Intención

El responsable de producto pidió incorporar un segundo juego, tipo concurso de preguntas de dificultad creciente con comodines, dentro de la misma aplicación, y un menú para elegir entre los dos. El objetivo es reutilizar la infraestructura de sala de Farsante Scrum (3–12 participantes, código, enlace y QR) sin afectar al juego existente.

## 02. Comportamiento

### Menú (RF-011.01)

- La portada muestra «Elige un juego» con dos tarjetas: **Farsante Scrum** y **Millonario Ágil**, y el formulario para unirse con un código (válido para ambos juegos).
- Elegir un juego abre su portada con el formulario de creación y su configuración propia (`/?juego=farsante` o `/?juego=millonario`). «Elegir otro juego» vuelve al menú.
- La invitación (`/?sala=CÓDIGO`) y el código funcionan igual para los dos juegos: el servidor sabe a qué juego pertenece cada sala (`gameType`).
- Salir de una sala o pulsar «Volver al inicio» lleva al menú.

### Millonario Ágil (RF-011.02 a RF-011.08)

Se implementan los requisitos RF-001 a RF-009 del prompt maestro, con estas reglas aplicadas:

| Área | Regla implementada | Origen |
|---|---|---|
| Sala | 3–12 participantes, código, enlace y QR; quitar participantes; nombre visible | **Acordado** |
| Bancos | Mixto, Scrum, Agilidad y Kanban, QA y pruebas, DevOps, IA para equipos; 18 preguntas por banco (6 por dificultad) y 3 de ordenar; solo en el servidor | Propuesta (D-04) |
| Configuración | Banco, rondas (1–12), preguntas por escalera (5, 10, 15) y tiempo (progresivo 20/30/45 s o fijo 30/45/60 s); se valida que el banco alcance sin repetir preguntas | Propuesta |
| Dedo más rápido | Cuenta atrás común de 3 s, 30 s para ordenar, tiempo medido en el servidor; **solo se sienta quien ordena bien**: si ningún elegible acierta, se repite con otra pregunta; rotación de la silla caliente | **Confirmado** (D-03, D-09, D-11) |
| Escalera | Puntos Fibonacci (1, 2, 3, 5…), dos seguros (1/3 y 2/3), «Confirmar respuesta» con confirmación, retirarse, revelación de 8 s con explicación y fuente | **Confirmado** (D-02) |
| Tiempo agotado | Cuenta como respuesta incorrecta (conserva el seguro) | **Confirmado** (D-05) |
| Comodines | 50:50, consulta al público (20 s) y llamada a un compañero (30 s); el reloj se pausa y se reanuda con el tiempo restante | **Confirmado** (D-07) |
| Público | Predicción secreta A–D, editable hasta que el concursante confirme; +1 punto por acierto | **Confirmado** (D-02) |
| Rondas y podio | Fin de ronda con «Para conversar», pausa de 20 s o «Continuar» del anfitrión; podio con empates compartidos y clasificación (escalera + público) | Propuesta |
| Anfitrión | Reiniciar en cualquier fase; terminar la escalera de un concursante desconectado (conserva el seguro) | Propuesta |

### Privacidad (invariantes verificados por pruebas)

- Ninguna proyección incluye la respuesta correcta, la explicación ni la fuente antes de la revelación, tampoco la del anfitrión.
- El 50:50 solo comunica qué opciones quedan.
- Las predicciones del público nunca se publican por persona: solo el agregado (comodín o revelación).
- La sugerencia de la llamada solo la recibe el concursante.
- Los bancos viven en `lib/millonario/bank.js`; una prueba comprueba que ningún archivo de `public/` contiene sus preguntas.

### Riesgo residual aceptado por diseño

La pregunta del dedo más rápido se envía al empezar la cuenta atrás de 3 s y la interfaz la muestra a todos a la vez al llegar el inicio común. Así, la consulta cada 1,5 s no da ventaja a nadie. Con las herramientas de desarrollo del navegador se podría ver 3 s antes. El tiempo lo sigue midiendo el servidor.

## 03. Restricciones

- Sin dependencias nuevas, sin cambios de infraestructura ni de variables de entorno.
- Las salas existentes sin `gameType` siguen siendo de Farsante Scrum.
- No usar el nombre, logotipo, música, escenografía ni frases del programa televisivo.
- El contenido de las preguntas lo redactó el agente a partir de fuentes públicas (Guía de Scrum 2020, Manifiesto Ágil, Guía Kanban, ISTQB, DORA y otras). **Requiere revisión humana** antes de considerarse definitivo (D-04).

## 04. No-Objetivos

Banco personalizado (D-06), comodines adicionales, modo sin reloj (D-08), vista de presentador (D-10), música o efectos, ranking persistente y despliegue.

## 05. Archivos

| Archivo | Cambio |
|---|---|
| `lib/millonario/bank.js`, `config.js`, `game.js`, `projection.js` | Nuevos: banco, constantes, máquina de estados y proyección |
| `lib/api.js` | Motor de reglas y tabla de acciones según el juego de la sala; `gameType` al crear |
| `lib/room.js`, `lib/projection.js`, `lib/http.js` | `gameType` en la sala, despacho de la proyección y códigos de error nuevos |
| `public/index.html`, `public/app.js`, `public/styles.css` | Menú, portada por juego, configuración en la sala de espera, vista de Millonario y escalera |
| `public/millonario.js` | Nuevo: interfaz de las fases de Millonario |
| `tests/unit/millonario.test.js`, `tests/integration/api-millonario.test.js`, `tests/e2e/millonario.spec.js` | Nuevas pruebas |
| `tests/e2e/{lobby,game,roles,series}.spec.js` | Ajustadas al menú (`/?juego=farsante` y «Elige un juego») |

## 06. Evidencia (2026-11-24, entorno en la nube de la sesión)

- `npm run lint`: sin errores. `npm run check`: 25/25 archivos.
- `npm test`: **110/110** (0.2.0) (incluye 9 pruebas unitarias y 2 de API nuevas).
- `npx playwright test`: **56/56** (0.2.0, incluye la llamada a un compañero) (escritorio y móvil, incluida una ronda completa de Millonario hasta el podio).
- Revisión visual con capturas del menú, la portada, la sala de espera, el dedo más rápido, la pregunta (concursante y público), la consulta al público y la revelación.
- No ejecutado: CI de GitHub, Preview y Production, lector de pantalla, contraste medido y revisión editorial de las preguntas.
