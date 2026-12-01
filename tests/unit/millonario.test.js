'use strict';

/** Millonario Ágil (SPEC-FEAT-012): banco, anfitrión presentador, sorteo, turnos, consola, comodines y privacidad. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bank = require('../../lib/millonario/bank');
const mconfig = require('../../lib/millonario/config');
const m = require('../../lib/millonario/game');
const { createRoomDoc, addPlayer, DomainError } = require('../../lib/room');
const { projectRoom } = require('../../lib/projection');

const NOW = 1_763_478_000_000;
const S = 1000;
const first = () => 0; // aleatoriedad determinista

function room(names = ['Ana', 'Luis', 'Eva', 'Pablo'], settings = mconfig.DEFAULT_SETTINGS) {
  const [hostName, ...rest] = names;
  const doc = createRoomDoc({ code: 'BCDFG', now: NOW, gameType: 'millonario', settings, host: { id: 'p_0', name: hostName, key: hostName.toLowerCase(), tokenHash: 'h' } });
  rest.forEach((name, i) => addPlayer(doc, { id: `p_${i + 1}`, name, key: name.toLowerCase(), tokenHash: 'h' }, NOW));
  return doc;
}
const presenceOf = (doc, at = NOW) => Object.fromEntries(doc.players.map((p) => [p.id, at]));
const errCode = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof DomainError, e); return e.code; } return null; };
const project = (doc, meId, now = NOW) => projectRoom({ doc, version: 1, presence: presenceOf(doc, now), meId, now, syncMode: 'poll' });
const host = (doc) => ({ actorId: doc.hostId, gameId: doc.game.gameId });

/** Inicia y avanza el sorteo y la presentación hasta la primera pregunta. */
function toQuestion(doc, at = NOW) {
  if (doc.phase === 'lobby') m.startGame(doc, { actorId: doc.hostId, presence: presenceOf(doc, at), now: at, randomInt: first });
  assert.equal(doc.phase, 'selecting');
  m.advance(doc, doc.game.phaseEndsAt, first); // → intro
  assert.equal(doc.phase, 'intro');
  m.advance(doc, doc.game.phaseEndsAt, first); // → question
  assert.equal(doc.phase, 'question');
  return doc.game.phaseStartedAt;
}
const answerOf = (doc) => doc.game.ladder.current.answer;
const wrongOf = (doc) => [0, 1, 2, 3].find((i) => i !== answerOf(doc) && !doc.game.ladder.current.removed.includes(i));
const contestant = (doc) => doc.game.contestantId;

test('banco: 4 categorías de cultura general con 50 preguntas (60/30/10) y 5 ágiles; solo en el servidor', () => {
  assert.deepEqual(bank.validateBanks(), []);
  for (const id of ['musica', 'geografia', 'peliculas', 'historia']) {
    const qs = bank.questionsOf(id);
    assert.equal(qs.length, 50, id);
    assert.deepEqual([1, 2, 3].map((d) => qs.filter((q) => q.difficulty === d).length), [30, 15, 5], id);
  }
  assert.deepEqual(bank.ladderValues(10), [1, 2, 3, 5, 8, 13, 21, 34, 55, 89]);
  // Ningún archivo público contiene preguntas del banco.
  const publicDir = path.join(__dirname, '../../public');
  const publicText = fs.readdirSync(publicDir).filter((f) => /\.(js|html)$/u.test(f)).map((f) => fs.readFileSync(path.join(publicDir, f), 'utf8')).join('\n');
  for (const id of bank.CATEGORY_IDS) {
    for (const q of bank.questionsOf(id).slice(0, 10)) assert.ok(!publicText.includes(q.text), `pregunta en public/: ${q.id}`);
  }
});

test('configuración: categorías, escalera y tiempo validados', () => {
  assert.deepEqual(m.validateSettings({ categories: ['historia', 'musica'], ladder: 5, questionSeconds: 30 }), { categories: ['musica', 'historia'], ladder: 5, questionSeconds: 30 });
  assert.equal(errCode(() => m.validateSettings({ categories: [] })), 'INVALID_SETTINGS');
  assert.equal(errCode(() => m.validateSettings({ categories: ['cocina'] })), 'INVALID_SETTINGS');
  assert.equal(errCode(() => m.validateSettings({ questionSeconds: 31 })), 'INVALID_SETTINGS');
  assert.equal(errCode(() => m.validateSettings({ rounds: 2 })), 'INVALID_SETTINGS');
});

test('el anfitrión no juega: 3 participantes sin contarlo, cupo de 50 y nunca es concursante', () => {
  const small = room(['Ana', 'Luis', 'Eva']);
  const view = project(small, 'p_0');
  assert.equal(view.capacity.count, 2);
  assert.equal(view.canStart.ok, false, 'faltan participantes: el anfitrión no cuenta');
  assert.equal(errCode(() => m.startGame(small, { actorId: 'p_0', presence: presenceOf(small), now: NOW })), 'WRONG_PHASE');

  const names = ['Host', ...Array.from({ length: 50 }, (_, i) => `Jugador ${i + 1}`)];
  const big = room(names);
  assert.equal(big.players.length, 51);
  assert.equal(errCode(() => addPlayer(big, { id: 'extra', name: 'Extra', key: 'extra', tokenHash: 'h' }, NOW)), 'ROOM_FULL');

  const doc = room();
  m.startGame(doc, { actorId: 'p_0', presence: presenceOf(doc), now: NOW, randomInt: first });
  assert.equal(doc.match.scores.some((s) => s.playerId === 'p_0'), false);
  assert.notEqual(contestant(doc), 'p_0');
  assert.equal(project(doc, 'p_0').me.role, 'host');
});

test('sorteo con suspenso: no revela al elegido hasta la presentación', () => {
  const doc = room();
  m.startGame(doc, { actorId: 'p_0', presence: presenceOf(doc), now: NOW, randomInt: () => 1 });
  const selecting = project(doc, 'p_1');
  assert.equal(selecting.phase, 'selecting');
  assert.equal(selecting.selection.candidates.length, 3);
  assert.equal(selecting.contestant, null);
  assert.equal(JSON.stringify(selecting).includes('hotseat'), false);
  m.advance(doc, doc.game.phaseEndsAt, first);
  const intro = project(doc, contestant(doc));
  assert.equal(intro.phase, 'intro');
  assert.equal(intro.me.role, 'contestant');
  assert.equal(intro.contestant.isMe, true);
  assert.deepEqual([intro.contestant.points, intro.contestant.correct], [0, 0]);
});

test('turno: acierta suma puntos y sigue; falla termina, se registra y se sortea otro', () => {
  const doc = room();
  const asked = toQuestion(doc);
  const c1 = contestant(doc);
  const g1 = doc.game.gameId;
  // Nadie (tampoco el anfitrión) recibe la respuesta antes de tiempo.
  for (const meId of ['p_0', 'p_1', 'p_2', 'p_3']) {
    const dto = project(doc, meId);
    assert.equal(dto.answer, null);
    assert.ok(!/"correct":\d/u.test(JSON.stringify(dto.question)), `sin respuesta para ${meId}`);
  }
  assert.equal(errCode(() => m.confirmAnswer(doc, { actorId: 'p_0', gameId: g1, option: 0, now: asked + S })), 'NOT_CONTESTANT');
  m.confirmAnswer(doc, { actorId: c1, gameId: g1, option: answerOf(doc), now: asked + 4 * S });
  assert.equal(doc.phase, 'answer');
  assert.deepEqual([project(doc, 'p_0').answer.result, project(doc, 'p_0').answer.pointsWon], ['correct', 1]);
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.deepEqual([doc.phase, doc.game.ladder.level], ['question', 2]);
  const asked2 = doc.game.phaseStartedAt;
  m.confirmAnswer(doc, { actorId: c1, gameId: g1, option: wrongOf(doc), now: asked2 + 6 * S });
  assert.equal(project(doc, 'p_0').answer.result, 'wrong');
  const score = doc.match.scores.find((s) => s.playerId === c1);
  assert.deepEqual([score.points, score.correct, score.timeMs, score.status], [1, 1, 10 * S, 'done']);
  assert.equal(doc.match.history[0].reason, 'wrong');
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.equal(doc.phase, 'selecting');
  assert.notEqual(doc.game.gameId, g1);
  assert.equal(errCode(() => m.confirmAnswer(doc, { actorId: c1, gameId: g1, option: 0, now: asked2 + 20 * S })), 'STALE_GAME');
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.notEqual(contestant(doc), c1, 'quien ya jugó no vuelve a salir');
});

test('tiempo agotado = respuesta incorrecta con los 30 s contados; sin jugadores disponibles termina la partida', () => {
  const doc = room();
  for (let turn = 0; turn < 3; turn += 1) {
    toQuestion(doc, doc.game ? doc.game.phaseStartedAt : NOW);
    assert.equal(doc.game.phaseEndsAt - doc.game.phaseStartedAt, 30 * S);
    m.advance(doc, doc.game.phaseEndsAt, first); // se acaba el tiempo
    assert.equal(doc.game.answer.result, 'timeout');
    m.advance(doc, doc.game.phaseEndsAt, first); // → siguiente sorteo o final
  }
  assert.equal(doc.phase, 'finished');
  assert.equal(doc.match.complete, true);
  assert.equal(doc.match.history.length, 3);
  assert.ok(doc.match.scores.every((s) => s.timeMs === 30 * S));
});

test('ranking y podio: puntaje, luego aciertos, luego menor tiempo', () => {
  const doc = room();
  m.startGame(doc, { actorId: 'p_0', presence: presenceOf(doc), now: NOW, randomInt: first });
  const [a, b, c] = doc.match.scores;
  Object.assign(a, { points: 10, correct: 4, timeMs: 50 * S });
  Object.assign(b, { points: 10, correct: 4, timeMs: 40 * S });
  Object.assign(c, { points: 10, correct: 5, timeMs: 90 * S });
  const ranked = m.ranking(doc);
  assert.deepEqual(ranked.map((s) => [s.name, s.rank]), [[c.name, 1], [b.name, 2], [a.name, 3]]);
});

test('consola: pausar congela el reloj, reanudar lo respeta; saltar y forzar cambio; finalizar', () => {
  const doc = room();
  const asked = toQuestion(doc);
  const c1 = contestant(doc);
  m.pause(doc, { ...host(doc), now: asked + 10 * S });
  assert.equal(project(doc, 'p_1').paused.remainingMs, 20 * S);
  assert.equal(m.isDue(doc, asked + 999 * S), false, 'en pausa nada vence');
  assert.equal(errCode(() => m.confirmAnswer(doc, { actorId: c1, gameId: doc.game.gameId, option: 0, now: asked + 11 * S })), 'PAUSED');
  assert.equal(errCode(() => m.pause(doc, { actorId: c1, gameId: doc.game.gameId, now: asked })), 'NOT_HOST');
  m.resume(doc, { ...host(doc), now: asked + 100 * S });
  assert.equal(doc.game.phaseEndsAt, asked + 120 * S);

  const before = doc.game.ladder.current.questionId;
  m.skipQuestion(doc, { ...host(doc), now: asked + 101 * S, randomInt: first });
  assert.notEqual(doc.game.ladder.current.questionId, before);
  assert.equal(doc.game.ladder.level, 1, 'saltar no cuenta como acierto ni fallo');

  m.confirmAnswer(doc, { actorId: c1, gameId: doc.game.gameId, option: answerOf(doc), now: asked + 103 * S });
  m.forceChange(doc, { ...host(doc), now: asked + 104 * S, randomInt: first });
  assert.equal(doc.phase, 'selecting');
  const forced = doc.match.history[0];
  assert.deepEqual([forced.reason, forced.points, forced.correct], ['forced', 1, 1]);

  m.finishGame(doc, { ...host(doc), now: asked + 105 * S });
  assert.equal(doc.phase, 'finished');
  assert.equal(project(doc, 'p_2').ranking.length, 3, 'al final todos ven el ranking completo');
  m.playAgain(doc, { ...host(doc), now: asked + 106 * S });
  assert.deepEqual([doc.phase, doc.match], ['lobby', null]);
});

test('comodines: 50:50, consulta al público con votos privados y llamada privada', () => {
  const doc = room(['Ana', 'Luis', 'Eva', 'Pablo', 'Sara']);
  const asked = toQuestion(doc);
  const c1 = contestant(doc);
  const gameId = doc.game.gameId;
  const audience = ['p_1', 'p_2', 'p_3', 'p_4'].filter((id) => id !== c1);
  m.fiftyFifty(doc, { actorId: c1, gameId, now: asked + S, randomInt: first });
  assert.equal(doc.game.ladder.current.removed.length, 2);
  assert.ok(!doc.game.ladder.current.removed.includes(answerOf(doc)));

  const remaining = doc.game.phaseEndsAt - (asked + 2 * S);
  assert.equal(errCode(() => m.audienceVote(doc, { actorId: audience[0], gameId, option: 0, now: asked + 2 * S })), 'WRONG_PHASE');
  m.askAudience(doc, { actorId: c1, gameId, now: asked + 2 * S });
  m.audienceVote(doc, { actorId: audience[0], gameId, option: answerOf(doc), now: asked + 3 * S });
  m.audienceVote(doc, { actorId: audience[1], gameId, option: answerOf(doc), now: asked + 3 * S });
  assert.equal(errCode(() => m.audienceVote(doc, { actorId: 'p_0', gameId, option: 0, now: asked + 3 * S })), 'NOT_AUDIENCE');
  assert.equal(errCode(() => m.audienceVote(doc, { actorId: c1, gameId, option: 0, now: asked + 3 * S })), 'NOT_AUDIENCE');
  const during = project(doc, 'p_0');
  assert.equal(during.question.votes, 2);
  assert.equal(during.question.audience, null, 'porcentajes solo al cerrar');
  const resumeAt = doc.game.phaseEndsAt;
  m.advance(doc, resumeAt, first);
  assert.equal(doc.game.phaseEndsAt - resumeAt, remaining);
  assert.equal(project(doc, 'p_0').question.audience.counts[answerOf(doc)], 2);

  m.callFriend(doc, { actorId: c1, gameId, targetId: audience[2], now: resumeAt + S });
  assert.equal(errCode(() => m.callFriend(doc, { actorId: c1, gameId, targetId: 'p_0', now: resumeAt + S })), 'WRONG_PHASE');
  m.friendSuggest(doc, { actorId: audience[2], gameId, option: answerOf(doc), comment: 'Seguro', now: resumeAt + 2 * S });
  assert.equal(project(doc, c1).question.friend.comment, 'Seguro');
  assert.equal(project(doc, 'p_0').question.friend.comment, null, 'el anfitrión tampoco ve la sugerencia');
});

test('no se puede llamar al anfitrión', () => {
  const doc = room();
  const asked = toQuestion(doc);
  assert.equal(errCode(() => m.callFriend(doc, { actorId: contestant(doc), gameId: doc.game.gameId, targetId: 'p_0', now: asked + S })), 'INVALID_TARGET');
});

test('las opciones públicas de millonario.js coinciden con el servidor', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../public/millonario.js'), 'utf8');
  const match = source.match(/var OPTIONS = Object\.freeze\((\{.*?\})\);/u);
  assert.ok(match, 'OPTIONS en millonario.js');
  assert.deepEqual(JSON.parse(match[1]), {
    categories: bank.categoryOptions(),
    ladder: mconfig.SETTINGS_OPTIONS.ladder,
    questionSeconds: mconfig.SETTINGS_OPTIONS.questionSeconds,
    defaults: mconfig.DEFAULT_SETTINGS,
    maxPlayers: mconfig.MAX_PLAYERS,
  });
});
