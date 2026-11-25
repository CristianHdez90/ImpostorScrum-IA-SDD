# Prompt de implementación de Millonario Ágil

> Para la versión ampliada con gobernanza SDD, decisiones pendientes, seguridad, QA y diseño UX/UI, usa [PROMPT-MAESTRO-MILLONARIO-AGIL-SDD.md](PROMPT-MAESTRO-MILLONARIO-AGIL-SDD.md). Este archivo es el resumen funcional. Las reglas marcadas como propuesta en el prompt maestro (D-01 a D-10) deben confirmarse antes de implementarlas.

Implementa un juego web multijugador llamado **Millonario Ágil** (nombre provisional): un concurso de preguntas de dificultad creciente con comodines para equipos de software, que se usa en retrospectivas, onboarding y capacitaciones.

El juego se inspira en la mecánica genérica de los concursos de preguntas con escalera y comodines. No uses el nombre, logotipo, música, escenografía ni frases del programa «¿Quién quiere ser millonario?».

Si trabajas sobre un proyecto existente, revisa primero su estructura y conserva las funcionalidades que ya funcionan.

## Tecnologías

- HTML5, CSS3 y JavaScript puro para la interfaz.
- Node.js para el servidor y las reglas, sin framework.
- Vercel para el despliegue.
- Upstash Redis mediante API REST para compartir las salas entre instancias.
- `qrcode-generator` para generar códigos QR localmente.

## Funcionalidades

### 1. Salas y participantes

- Crear salas privadas con un código de cinco letras (sin I ni O).
- Permitir entre 3 y 12 participantes, sin registro.
- Mostrar el código, un enlace de invitación y un QR.
- Al abrir la invitación, precargar el código de sala.
- Recuperar la sesión al recargar el navegador.
- Mostrar a cada participante con qué nombre juega.
- Permitir al anfitrión quitar participantes en la sala de espera, con confirmación.

### 2. Bancos de preguntas y configuración

- Ofrecer bancos predefinidos: Scrum, Agilidad y Kanban, QA y pruebas, DevOps, IA para equipos y Mixto.
- Cada pregunta tiene enunciado, cuatro opciones (A–D), una correcta, dificultad (1, 2 o 3), explicación breve y fuente opcional.
- Incluir preguntas de ordenar cuatro elementos para el «dedo más rápido».
- Guardar los bancos solo en el servidor; nunca en archivos públicos del navegador.
- No repetir preguntas dentro de una serie.
- Configurar al crear la sala, y editar en la sala de espera (solo el anfitrión):
  - Rondas: 1 a 12.
  - Preguntas por escalera: 5, 10 o 15 (por defecto 10).
  - Tiempo por pregunta: progresivo (20/30/45 s según dificultad) o fijo (30, 45 o 60 s).
  - Comodines activos.

### 3. Dedo más rápido

- Al empezar cada ronda, todos reciben la misma pregunta de ordenar tras una cuenta atrás común de 3 segundos.
- Cada participante ordena y confirma una sola vez en 30 segundos, con alternativa por teclado sin arrastrar.
- Gana quien acierta el orden completo en menos tiempo, medido por el servidor.
- Si nadie acierta, repetir una vez; si tampoco, gana quien tenga más posiciones correctas y, en empate, el más rápido.
- Quien ya ocupó la silla caliente en la serie no puede volver a ganar mientras queden participantes conectados que no la ocuparon.
- Mostrar aciertos, tiempos y quién pasa a la silla caliente.

### 4. Silla caliente y escalera

- El concursante responde preguntas de dificultad creciente.
- Escalera de puntos: secuencia de Fibonacci (1, 2, 3, 5, 8, 13, 21, 34, 55, 89 para 10 preguntas).
- Dos seguros, en el primer y el segundo tercio de la escalera (preguntas 3 y 7 para 10).
- La selección es editable hasta pulsar «Confirmar respuesta»; después es definitiva.
- Permitir retirarse antes de confirmar y conservar los puntos acumulados.
- Una respuesta incorrecta termina la escalera con el último seguro alcanzado.
- Si se agota el tiempo, cuenta como respuesta incorrecta.
- Tras cada respuesta, revelar la correcta, la explicación y la fuente durante 8 segundos o hasta pulsar «Siguiente».
- Permitir al anfitrión terminar la escalera de un concursante desconectado.

### 5. Comodines

- Cada comodín se usa una vez por escalera y pausa el reloj de la pregunta.
- **50:50:** el servidor elimina dos opciones incorrectas al azar; el cliente solo recibe las opciones que quedan.
- **Consulta al público:** el resto vota en secreto durante 20 segundos y todos ven los porcentajes.
- **Llamada a un compañero:** el concursante elige a un participante; durante 30 segundos solo ese participante ve la pregunta y envía una opción y un comentario de hasta 120 caracteres que solo ve el concursante.

### 6. Público y predicciones

- Mientras el concursante responde, el público elige su predicción A–D en secreto.
- Puede cambiarla hasta que el concursante confirme o se agote el tiempo.
- Durante la pregunta solo se publica cuántos respondieron, no qué respondieron.
- Cada acierto del público suma 1 punto.

### 7. Resultados, rondas y podio

- Al terminar la escalera, mostrar el resultado del concursante, sus puntos, los puntos de público de la ronda y un tema «Para conversar» ligado a la pregunta.
- Empezar la siguiente ronda después de 20 segundos o cuando el anfitrión pulse «Continuar».
- Acumular por participante los puntos de su escalera más los de público.
- Al terminar las rondas, mostrar un podio con empates compartidos y la clasificación completa.
- Si quedan menos de tres participantes conectados, terminar la serie.

### 8. Reiniciar y salir

- Mostrar al anfitrión un botón **Reiniciar partida** durante cualquier fase activa, con confirmación.
- Al pulsarlo, regresar a todos a la sala de espera.
- Conservar el código, los participantes, el banco y la configuración.
- Limpiar puntos, rondas, respuestas, votos y temporizadores.
- Desde la sala de espera o el podio, permitir salir o jugar otra serie.
- Si el anfitrión sale, transferir el control a otro participante.

## Requisitos técnicos

- Validar permisos y reglas en el servidor.
- No enviar a ningún navegador, ni siquiera al anfitrión, la respuesta correcta, la explicación ni los votos individuales antes de la revelación.
- Revisar que ningún texto estático de la página contenga respuestas del banco.
- Sesión por sala con cookie `HttpOnly` y `SameSite=Strict` (`Secure` en HTTPS), guardando en el servidor solo el hash del token.
- Guardar las salas en Redis con actualizaciones atómicas (comparación de versión con script Lua) para no perder acciones simultáneas.
- Usar un identificador de partida y un identificador por acción para descartar acciones de una partida reiniciada y reintentos duplicados.
- Persistir los vencimientos de cada fase y procesarlos al recibir consultas o acciones, recuperando las fases vencidas después de un periodo sin peticiones; guardar el tiempo restante al pausar por comodín.
- Actualizar el estado mediante consultas periódicas aproximadamente cada 1,5 segundos en Vercel.
- Considerar desconectado a un participante después de 30 segundos sin contacto.
- Expirar las salas tras seis horas sin peticiones válidas.
- Limitar solicitudes por IP (con hash y sal) para crear salas, unirse y actuar.
- Mantener las credenciales Redis exclusivamente en el servidor.
- Usar `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` (nunca el token de solo lectura).
- Permitir `REDIS_KEY_PREFIX` para separar pruebas, Preview y Production.
- No usar almacenamiento en memoria como respaldo en Vercel si Redis no está configurado o falla.
- Mantener un modo local sin Redis usando almacenamiento en memoria y SSE.
- Incluir diseño responsive (desde 320 px), accesible por teclado, con mensajes de error claros y estados de conexión.
- Conservar la selección, el foco y los formularios cuando lleguen actualizaciones del estado.
- Preparar `vercel.json` (con despliegue automático por Git desactivado), compilación, `.env.example` y documentación de despliegue.
- Generar el archivo público de la biblioteca QR durante la compilación.
- Implementar `/health` para comprobar la conexión a Redis en el modo compartido.

## Verificación y entrega

- Agregar pruebas de reglas, escalera y seguros, dedo más rápido con reloj controlado, comodines, privacidad de respuestas y votos, concurrencia, vencimientos persistidos (incluida la pausa de comodín), reinicio y salida.
- Validar los bancos con un script: estructura, longitudes, una sola correcta, sin duplicados y volumen mínimo.
- Probar recorridos completos de navegador con varias sesiones independientes, incluyendo móvil, lectura del QR, recarga, comodines y reinicio durante la partida.
- En las pruebas de navegador, detectar la fase o el turno por el texto que confirma el nuevo estado, no solo por la visibilidad de un control.
- Entregar el proyecto funcional y ejecutar las comprobaciones disponibles.
- Informar qué comprobaciones pasaron y cuáles quedaron pendientes.
- Explicar los pasos para configurar Redis y desplegar en Vercel.
- Distinguir las pruebas con Redis simulado de la validación con Upstash y Vercel reales.
