'use strict';

/** Constantes de Millonario Ágil (prompt maestro §05). Sin secretos ni contenido de preguntas. */
module.exports = Object.freeze({
  FASTEST_COUNTDOWN_SECONDS: 3, // inicio común para todos (ADR-0007, D-09)
  FASTEST_SECONDS: 30,
  FASTEST_RESULT_SECONDS: 6,
  REVEAL_SECONDS: 8,
  ROUND_BREAK_SECONDS: 20,
  AUDIENCE_SECONDS: 20,
  FRIEND_SECONDS: 30,
  FRIEND_COMMENT_MAX: 120,
  PROGRESSIVE_SECONDS: { 1: 20, 2: 30, 3: 45 },

  SETTINGS_OPTIONS: {
    bank: ['mixto', 'scrum', 'agil', 'qa', 'devops', 'ia'],
    rounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    ladder: [5, 10, 15],
    questionSeconds: [0, 30, 45, 60], // 0 = progresivo según dificultad
  },
  DEFAULT_SETTINGS: { bank: 'mixto', rounds: 3, ladder: 10, questionSeconds: 0 },
});
