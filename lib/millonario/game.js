'use strict';

/**
 * Millonario Ágil: reglas (SPEC-FEAT-012).
 *
 *   lobby → selecting → intro → question ⇄ lifeline → answer → question (acierto)
 *                ↑                                        ↘ selecting (fallo o tiempo agotado)
 *                └──────────── forceChange ─────────────── ↘ finished (sin jugadores o «Finalizar»)
 *
 * El anfitrión es presentador: no juega. Cada participante tiene un turno: responde
 * preguntas hasta fallar o completar la escalera. Funciones puras sobre el documento
 * de sala: el reloj y la aleatoriedad llegan como argumentos.
 */

const crypto = require('node:crypto');
const sharedConfig = require('../config');
const { DomainError } = require('../room');
const { isConnected, newGameId } = require('../game');
const { normalizeSpaces, graphemeCount, hasControlChars } = require('../text');
const mconfig = require('./config');
const bank = require('./bank');

const SECOND = 1000;
const ACTIVE = ['selecting', 'intro', 'question', 'lifeline', 'answer'];

/* ---------- Configuración ---------- */

function settingsOf(doc) {
  return { ...mconfig.DEFAULT_SETTINGS, ...(doc.settings || {}) };
}

function invalid(message = 'Configuración de partida inválida.') {
  return new DomainError('INVALID_SETTINGS', message);
}

function validateSettings(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw invalid();
  for (const key of Object.keys(payload)) if (!Object.hasOwn(mconfig.SETTINGS_OPTIONS, key)) throw invalid();
  const result = { ...mconfig.DEFAULT_SETTINGS };
  if (payload.categories !== undefined) {
    const list = payload.categories;
    if (!Array.isArray(list) || list.length === 0) throw invalid('Elige al menos una categoría de preguntas.');
    if (list.some((c) => !mconfig.SETTINGS_OPTIONS.categories.includes(c)) || new Set(list).size !== list.length) throw invalid();
    result.categories = mconfig.SETTINGS_OPTIONS.categories.filter((c) => list.includes(c)); // orden canónico
  }
  for (const key of ['ladder', 'questionSeconds']) {
    if (payload[key] === undefined) continue;
    const value = Number(payload[key]);
    if (!mconfig.SETTINGS_OPTIONS[key].includes(value)) throw invalid('Valor de configuración no permitido: elige uno de la lista.');
    result[key] = value;
  }
  return result;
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
    throw new DomainError('STALE_GAME', 'Esa acción es de un turno que ya terminó o se reinició.');
  }
}

function assertPhase(doc, phases, message) {
  if (!phases.includes(doc.phase)) throw new DomainError('WRONG_PHASE', message);
}

function assertNotPaused(doc) {
  if (doc.game && doc.game.paused) throw new DomainError('PAUSED', 'La partida está en pausa.');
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

function participants(doc) {
  return doc.players.filter((p) => p.id !== doc.hostId);
}

function scoreOf(doc, playerId) {
  return doc.match.scores.find((s) => s.playerId === playerId);
}

function assertOption(value, removed = []) {
  if (!Number.isInteger(value) || value < 0 || value > 3) throw new DomainError('INVALID_ANSWER', 'Elige una opción de la A a la D.');
  if (removed.includes(value)) throw new DomainError('INVALID_ANSWER', 'Esa opción fue eliminada por el 50:50.');
}

/** Orden del ranking: puntaje, luego aciertos y luego menos tiempo usado. */
function compareScores(a, b) {
  return b.points - a.points || b.correct - a.correct || a.timeMs - b.timeMs;
}

function ranking(doc) {
  const scores = doc.match ? doc.match.scores : [];
  const sorted = [...scores].sort((a, b) => compareScores(a, b) || a.name.localeCompare(b.name, 'es'));
  return sorted.map((s) => ({ ...s, rank: 1 + scores.filter((o) => compareScores(o, s) < 0).length }));
}

/* ---------- Inicio (el anfitrión no juega) ---------- */

function startConditions(doc, presence, now) {
  const list = participants(doc);
  const disconnected = list.filter((p) => !isConnected(presence, p.id, now)).map((p) => p.name);
  const missingPlayers = Math.max(0, mconfig.MIN_PLAYERS - list.length);
  return { ok: missingPlayers === 0 && disconnected.length === 0, missingPlayers, disconnected, min: mconfig.MIN_PLAYERS, max: mconfig.MAX_PLAYERS };
}

function startGame(doc, { actorId, presence, now, randomInt = crypto.randomInt }) {
  assertHost(doc, actorId, 'Solo el anfitrión puede iniciar la partida.');
  if (doc.phase !== 'lobby') throw new DomainError('WRONG_PHASE', 'La partida ya comenzó.');
  const conditions = startConditions(doc, presence, now);
  if (!conditions.ok) {
    throw new DomainError('WRONG_PHASE', conditions.missingPlayers > 0
      ? `Se necesitan al menos ${mconfig.MIN_PLAYERS} participantes, sin contar al anfitrión.`
      : `Esperando la conexión de: ${conditions.disconnected.join(', ')}.`);
  }
  doc.match = {
    startedAt: now,
    complete: false,
    usedQuestions: [],
    history: [],
    turns: 0,
    scores: participants(doc).map((p) => ({
      playerId: p.id, name: p.name, points: 0, correct: 0, timeMs: 0, status: 'waiting', level: 0, category: '', endedAt: null, reason: null,
    })),
  };
  doc.game = null;
  beginSelection(doc, now, randomInt);
  doc.lastActivityAt = now;
  return doc;
}

/* ---------- Selección aleatoria del concursante ---------- */

function beginSelection(doc, at, randomInt) {
  const waiting = doc.match.scores.filter((s) => s.status === 'waiting');
  if (waiting.length === 0) {
    finishMatch(doc, at);
    return;
  }
  const chosen = waiting[randomInt(waiting.length)];
  doc.match.turns += 1;
  doc.game = {
    gameId: newGameId(),
    phaseStartedAt: at,
    phaseEndsAt: null,
    paused: null,
    // Para la animación: nombres disponibles (no revela al elegido).
    candidates: shuffle(waiting.map((s) => s.name), randomInt),
    contestantId: chosen.playerId,
    ladder: null,
    votes: {},
    audience: null,
    friend: null,
    lifeline: null,
    pausedRemainingMs: null,
    questionSeconds: settingsOf(doc).questionSeconds,
    answer: null,
  };
  setPhase(doc, 'selecting', at, mconfig.SELECTING_SECONDS);
}

function afterSelecting(doc, at) {
  scoreOf(doc, doc.game.contestantId).status = 'playing';
  setPhase(doc, 'intro', at, mconfig.INTRO_SECONDS);
}

function enterLadder(doc, at, randomInt) {
  const size = settingsOf(doc).ladder;
  doc.game.ladder = {
    size,
    level: 1,
    values: bank.ladderValues(size),
    plan: bank.difficultyPlan(size),
    lifelines: { fifty: false, audience: false, friend: false },
    current: null,
  };
  startQuestion(doc, at, randomInt);
}

/* ---------- Preguntas ---------- */

function startQuestion(doc, at, randomInt, exclude = []) {
  const g = doc.game;
  const ladder = g.ladder;
  const { question } = bank.pickQuestion({
    categories: settingsOf(doc).categories,
    difficulty: ladder.plan[ladder.level - 1],
    used: doc.match.usedQuestions,
    randomInt,
    exclude,
  });
  if (!doc.match.usedQuestions.includes(question.id)) doc.match.usedQuestions.push(question.id);
  const display = shuffle([0, 1, 2, 3], randomInt);
  ladder.current = {
    questionId: question.id,
    category: question.category,
    difficulty: question.difficulty,
    options: display.map((i) => question.options[i]),
    answer: display.indexOf(question.answer),
    removed: [],
  };
  g.votes = {};
  g.audience = null;
  g.friend = null;
  g.lifeline = null;
  g.pausedRemainingMs = null;
  g.answer = null;
  setPhase(doc, 'question', at, g.questionSeconds);
}

function assertContestant(doc, actorId) {
  if (!doc.game || doc.game.contestantId !== actorId) {
    throw new DomainError('NOT_CONTESTANT', 'Solo el concursante puede hacer esto.');
  }
}

function confirmAnswer(doc, { actorId, gameId, option, now }) {
  assertCurrentGame(doc, gameId);
  assertNotPaused(doc);
  assertPhase(doc, ['question'], 'Ahora no se puede responder.');
  assertContestant(doc, actorId);
  assertOption(option, doc.game.ladder.current.removed);
  resolveAnswer(doc, option, now, 'answer');
  doc.lastActivityAt = now;
  return doc;
}

/** Tiempo usado en la pregunta en curso (sin contar pausas ni comodines). */
function usedMs(doc, at) {
  const total = doc.game.questionSeconds * SECOND;
  const remaining = Math.max(0, (doc.game.phaseEndsAt ?? at) - at);
  return Math.min(total, Math.max(0, total - remaining));
}

/** `kind`: 'answer' | 'timeout'. */
function resolveAnswer(doc, option, at, kind) {
  const g = doc.game;
  const ladder = g.ladder;
  const cur = ladder.current;
  const score = scoreOf(doc, g.contestantId);
  const correct = kind === 'answer' && option === cur.answer;
  score.timeMs += kind === 'timeout' ? g.questionSeconds * SECOND : usedMs(doc, at);
  score.level = ladder.level;
  score.category = bank.categoryLabel(cur.category);

  let result;
  let pointsWon = 0;
  let turnEnded = false;
  if (correct) {
    pointsWon = ladder.values[ladder.level - 1];
    score.points += pointsWon;
    score.correct += 1;
    result = 'correct';
    if (ladder.level === ladder.size) {
      turnEnded = true;
      endTurn(doc, at, 'complete');
    }
  } else {
    result = kind === 'timeout' ? 'timeout' : 'wrong';
    turnEnded = true;
    endTurn(doc, at, result);
  }
  g.answer = { result, chosen: option, correct: cur.answer, pointsWon, turnEnded };
  g.lifeline = null;
  setPhase(doc, 'answer', at, correct && !turnEnded ? mconfig.CORRECT_SECONDS : mconfig.WRONG_SECONDS);
}

/** Cierra el turno del concursante y lo registra en el historial. */
function endTurn(doc, at, reason) {
  const score = scoreOf(doc, doc.game.contestantId);
  if (!score || score.status === 'done') return;
  score.status = 'done';
  score.endedAt = at;
  score.reason = reason;
  doc.match.history.unshift({
    playerId: score.playerId,
    name: score.name,
    points: score.points,
    correct: score.correct,
    level: score.level,
    category: score.category,
    timeMs: score.timeMs,
    reason,
    at,
  });
}

function afterAnswer(doc, at, randomInt) {
  const g = doc.game;
  if (g.answer && g.answer.turnEnded) {
    beginSelection(doc, at, randomInt);
    return;
  }
  g.ladder.level += 1;
  startQuestion(doc, at, randomInt);
}

/* ---------- Comodines ---------- */

function fiftyFifty(doc, { actorId, gameId, now, randomInt = crypto.randomInt }) {
  assertCurrentGame(doc, gameId);
  assertNotPaused(doc);
  assertPhase(doc, ['question'], 'Los comodines se usan durante la pregunta.');
  assertContestant(doc, actorId);
  const ladder = doc.game.ladder;
  if (ladder.lifelines.fifty) throw new DomainError('LIFELINE_USED', 'Ya usaste el 50:50.');
  const wrong = [0, 1, 2, 3].filter((i) => i !== ladder.current.answer);
  ladder.current.removed = shuffle(wrong, randomInt).slice(0, 2).sort();
  ladder.lifelines.fifty = true;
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
  assertNotPaused(doc);
  assertPhase(doc, ['question'], 'Los comodines se usan durante la pregunta.');
  assertContestant(doc, actorId);
  const ladder = doc.game.ladder;
  if (ladder.lifelines.audience) throw new DomainError('LIFELINE_USED', 'Ya consultaste al público.');
  ladder.lifelines.audience = true;
  doc.game.votes = {};
  pauseForLifeline(doc, 'audience', now, mconfig.AUDIENCE_SECONDS);
  doc.lastActivityAt = now;
  return doc;
}

function audienceVote(doc, { actorId, gameId, option, now }) {
  assertCurrentGame(doc, gameId);
  assertNotPaused(doc);
  if (doc.phase !== 'lifeline' || doc.game.lifeline !== 'audience') throw new DomainError('WRONG_PHASE', 'La consulta al público ya terminó.');
  if (actorId === doc.game.contestantId || actorId === doc.hostId) throw new DomainError('NOT_AUDIENCE', 'Solo vota el público.');
  assertOption(option, doc.game.ladder.current.removed);
  doc.game.votes[actorId] = option;
  doc.lastActivityAt = now;
  return doc;
}

function callFriend(doc, { actorId, gameId, targetId, now }) {
  assertCurrentGame(doc, gameId);
  assertNotPaused(doc);
  assertPhase(doc, ['question'], 'Los comodines se usan durante la pregunta.');
  assertContestant(doc, actorId);
  const ladder = doc.game.ladder;
  if (ladder.lifelines.friend) throw new DomainError('LIFELINE_USED', 'Ya usaste la llamada.');
  const target = participants(doc).find((p) => p.id === targetId);
  if (typeof targetId !== 'string' || targetId === actorId || !target) {
    throw new DomainError('INVALID_TARGET', 'Elige a otro participante para llamar.');
  }
  ladder.lifelines.friend = true;
  doc.game.friend = { playerId: targetId, name: target.name, option: null, comment: null, answered: false };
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
  assertNotPaused(doc);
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
    for (const pick of Object.values(g.votes)) counts[pick] += 1;
    g.audience = { counts, total: counts.reduce((a, b) => a + b, 0) };
  }
  const remaining = g.pausedRemainingMs ?? SECOND * 10;
  g.lifeline = null;
  g.pausedRemainingMs = null;
  doc.phase = 'question';
  g.phaseStartedAt = at;
  g.phaseEndsAt = at + remaining;
}

/* ---------- Consola del anfitrión ---------- */

function pause(doc, { actorId, gameId, now }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ACTIVE, 'No hay una partida en curso.');
  if (doc.game.paused) throw new DomainError('PAUSED', 'La partida ya está en pausa.');
  doc.game.paused = { remainingMs: doc.game.phaseEndsAt ? Math.max(SECOND, doc.game.phaseEndsAt - now) : null, at: now };
  doc.game.phaseEndsAt = null; // sin plazo: nada vence mientras dure la pausa
  doc.lastActivityAt = now;
  return doc;
}

function resume(doc, { actorId, gameId, now }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  if (!doc.game.paused) throw new DomainError('WRONG_PHASE', 'La partida no está en pausa.');
  const { remainingMs } = doc.game.paused;
  doc.game.paused = null;
  doc.game.phaseStartedAt = now;
  doc.game.phaseEndsAt = remainingMs ? now + remainingMs : null;
  doc.lastActivityAt = now;
  return doc;
}

/** Saltar pregunta: otra de la misma dificultad, sin puntos ni tiempo para el concursante. */
function skipQuestion(doc, { actorId, gameId, now, randomInt = crypto.randomInt }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['question', 'lifeline'], 'Solo se puede saltar una pregunta en curso.');
  const current = doc.game.ladder.current.questionId;
  doc.game.paused = null;
  startQuestion(doc, now, randomInt, [current]);
  doc.lastActivityAt = now;
  return doc;
}

/** Forzar cambio de concursante: termina el turno (conserva los puntos) y sortea otro. */
function forceChange(doc, { actorId, gameId, now, randomInt = crypto.randomInt }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ['intro', 'question', 'lifeline', 'answer'], 'No hay un concursante en turno.');
  const score = scoreOf(doc, doc.game.contestantId);
  if (score.status === 'playing') {
    if (doc.game.ladder) {
      score.level = Math.max(score.level, doc.game.ladder.level);
      if (!score.category && doc.game.ladder.current) score.category = bank.categoryLabel(doc.game.ladder.current.category);
    }
    endTurn(doc, now, 'forced');
  }
  beginSelection(doc, now, randomInt);
  doc.lastActivityAt = now;
  return doc;
}

function finishMatch(doc, at) {
  if (doc.game && doc.game.contestantId) {
    const score = scoreOf(doc, doc.game.contestantId);
    if (score && score.status === 'playing') endTurn(doc, at, 'finished');
  }
  doc.match.complete = true;
  if (!doc.game) doc.game = { gameId: newGameId(), phaseStartedAt: at, phaseEndsAt: null, paused: null, contestantId: null };
  doc.game.paused = null;
  doc.phase = 'finished';
  doc.game.phaseStartedAt = at;
  doc.game.phaseEndsAt = null;
}

function finishGame(doc, { actorId, gameId, now }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  assertPhase(doc, ACTIVE, 'No hay una partida en curso.');
  finishMatch(doc, now);
  doc.lastActivityAt = now;
  return doc;
}

/** «Siguiente» manual del anfitrión tras mostrar una respuesta. */
function nextStep(doc, { actorId, gameId, now, randomInt = crypto.randomInt }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  assertNotPaused(doc);
  assertPhase(doc, ['answer', 'intro', 'selecting'], 'Ahora no hay nada que adelantar.');
  advanceOne(doc, now, randomInt);
  doc.lastActivityAt = now;
  return doc;
}

function resetGame(doc, { actorId, gameId, now }) {
  assertHost(doc, actorId);
  assertCurrentGame(doc, gameId);
  if (doc.phase === 'lobby') throw new DomainError('WRONG_PHASE', 'No hay una partida en curso.');
  doc.phase = 'lobby';
  doc.game = null;
  doc.match = null;
  doc.lastActivityAt = now;
  return doc;
}

function playAgain(doc, ctx) {
  if (doc.phase !== 'finished') throw new DomainError('WRONG_PHASE', 'La partida todavía no terminó.');
  return resetGame(doc, ctx);
}

/* ---------- Vencimientos ---------- */

function isDue(doc, now) {
  return Boolean(doc.game && !doc.game.paused && doc.game.phaseEndsAt !== null && now >= doc.game.phaseEndsAt);
}

function advanceOne(doc, at, randomInt) {
  switch (doc.phase) {
    case 'selecting':
      afterSelecting(doc, at);
      return true;
    case 'intro':
      enterLadder(doc, at, randomInt);
      return true;
    case 'question':
      resolveAnswer(doc, null, at, 'timeout'); // el tiempo agotado cuenta como respuesta incorrecta
      return true;
    case 'lifeline':
      resumeQuestion(doc, at);
      return true;
    case 'answer':
      afterAnswer(doc, at, randomInt);
      return true;
    default:
      return false;
  }
}

function advance(doc, now, randomInt = crypto.randomInt) {
  let changed = false;
  for (let step = 0; step < sharedConfig.ADVANCE_MAX_STEPS && isDue(doc, now); step += 1) {
    if (!advanceOne(doc, doc.game.phaseEndsAt, randomInt)) break;
    changed = true;
  }
  return changed;
}

module.exports = {
  settingsOf,
  validateSettings,
  saveSettings,
  startConditions,
  startGame,
  confirmAnswer,
  fiftyFifty,
  askAudience,
  audienceVote,
  callFriend,
  friendSuggest,
  pause,
  resume,
  skipQuestion,
  forceChange,
  finishGame,
  nextStep,
  resetGame,
  playAgain,
  ranking,
  isDue,
  advance,
};
