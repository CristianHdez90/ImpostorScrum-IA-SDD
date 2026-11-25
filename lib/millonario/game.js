'use strict';

/**
 * Millonario Ágil: máquina de estados (prompt maestro §06).
 *
 *   lobby → fastest → fastestResult → question ⇄ lifeline → reveal → question …
 *                         ↘ fastest (repetición)              ↘ roundEnd → fastest | finished
 *
 * Funciones puras sobre el documento de sala: sin E/S; reloj y aleatoriedad
 * llegan como argumentos. Reutiliza sala, sesión y presencia de Farsante Scrum.
 */

const crypto = require('node:crypto');
const sharedConfig = require('../config');
const { DomainError } = require('../room');
const { startConditions, newGameId } = require('../game');
const { normalizeSpaces, graphemeCount, hasControlChars } = require('../text');
const mconfig = require('./config');
const bank = require('./bank');

const SECOND = 1000;

/* ---------- Configuración (RF-002) ---------- */

function settingsOf(doc) {
  return { ...mconfig.DEFAULT_SETTINGS, ...(doc.settings || {}) };
}

function validateSettings(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new DomainError('INVALID_SETTINGS', 'Configuración de partida inválida.');
  }
  for (const key of Object.keys(payload)) {
    if (!Object.hasOwn(mconfig.SETTINGS_OPTIONS, key)) throw new DomainError('INVALID_SETTINGS', 'Configuración de partida inválida.');
  }
  const result = { ...mconfig.DEFAULT_SETTINGS };
  for (const [key, options] of Object.entries(mconfig.SETTINGS_OPTIONS)) {
    if (payload[key] === undefined) continue;
    const value = key === 'bank' ? payload[key] : Number(payload[key]);
    if (!options.includes(value)) throw new DomainError('INVALID_SETTINGS', 'Valor de configuración no permitido: elige uno de la lista.');
    result[key] = value;
  }
  assertCapacity(result);
  return result;
}

/** El banco debe alcanzar para todas las rondas sin repetir preguntas. */
function assertCapacity(settings) {
  const max = bank.maxRounds(settings.bank, settings.ladder);
  if (settings.rounds > max) {
    const label = bank.getBank(settings.bank).label;
    throw new DomainError(
      'INVALID_SETTINGS',
      max === 0
        ? `El banco «${label}» no tiene preguntas suficientes para escaleras de ${settings.ladder}. Elige menos preguntas o «Mixto».`
        : `El banco «${label}» alcanza para ${max} ${max === 1 ? 'ronda' : 'rondas'} con escaleras de ${settings.ladder} preguntas. Reduce las rondas o las preguntas, o elige «Mixto».`,
    );
  }
}

function saveSettings(doc, { actorId, settings, now }) {
  assertHost(doc, actorId, 'Solo el anfitrión puede cambiar la configuración.');
  if (doc.phase !== 'lobby') throw new DomainError('WRONG_PHASE', 'La configuración solo se cambia en la sala de espera.');
  doc.settings = settings;
  doc.lastActivityAt = now;
  return doc;
}

/* ---------- Utilidades ---------- */

function assertHost(doc, actorId, message = 'Solo el anfitrión puede hacer esto.') {
  if (actorId !== doc.hostId) throw new DomainError('NOT_HOST', message);
}

function assertCurrentGame(doc, gameId) {
  if (!doc.game || doc.game.gameId !== gameId) {
    throw new DomainError('STALE_GAME', 'Esa acción es de una ronda que ya terminó o se reinició.');
  }
}

function assertPhase(doc, phases, message) {
  if (!phases.includes(doc.phase)) throw new DomainError('WRONG_PHASE', message);
}

function setPhase(doc, phase, at, seconds) {
  doc.phase = phase;
  doc.game.phaseStartedAt = at;
  doc.game.phaseEndsAt = seconds ? at + seconds * SECOND : null;
}

function shuffle(items, randomInt) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function nameOf(doc, playerId) {
  const p = doc.players.find((x) => x.id === playerId);
  return p ? p.name : '';
}

function scoreOf(doc, playerId) {
  return doc.series.scores.find((s) => s.playerId === playerId);
}

function assertOption(value, removed = []) {
  if (!Number.isInteger(value) || value < 0 || value > 3) throw new DomainError('INVALID_ANSWER', 'Elige una opción de la A a la D.');
  if (removed.includes(value)) throw new DomainError('INVALID_ANSWER', 'Esa opción fue eliminada por el 50:50.');
}

/* ---------- Inicio de la serie (RF-003) ---------- */

function startGame(doc, { actorId, presence, now, randomInt = crypto.randomInt }) {
  assertHost(doc, actorId, 'Solo el anfitrión puede iniciar la partida.');
  if (doc.phase !== 'lobby') throw new DomainError('WRONG_PHASE', 'La partida ya comenzó.');
  const conditions = startConditions(doc, presence, now);
  if (!conditions.ok) {
    throw new DomainError('WRONG_PHASE', conditions.missingPlayers > 0
      ? `Se necesitan al menos ${sharedConfig.MIN_PLAYERS} participantes para iniciar.`
      : `Esperando la conexión de: ${conditions.disconnected.join(', ')}.`);
  }
  const settings = settingsOf(doc);
  assertCapacity(settings);
  doc.series = {
    total: settings.rounds,
    current: 1,
    complete: false,
    seated: [],
    usedQuestions: [],
    usedOrdering: [],
    scores: doc.players.map((p) => ({ playerId: p.id, name: p.name, points: 0, ladderPoints: 0, audiencePoints: 0 })),
  };
  beginRound(doc, now, randomInt);
  doc.lastActivityAt = now;
  return doc;
}

function beginRound(doc, at, randomInt) {
  doc.game = {
    gameId: newGameId(),
    phaseStartedAt: at,
    phaseEndsAt: null,
    fastest: null,
    ladder: null,
    predictions: {},
    audience: null,
    friend: null,
    lifeline: null,
    pausedRemainingMs: null,
    reveal: null,
    roundEnd: null,
  };
  startFastest(doc, at, randomInt, 1);
}

/* ---------- Dedo más rápido (RF-003) ---------- */

function pickOrdering(doc, randomInt) {
  const all = bank.getBank(settingsOf(doc).bank).ordering;
  let pool = all.filter((o) => !doc.series.usedOrdering.includes(o.id));
  if (pool.length === 0) pool = all; // se agotaron: se reutilizan (no afecta a la escalera)
  const chosen = pool[randomInt(pool.length)];
  doc.series.usedOrdering.push(chosen.id);
  return chosen;
}

function startFastest(doc, at, randomInt, attempt) {
  const ordering = pickOrdering(doc, randomInt);
  // Se muestran los elementos desordenados; `correct` guarda los índices mostrados en el orden correcto.
  const display = shuffle([0, 1, 2, 3], randomInt);
  const startsAt = at + mconfig.FASTEST_COUNTDOWN_SECONDS * SECOND;
  doc.game.fastest = {
    attempt,
    orderingId: ordering.id,
    items: display.map((i) => ordering.items[i]),
    correct: [0, 1, 2, 3].map((i) => display.indexOf(i)),
    startsAt,
    answers: {},
    result: null,
  };
  doc.phase = 'fastest';
  doc.game.phaseStartedAt = at;
  doc.game.phaseEndsAt = startsAt + mconfig.FASTEST_SECONDS * SECOND;
}

function submitOrder(doc, { actorId, gameId, order, now, randomInt = crypto.randomInt }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['fastest'], 'La prueba de velocidad no está abierta.');
  const f = doc.game.fastest;
  if (now < f.startsAt) throw new DomainError('WRONG_PHASE', 'Todavía no empieza: espera la cuenta atrás.');
  if (!Array.isArray(order) || order.length !== 4 || [...order].sort().join() !== '0,1,2,3' || !order.every(Number.isInteger)) {
    throw new DomainError('INVALID_ORDER', 'Ordena los cuatro elementos antes de confirmar.');
  }
  if (Object.hasOwn(f.answers, actorId)) throw new DomainError('ALREADY_ANSWERED', 'Ya enviaste tu orden.');
  // El tiempo lo mide el servidor desde el inicio común (ADR-0007).
  f.answers[actorId] = { order: [...order], ms: now - f.startsAt };
  doc.lastActivityAt = now;
  if (Object.keys(f.answers).length >= doc.players.length) resolveFastest(doc, now, randomInt);
  return doc;
}

function positionsCorrect(order, correct) {
  return order.reduce((n, value, i) => n + (value === correct[i] ? 1 : 0), 0);
}

function resolveFastest(doc, at, randomInt) {
  const f = doc.game.fastest;
  const rows = doc.players.map((p) => {
    const a = f.answers[p.id];
    const positions = a ? positionsCorrect(a.order, f.correct) : 0;
    return { playerId: p.id, name: p.name, answered: Boolean(a), positions, correct: positions === 4, ms: a ? a.ms : null };
  });
  // Rotación (D-03): quien ya se sentó no vuelve mientras haya otros sin sentarse.
  const notSeated = doc.players.filter((p) => !doc.series.seated.includes(p.id)).map((p) => p.id);
  const eligibleIds = notSeated.length > 0 ? notSeated : doc.players.map((p) => p.id);
  const eligible = rows.filter((r) => eligibleIds.includes(r.playerId));
  const fastestOf = (list) => {
    const best = Math.min(...list.map((r) => r.ms));
    const tied = list.filter((r) => r.ms === best);
    return tied[randomInt(tied.length)];
  };

  let winner = null;
  let repeat = false;
  const correct = eligible.filter((r) => r.correct);
  if (correct.length > 0) {
    winner = fastestOf(correct);
  } else if (f.attempt === 1) {
    repeat = true;
  } else {
    const answered = eligible.filter((r) => r.answered);
    if (answered.length > 0) {
      const most = Math.max(...answered.map((r) => r.positions));
      winner = fastestOf(answered.filter((r) => r.positions === most));
    } else {
      winner = eligible[randomInt(eligible.length)];
    }
  }
  f.result = {
    rows,
    winnerId: winner ? winner.playerId : null,
    repeat,
    rotationApplied: notSeated.length > 0 && notSeated.length < doc.players.length,
    winnerByRule: Boolean(winner) && !winner.correct,
  };
  setPhase(doc, 'fastestResult', at, mconfig.FASTEST_RESULT_SECONDS);
}

function afterFastestResult(doc, at, randomInt) {
  const f = doc.game.fastest;
  if (f.result.repeat) {
    startFastest(doc, at, randomInt, f.attempt + 1);
    return;
  }
  enterLadder(doc, f.result.winnerId, at, randomInt);
}

/* ---------- Silla caliente y escalera (RF-004) ---------- */

function enterLadder(doc, contestantId, at, randomInt) {
  const settings = settingsOf(doc);
  const plan = bank.difficultyPlan(settings.ladder);
  const pool = bank.getBank(settings.bank).questions.filter((q) => !doc.series.usedQuestions.includes(q.id));
  const byDifficulty = { 1: [], 2: [], 3: [] };
  for (const q of shuffle(pool, randomInt)) byDifficulty[q.difficulty].push(q.id);
  const questionIds = plan.map((d) => byDifficulty[d].shift());
  if (questionIds.some((id) => !id)) throw new DomainError('INVALID_SETTINGS', 'No quedan preguntas suficientes en el banco.');
  doc.series.usedQuestions.push(...questionIds);
  doc.series.seated.push(contestantId);
  doc.game.ladder = {
    contestantId,
    size: settings.ladder,
    level: 1,
    questionIds,
    values: bank.ladderValues(settings.ladder),
    safe: bank.safeLevels(settings.ladder),
    banked: 0, // puntos de la última pregunta acertada
    secured: 0, // puntos del último seguro alcanzado
    lifelines: { fifty: false, audience: false, friend: false },
    current: null,
    outcome: null,
  };
  startQuestion(doc, at, randomInt);
}

function startQuestion(doc, at, randomInt) {
  const ladder = doc.game.ladder;
  const q = bank.questionById(ladder.questionIds[ladder.level - 1]);
  const display = shuffle([0, 1, 2, 3], randomInt);
  ladder.current = {
    questionId: q.id,
    difficulty: q.difficulty,
    options: display.map((i) => q.options[i]),
    answer: display.indexOf(q.answer),
    removed: [],
  };
  doc.game.predictions = {};
  doc.game.audience = null;
  doc.game.friend = null;
  doc.game.lifeline = null;
  doc.game.pausedRemainingMs = null;
  doc.game.reveal = null;
  const fixed = settingsOf(doc).questionSeconds;
  setPhase(doc, 'question', at, fixed || mconfig.PROGRESSIVE_SECONDS[q.difficulty]);
}

function assertContestant(doc, actorId) {
  if (!doc.game.ladder || doc.game.ladder.contestantId !== actorId) {
    throw new DomainError('NOT_CONTESTANT', 'Solo quien está en la silla caliente puede hacer esto.');
  }
}

function confirmAnswer(doc, { actorId, gameId, option, now }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question'], 'Ahora no se puede responder.');
  assertContestant(doc, actorId);
  assertOption(option, doc.game.ladder.current.removed);
  resolveAnswer(doc, option, now, 'answer');
  doc.lastActivityAt = now;
  return doc;
}

function walkAway(doc, { actorId, gameId, now }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question'], 'Solo puedes retirarte mientras respondes una pregunta.');
  assertContestant(doc, actorId);
  resolveAnswer(doc, null, now, 'walk');
  doc.lastActivityAt = now;
  return doc;
}

/** El anfitrión termina la escalera (por ejemplo, concursante desconectado): conserva el seguro. */
function endLadder(doc, { actorId, gameId, now }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question', 'lifeline'], 'No hay una pregunta en curso.');
  resolveAnswer(doc, null, now, 'ended');
  doc.lastActivityAt = now;
  return doc;
}

/**
 * Resuelve la pregunta en curso. `kind`: 'answer' | 'timeout' | 'walk' | 'ended'.
 * Puntúa las predicciones del público (+1 por acierto) salvo al retirarse o terminar.
 */
function resolveAnswer(doc, option, at, kind) {
  const g = doc.game;
  const ladder = g.ladder;
  const cur = ladder.current;
  const correct = kind === 'answer' && option === cur.answer;

  const counts = [0, 0, 0, 0];
  const hits = [];
  for (const [playerId, pick] of Object.entries(g.predictions)) {
    if (playerId === ladder.contestantId || !doc.players.some((p) => p.id === playerId)) continue;
    counts[pick] += 1;
    if (pick === cur.answer && (kind === 'answer' || kind === 'timeout')) {
      hits.push(playerId);
      const s = scoreOf(doc, playerId);
      s.audiencePoints += 1;
      s.points += 1;
    }
  }

  let result;
  if (kind === 'walk') {
    result = 'walk';
    ladder.outcome = { kind: 'walk', level: ladder.level, points: ladder.banked };
  } else if (kind === 'ended') {
    result = 'ended';
    ladder.outcome = { kind: 'ended', level: ladder.level, points: ladder.secured };
  } else if (correct) {
    result = 'correct';
    ladder.banked = ladder.values[ladder.level - 1];
    if (ladder.safe.includes(ladder.level)) ladder.secured = ladder.banked;
    if (ladder.level === ladder.size) ladder.outcome = { kind: 'complete', level: ladder.level, points: ladder.banked };
  } else {
    result = kind === 'timeout' ? 'timeout' : 'wrong';
    ladder.outcome = { kind: result, level: ladder.level, points: ladder.secured };
  }

  g.reveal = { result, chosen: option, correct: cur.answer, counts, hits };
  g.lifeline = null;
  setPhase(doc, 'reveal', at, mconfig.REVEAL_SECONDS);
}

/** «Siguiente» tras la revelación: concursante o anfitrión. */
function nextStep(doc, { actorId, gameId, now, randomInt = crypto.randomInt }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['reveal'], 'No hay una respuesta que cerrar.');
  if (actorId !== doc.hostId && actorId !== doc.game.ladder.contestantId) {
    throw new DomainError('NOT_CONTESTANT', 'Solo el concursante o el anfitrión pueden continuar.');
  }
  afterReveal(doc, now, randomInt);
  doc.lastActivityAt = now;
  return doc;
}

function afterReveal(doc, at, randomInt) {
  const ladder = doc.game.ladder;
  if (!ladder.outcome) {
    ladder.level += 1;
    startQuestion(doc, at, randomInt);
    return;
  }
  const s = scoreOf(doc, ladder.contestantId);
  if (s) {
    s.ladderPoints += ladder.outcome.points;
    s.points += ladder.outcome.points;
  }
  const isLast = doc.series.current >= doc.series.total;
  doc.game.roundEnd = { isLast };
  setPhase(doc, 'roundEnd', at, mconfig.ROUND_BREAK_SECONDS);
}

/** «Continuar» del anfitrión en el fin de ronda. */
function continueSeries(doc, { actorId, gameId, now, randomInt = crypto.randomInt }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['roundEnd'], 'La ronda todavía no terminó.');
  nextRoundOrFinish(doc, now, randomInt);
  doc.lastActivityAt = now;
  return doc;
}

function nextRoundOrFinish(doc, at, randomInt) {
  if (doc.series.current >= doc.series.total) {
    doc.series.complete = true;
    setPhase(doc, 'finished', at, null);
    return;
  }
  doc.series.current += 1;
  beginRound(doc, at, randomInt);
}

/* ---------- Comodines (RF-005) ---------- */

function fiftyFifty(doc, { actorId, gameId, now, randomInt = crypto.randomInt }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question'], 'Los comodines se usan durante la pregunta.');
  assertContestant(doc, actorId);
  const ladder = doc.game.ladder;
  if (ladder.lifelines.fifty) throw new DomainError('LIFELINE_USED', 'Ya usaste el 50:50.');
  const wrong = [0, 1, 2, 3].filter((i) => i !== ladder.current.answer);
  ladder.current.removed = shuffle(wrong, randomInt).slice(0, 2).sort();
  ladder.lifelines.fifty = true;
  // Las predicciones sobre opciones eliminadas se descartan.
  for (const [pid, pick] of Object.entries(doc.game.predictions)) {
    if (ladder.current.removed.includes(pick)) delete doc.game.predictions[pid];
  }
  doc.lastActivityAt = now;
  return doc;
}

function pauseForLifeline(doc, kind, at, seconds) {
  doc.game.pausedRemainingMs = Math.max(SECOND, doc.game.phaseEndsAt - at);
  doc.game.lifeline = kind;
  setPhase(doc, 'lifeline', at, seconds);
}

function askAudience(doc, { actorId, gameId, now }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question'], 'Los comodines se usan durante la pregunta.');
  assertContestant(doc, actorId);
  const ladder = doc.game.ladder;
  if (ladder.lifelines.audience) throw new DomainError('LIFELINE_USED', 'Ya consultaste al público.');
  ladder.lifelines.audience = true;
  pauseForLifeline(doc, 'audience', now, mconfig.AUDIENCE_SECONDS);
  doc.lastActivityAt = now;
  return doc;
}

function callFriend(doc, { actorId, gameId, targetId, now }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question'], 'Los comodines se usan durante la pregunta.');
  assertContestant(doc, actorId);
  const ladder = doc.game.ladder;
  if (ladder.lifelines.friend) throw new DomainError('LIFELINE_USED', 'Ya usaste la llamada.');
  if (typeof targetId !== 'string' || targetId === actorId || !doc.players.some((p) => p.id === targetId)) {
    throw new DomainError('INVALID_TARGET', 'Elige a otra persona de la sala para llamar.');
  }
  ladder.lifelines.friend = true;
  doc.game.friend = { playerId: targetId, name: nameOf(doc, targetId), option: null, comment: null, answered: false };
  pauseForLifeline(doc, 'friend', now, mconfig.FRIEND_SECONDS);
  doc.lastActivityAt = now;
  return doc;
}

function validateComment(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') throw new DomainError('INVALID_COMMENT', 'Comentario inválido.');
  const text = normalizeSpaces(raw);
  if (text === '') return null;
  if (graphemeCount(text) > mconfig.FRIEND_COMMENT_MAX || hasControlChars(text)) {
    throw new DomainError('INVALID_COMMENT', `El comentario admite hasta ${mconfig.FRIEND_COMMENT_MAX} caracteres.`);
  }
  return text;
}

function friendSuggest(doc, { actorId, gameId, option, comment, now }) {
  assertCurrentGame(doc, gameId);
  if (doc.phase !== 'lifeline' || doc.game.lifeline !== 'friend') throw new DomainError('WRONG_PHASE', 'La llamada ya terminó.');
  const friend = doc.game.friend;
  if (friend.playerId !== actorId) throw new DomainError('NOT_FRIEND', 'Solo la persona llamada puede responder.');
  assertOption(option, doc.game.ladder.current.removed);
  friend.option = option;
  friend.comment = validateComment(comment);
  friend.answered = true;
  resumeQuestion(doc, now);
  doc.lastActivityAt = now;
  return doc;
}

function resumeQuestion(doc, at) {
  const g = doc.game;
  if (g.lifeline === 'audience') {
    const counts = [0, 0, 0, 0];
    for (const [pid, pick] of Object.entries(g.predictions)) {
      if (pid !== g.ladder.contestantId) counts[pick] += 1;
    }
    g.audience = { counts, total: counts.reduce((a, b) => a + b, 0) };
  }
  const remaining = g.pausedRemainingMs ?? SECOND * 10;
  g.lifeline = null;
  g.pausedRemainingMs = null;
  doc.phase = 'question';
  g.phaseStartedAt = at;
  g.phaseEndsAt = at + remaining;
}

/* ---------- Público (RF-006) ---------- */

function predict(doc, { actorId, gameId, option, now }) {
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question', 'lifeline'], 'Ahora no se puede predecir.');
  if (doc.game.ladder.contestantId === actorId) throw new DomainError('NOT_AUDIENCE', 'Quien está en la silla caliente responde con «Confirmar respuesta».');
  assertOption(option, doc.game.ladder.current.removed);
  doc.game.predictions[actorId] = option;
  doc.lastActivityAt = now;
  return doc;
}

/* ---------- Reinicio ---------- */

function resetGame(doc, { actorId, gameId, now }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  if (doc.phase === 'lobby') throw new DomainError('WRONG_PHASE', 'No hay una partida en curso.');
  doc.phase = 'lobby';
  doc.game = null;
  doc.series = null;
  doc.lastActivityAt = now;
  return doc;
}

function playAgain(doc, ctx) {
  if (doc.phase !== 'finished') throw new DomainError('WRONG_PHASE', 'La serie todavía no terminó.');
  return resetGame(doc, ctx);
}

/* ---------- Vencimientos ---------- */

function isDue(doc, now) {
  return Boolean(doc.game && doc.game.phaseEndsAt !== null && now >= doc.game.phaseEndsAt);
}

function advance(doc, now, randomInt = crypto.randomInt) {
  let changed = false;
  for (let step = 0; step < sharedConfig.ADVANCE_MAX_STEPS && isDue(doc, now); step += 1) {
    const dueAt = doc.game.phaseEndsAt;
    switch (doc.phase) {
      case 'fastest':
        resolveFastest(doc, dueAt, randomInt);
        break;
      case 'fastestResult':
        afterFastestResult(doc, dueAt, randomInt);
        break;
      case 'question':
        resolveAnswer(doc, null, dueAt, 'timeout'); // D-05: el tiempo agotado cuenta como fallo
        break;
      case 'lifeline':
        resumeQuestion(doc, dueAt);
        break;
      case 'reveal':
        afterReveal(doc, dueAt, randomInt);
        break;
      case 'roundEnd':
        nextRoundOrFinish(doc, dueAt, randomInt);
        break;
      default:
        return changed;
    }
    changed = true;
  }
  return changed;
}

module.exports = {
  settingsOf,
  validateSettings,
  saveSettings,
  startGame,
  submitOrder,
  confirmAnswer,
  walkAway,
  endLadder,
  nextStep,
  continueSeries,
  fiftyFifty,
  askAudience,
  callFriend,
  friendSuggest,
  predict,
  resetGame,
  playAgain,
  isDue,
  advance,
};
