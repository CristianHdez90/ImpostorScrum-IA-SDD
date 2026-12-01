'use strict';

/** Constantes de Millonario Ágil (SPEC-FEAT-012). Sin secretos ni contenido de preguntas. */
module.exports = Object.freeze({
  MIN_PLAYERS: 3, // participantes sin contar al anfitrión
  MAX_PLAYERS: 50, // participantes sin contar al anfitrión

  SELECTING_SECONDS: 5, // sorteo con suspenso
  INTRO_SECONDS: 5, // presentación del concursante
  CORRECT_SECONDS: 5, // celebración antes de la siguiente pregunta
  WRONG_SECONDS: 8, // revelación y eliminación
  AUDIENCE_SECONDS: 20,
  FRIEND_SECONDS: 30,
  FRIEND_COMMENT_MAX: 120,
  RANKING_TOP: 10,

  SETTINGS_OPTIONS: {
    categories: ['musica', 'geografia', 'peliculas', 'historia', 'scrum', 'agil', 'qa', 'devops', 'ia'],
    ladder: [5, 10, 15],
    questionSeconds: [20, 30, 45, 60],
  },
  DEFAULT_SETTINGS: { categories: ['musica', 'geografia', 'peliculas', 'historia'], ladder: 10, questionSeconds: 30 },
});
