# SPEC-FEAT-012 — Millonario Ágil v2: anfitrión presentador, sorteo, sonidos y ranking

| Campo | Valor |
|---|---|
| Versión | 0.3.0 |
| Estado | **Implementada** en la carpeta de trabajo (G4/G5 locales). Sin desplegar: requiere G6 |
| Autorización | APR-025 (CristianDev, 2026-11-30) |
| Referencias | Documento «Prompt Final para Claude» entregado por CristianDev; respuestas: alcance «Documento completo», concursante «Al azar con suspenso», preguntas «Ambos tipos de banco», jugadores «3 a 50» |
| Reemplaza | El flujo de juego de SPEC-FEAT-011 (dedo más rápido, rondas y predicciones). El menú de juegos de SPEC-FEAT-011 se mantiene |

## 01. Intención

Convertir Millonario Ágil en un concurso presentado: el anfitrión no juega, maneja la partida desde una consola y su pantalla se proyecta en un televisor o proyector; de 3 a 50 participantes juegan desde el móvil. Cada participante pasa una vez por la silla caliente, elegido al azar, y la partida termina con un ranking y un podio.

## 02. Comportamiento

| Área | Regla implementada | Origen |
|---|---|---|
| Registro | Enlace y QR de la sala; el anfitrión ve la lista, cuántos están conectados y su estado; no se puede entrar una vez iniciada la partida | Documento |
| Participantes | 3 a 50 sin contar al anfitrión (capacidad de la sala: 51). Para iniciar, todos deben estar conectados (D-29); el anfitrión puede quitar a quien no vuelva | Respuesta «3 a 50» |
| Anfitrión | No juega: no aparece en el ranking ni en el historial, no puede ser elegido ni llamado como compañero, no vota en el público y **no recibe la respuesta correcta antes de revelarla** (su pantalla se proyecta) | Pedido «el anfitrión no juega» |
| Sorteo | Fase `selecting` de 5 s: los nombres de quienes aún no jugaron se alternan en pantalla con sonido de suspenso; el elegido no llega a ningún navegador hasta la fase `intro` | Respuesta «Al azar con suspenso» |
| Presentación | Fase `intro` de 5 s: nombre, puntaje actual, posición provisional y respuestas correctas, con sonido de presentación | Documento |
| Preguntas | Categorías Música, Geografía, Películas taquilleras e Historia (50 cada una: 30 fáciles, 15 medias, 5 difíciles) y los cinco temas ágiles (18 cada uno). El anfitrión elige una o varias categorías | Respuesta «Ambos tipos de banco» |
| Escalera | 5, 10 o 15 preguntas por concursante; dificultad creciente (fácil hasta el 50 %, media hasta el 80 %, difícil el resto); valores Fibonacci (D-02) | SPEC-FEAT-011 + documento |
| Tiempo | 20, 30 (por defecto), 45 o 60 s por pregunta; anillo de cuenta atrás; aviso sonoro a los 10 s y pitido cada segundo en los últimos 5 s; el tiempo agotado cuenta como fallo (D-05) | Documento |
| Revelación | Al confirmar, la opción elegida queda «Bloqueada» con «Respuesta final…» y un redoble durante 1,6 s; después se revela. Durante esa pausa el ranking y el historial no cambian, para no adelantar el resultado. Si se agotó el tiempo, se revela de inmediato | Pedido «mejorar más los sonidos» |
| Acierto | Destello verde, sonido, suma de puntos, ranking actualizado; tras 5 s (o «Continuar») sigue la siguiente pregunta | Documento |
| Fallo | Se revela la correcta, sonido de error, el concursante queda fuera con los puntos acumulados, entra al historial y tras 8 s (o «Continuar») se sortea el siguiente | Documento |
| Comodines | 50:50, consulta al público (vota quien no es concursante ni anfitrión) y llamada a un compañero; uno de cada por concursante; el reloj se pausa durante la consulta y la llamada | SPEC-FEAT-011 (D-07) |
| Historial | Nombre, puntos, aciertos, nivel y categoría alcanzados, motivo y hora de eliminación | Documento |
| Ranking | Top 10 en vivo (completo para el anfitrión y al final) con puntos, aciertos y tiempo acumulado. Desempate: más puntos, luego más aciertos, luego menos tiempo; los empates comparten posición | Documento |
| Final | Podio de los tres primeros puestos con confeti y música; el anfitrión puede «Jugar de nuevo» | Documento |
| Consola | Pausar y reanudar (congela el reloj), Continuar, Saltar pregunta (misma dificultad, otra pregunta), Cambiar concursante (conserva sus puntos), Finalizar partida y Reiniciar juego, con confirmación en las acciones destructivas | Documento |
| Estilo | Tema propio de Millonario: fondo azul oscuro, focos y bordes de neón, panel central de la pregunta y opciones con forma de cápsula; en pantallas anchas del anfitrión la letra crece para proyectar | Documento |
| Sonidos | Sintetizados en el navegador con Web Audio, con estilo de concurso de televisión: sala estéreo con reverberación, cuerdas con vibrato, metales, timbales, platillos, celesta, golpes graves y bajo electrónico pulsante, en re menor; motivos propios, sin archivos ni melodías de terceros. Efectos: registro, sorteo, presentación, nueva pregunta, tensión (bajo en corcheas, cuerdas y timbal que suben de tono, velocidad e intensidad con el nivel de la escalera, con trémolo agudo al final), avisos de 10 y 5 s, comodín, respuesta bloqueada, correcta, incorrecta y final. Botón «Sonido activado/desactivado» | Documento; pedidos de CristianDev del 2026-11-30 («sonidos que se acerquen al programa sin copiarlo», «mejorar más los sonidos») |

## 03. Decisiones aplicadas por propuesta (pendientes de confirmar)

| ID | Decisión aplicada | Alternativa |
|---|---|---|
| M2-01 | Se eliminan el dedo más rápido (y con él la regla D-11), las rondas y las predicciones del público: el orden de la silla caliente lo decide el sorteo | Mantener el dedo más rápido como desempate |
| M2-02 | Los puntos se acumulan sin seguros ni retirada: al fallar se conservan los puntos ganados | Seguros a mitad de la escalera |
| M2-03 | Sonido activado por defecto en la pantalla del anfitrión y desactivado en los móviles; la preferencia se recuerda en cada navegador | Activado en todos |
| M2-04 | Cuando se agotan las preguntas sin usar de una dificultad se toma la más cercana y, en último caso, se repite una | Limitar la escalera según el banco |
| M2-05 | Votar en la consulta al público ya no da puntos: solo suma el concursante (cambia D-02 en su parte de «+1 punto de público») | Mantener el punto por votar bien |
| M2-06 | Intervalo de consulta en Vercel sin cambios (1,5 s) hasta decidir sobre la carga de Upstash (§04) | Subirlo a 2–3 s en salas grandes |

## 04. Seguridad y carga

- La respuesta correcta solo viaja en la fase `answer`. Ningún DTO anterior la contiene, tampoco el del anfitrión (prueba unitaria).
- Límites de entrada por IP ampliados a 150 por 10 min y por sala a 200 por 10 min, porque muchos móviles comparten la IP de la red del lugar.
- **Carga en Upstash con 50 móviles:** en Vercel cada cliente consulta el estado cada 1,5 s, unas 2.000 lecturas por minuto por sala, más la presencia. Una partida de una hora ronda 130.000 comandos. Antes de usarla con 50 personas conviene revisar el plan de Upstash o subir el intervalo de consulta (pendiente de decisión, M2-06).

## 05. Criterios de aceptación y pruebas

| CA | Criterio | Prueba |
|---|---|---|
| CA-01 | El anfitrión no cuenta, no juega y no ve la respuesta antes de revelarla | `tests/unit/millonario.test.js` |
| CA-02 | El sorteo no revela al elegido; cada participante juega una vez | unitarias + `tests/e2e/millonario.spec.js` |
| CA-03 | Acierto suma, fallo o tiempo agotado eliminan y pasan al historial | unitarias, API, E2E |
| CA-04 | Ranking con desempate por puntos, aciertos y tiempo | unitarias |
| CA-05 | Consola: pausa congela el reloj, saltar, cambiar, finalizar, reiniciar, jugar de nuevo | unitarias + E2E |
| CA-06 | Comodines; no se puede llamar al anfitrión | unitarias + E2E |
| CA-07 | Opciones públicas del navegador iguales a las del servidor | unitaria |
| CA-08 | Botón de sonido: activado en el anfitrión, desactivado en los móviles | E2E |

## 06. Alcance de archivos

`lib/millonario/{bank.js,bank-cultura.js,config.js,game.js,projection.js}`, `lib/{api.js,config.js,http.js,room.js}`, `public/{index.html,app.js,millonario.js,sounds.js,styles.css}`, `tests/{unit/millonario.test.js,integration/api-millonario.test.js,e2e/millonario.spec.js}`, `docs/`.

## 07. Fuera de alcance

Despliegue (G6), revisión editorial de las 290 preguntas (D-04), prueba con 50 dispositivos reales, lector de pantalla.
