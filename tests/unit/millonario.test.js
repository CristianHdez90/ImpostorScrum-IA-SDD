'use strict';

/** Millonario Ágil: banco, escalera, dedo más rápido, comodines, público, rondas y privacidad. */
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
const first = () => 0; // aleatoriedad determinista: siempre el primer elemento

function room(names = ['Ana', 'Luis', 'Eva'], settings = { ...mconfig.DEFAULT_SETTINGS, rounds: 2 }) {
  const [hostName, ...rest] = names;
  const doc = createRoomDoc({ code: 'BCDFG', now: NOW, gameType: 'millonario', settings, host: { id: 'p_0', name: hostName, key: hostName.toLowerCase(), tokenHash: 'h' } });
  rest.forEach((name, i) => addPlayer(doc, { id: `p_${i + 1}`, name, key: name.toLowerCase(), tokenHash: 'h' }, NOW));
  return doc;
}
const presenceOf = (doc, at = NOW) => Object.fromEntries(doc.players.map((p) => [p.id, at]));
const errCode = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof DomainError, e); return e.code; } return null; };
const project = (doc, meId, now = NOW) => projectRoom({ doc, version: 1, presence: presenceOf(doc, now), meId, now, syncMode: 'poll' });

/** Inicia y lleva a la silla caliente a `winnerId` acertando el orden más rápido. */
function toHotSeat(doc, winnerId, at = NOW) {
  if (doc.phase === 'lobby') m.startGame(doc, { actorId: doc.hostId, presence: presenceOf(doc, at), now: at, randomInt: first });
  const f = doc.game.fastest;
  const start = f.startsAt;
  doc.players.forEach((p, i) => {
    const order = p.id === winnerId ? f.correct : [...f.correct].reverse();
    m.submitOrder(doc, { actorId: p.id, gameId: doc.game.gameId, order, now: start + (p.id === winnerId ? 500 : 900 + i), randomInt: first });
  });
  assert.equal(doc.phase, 'fastestResult');
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.equal(doc.phase, 'question');
  return doc.game.phaseStartedAt;
}

const answerOf = (doc) => doc.game.ladder.current.answer;
const wrongOf = (doc) => [0, 1, 2, 3].find((i) => i !== answerOf(doc) && !doc.game.ladder.current.removed.includes(i));

test('banco: estructura válida, solo en el servidor y escalera Fibonacci con dos seguros', () => {
  assert.deepEqual(bank.validateBanks(), []);
  assert.equal(bank.getBank('mixto').questions.length, 90);
  assert.deepEqual(bank.ladderValues(10), [1, 2, 3, 5, 8, 13, 21, 34, 55, 89]);
  assert.deepEqual(bank.safeLevels(10), [3, 7]);
  assert.deepEqual(bank.difficultyPlan(10), [1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
  assert.equal(bank.maxRounds('mixto', 10), 7);
  assert.equal(bank.maxRounds('scrum', 10), 1);
  // Ningún archivo público contiene las respuestas del banco (TM: filtración).
  const publicDir = path.join(__dirname, '../../public');
  const files = fs.readdirSync(publicDir).filter((f) => /\.(js|html)$/u.test(f));
  const publicText = files.map((f) => fs.readFileSync(path.join(publicDir, f), 'utf8')).join('\n');
  for (const q of bank.getBank('mixto').questions.slice(0, 40)) {
    assert.ok(!publicText.includes(q.text), `pregunta en public/: ${q.id}`);
  }
});

test('configuración: listas cerradas y capacidad del banco', () => {
  assert.deepEqual(m.validateSettings({ bank: 'mixto', rounds: 3, ladder: 10, questionSeconds: 0 }), { bank: 'mixto', rounds: 3, ladder: 10, questionSeconds: 0 });
  assert.equal(errCode(() => m.validateSettings({ bank: 'otro' })), 'INVALID_SETTINGS');
  assert.equal(errCode(() => m.validateSettings({ ladder: 7 })), 'INVALID_SETTINGS');
  assert.equal(errCode(() => m.validateSettings({ extra: 1 })), 'INVALID_SETTINGS');
  assert.equal(errCode(() => m.validateSettings({ bank: 'scrum', rounds: 2, ladder: 10 })), 'INVALID_SETTINGS', 'el banco no alcanza');
  const doc = room();
  assert.equal(errCode(() => m.saveSettings(doc, { actorId: 'p_1', settings: mconfig.DEFAULT_SETTINGS, now: NOW })), 'NOT_HOST');
});

test('dedo más rápido: cuenta atrás, tiempo del servidor, una sola respuesta y rotación', () => {
  const doc = room(['Ana', 'Luis', 'Eva']);
  assert.equal(errCode(() => m.startGame(doc, { actorId: 'p_1', presence: presenceOf(doc), now: NOW })), 'NOT_HOST');
  m.startGame(doc, { actorId: 'p_0', presence: presenceOf(doc), now: NOW, randomInt: first });
  assert.equal(doc.phase, 'fastest');
  const f = doc.game.fastest;
  const gameId = doc.game.gameId;
  // Antes del inicio común no se aceptan respuestas.
  assert.equal(project(doc, 'p_1').fastest.started, false);
  assert.equal(errCode(() => m.submitOrder(doc, { actorId: 'p_1', gameId, order: f.correct, now: NOW + 1000 })), 'WRONG_PHASE');
  assert.equal(errCode(() => m.submitOrder(doc, { actorId: 'p_1', gameId, order: [0, 0, 1, 2], now: f.startsAt + 10 })), 'INVALID_ORDER');
  // Luis acierta en 2,4 s; Eva acierta en 1,1 s; Ana se equivoca en 0,5 s.
  m.submitOrder(doc, { actorId: 'p_1', gameId, order: f.correct, now: f.startsAt + 2400 });
  assert.equal(errCode(() => m.submitOrder(doc, { actorId: 'p_1', gameId, order: f.correct, now: f.startsAt + 2500 })), 'ALREADY_ANSWERED');
  m.submitOrder(doc, { actorId: 'p_2', gameId, order: f.correct, now: f.startsAt + 1100 });
  m.submitOrder(doc, { actorId: 'p_0', gameId, order: [...f.correct].reverse(), now: f.startsAt + 500, randomInt: first });
  assert.equal(doc.phase, 'fastestResult', 'todos respondieron: se resuelve antes del plazo');
  const result = project(doc, 'p_0').fastest.result;
  assert.equal(result.winnerName, 'Eva');
  assert.equal(result.rows.find((r) => r.name === 'Luis').ms, 2400);
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.equal(doc.game.ladder.contestantId, 'p_2');

  // Rotación: en la ronda 2 Eva acierta más rápido, pero pasa Luis (aún no se sentó).
  m.resetGame(doc, { actorId: 'p_0', gameId: doc.game.gameId, now: NOW });
  const doc2 = room(['Ana', 'Luis', 'Eva']);
  m.startGame(doc2, { actorId: 'p_0', presence: presenceOf(doc2), now: NOW, randomInt: first });
  doc2.series.seated = ['p_2'];
  const f2 = doc2.game.fastest;
  m.submitOrder(doc2, { actorId: 'p_2', gameId: doc2.game.gameId, order: f2.correct, now: f2.startsAt + 300 });
  m.submitOrder(doc2, { actorId: 'p_1', gameId: doc2.game.gameId, order: f2.correct, now: f2.startsAt + 900 });
  m.submitOrder(doc2, { actorId: 'p_0', gameId: doc2.game.gameId, order: [...f2.correct].reverse(), now: f2.startsAt + 950, randomInt: first });
  assert.equal(project(doc2, 'p_0').fastest.result.winnerName, 'Luis');
});

test('D-11 solo se sienta quien ordena bien: sin aciertos se repite con otra pregunta hasta que alguien acierte', () => {
  const doc = room();
  m.startGame(doc, { actorId: 'p_0', presence: presenceOf(doc), now: NOW, randomInt: first });
  m.advance(doc, doc.game.phaseEndsAt, first); // nadie respondió
  assert.equal(doc.game.fastest.result.repeat, true);
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.deepEqual([doc.phase, doc.game.fastest.attempt], ['fastest', 2]);
  // Intento 2: Luis acierta 2 de 4 posiciones. No basta: se repite otra vez.
  let f = doc.game.fastest;
  const twoRight = [f.correct[0], f.correct[1], f.correct[3], f.correct[2]];
  m.submitOrder(doc, { actorId: 'p_1', gameId: doc.game.gameId, order: twoRight, now: f.startsAt + 800 });
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.equal(doc.game.fastest.result.winnerId, null);
  assert.equal(doc.game.fastest.result.repeat, true);
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.equal(doc.game.fastest.attempt, 3);
  // Intento 3: Eva acierta y se sienta.
  f = doc.game.fastest;
  m.submitOrder(doc, { actorId: 'p_2', gameId: doc.game.gameId, order: f.correct, now: f.startsAt + 1500 });
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.equal(doc.game.fastest.result.winnerId, 'p_2');
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.equal(doc.game.ladder.contestantId, 'p_2');
});

test('D-11 con rotación: si solo acierta quien ya se sentó, se repite', () => {
  const doc = room();
  m.startGame(doc, { actorId: 'p_0', presence: presenceOf(doc), now: NOW, randomInt: first });
  doc.series.seated = ['p_0'];
  const f = doc.game.fastest;
  m.submitOrder(doc, { actorId: 'p_0', gameId: doc.game.gameId, order: f.correct, now: f.startsAt + 400 });
  m.advance(doc, doc.game.phaseEndsAt, first);
  assert.deepEqual([doc.game.fastest.result.repeat, doc.game.fastest.result.seatedOnlyCorrect], [true, true]);
});

test('escalera: acierto, seguro, fallo con el seguro, y nadie ve la respuesta antes de tiempo', () => {
  const doc = room();
  toHotSeat(doc, 'p_1');
  const gameId = doc.game.gameId;
  for (const meId of ['p_0', 'p_1', 'p_2']) {
    const dto = project(doc, meId);
    const text = JSON.stringify(dto);
    assert.equal(Object.hasOwn(dto.question, 'answer'), false);
    assert.ok(!text.includes(bank.questionById(doc.game.ladder.current.questionId).explanation), 'sin explicación antes de revelar');
    assert.equal(dto.reveal, null);
  }
  assert.equal(errCode(() => m.confirmAnswer(doc, { actorId: 'p_2', gameId, option: 0, now: NOW + 5 * S })), 'NOT_CONTESTANT');
  // Tres aciertos: alcanza el primer seguro (3 puntos).
  for (let level = 1; level <= 3; level += 1) {
    m.confirmAnswer(doc, { actorId: 'p_1', gameId, option: answerOf(doc), now: NOW + 5 * S });
    assert.equal(doc.phase, 'reveal');
    assert.equal(project(doc, 'p_0').reveal.result, 'correct');
    m.nextStep(doc, { actorId: 'p_1', gameId, now: NOW + 6 * S, randomInt: first });
  }
  assert.equal(doc.game.ladder.secured, 3);
  assert.equal(doc.game.ladder.level, 4);
  // Falla la 4: conserva el seguro.
  m.confirmAnswer(doc, { actorId: 'p_1', gameId, option: wrongOf(doc), now: NOW + 7 * S });
  assert.equal(project(doc, 'p_2').reveal.result, 'wrong');
  m.nextStep(doc, { actorId: 'p_0', gameId, now: NOW + 8 * S, randomInt: first });
  assert.equal(doc.phase, 'roundEnd');
  const dto = project(doc, 'p_0');
  assert.deepEqual([dto.roundEnd.kind, dto.roundEnd.points], ['wrong', 3]);
  assert.equal(dto.series.scores.find((s) => s.name === 'Luis').ladderPoints, 3);
});

test('retirarse conserva lo acumulado; el tiempo agotado cuenta como fallo', () => {
  const doc = room();
  toHotSeat(doc, 'p_0');
  const gameId = doc.game.gameId;
  m.confirmAnswer(doc, { actorId: 'p_0', gameId, option: answerOf(doc), now: NOW + 5 * S });
  m.nextStep(doc, { actorId: 'p_0', gameId, now: NOW + 6 * S, randomInt: first });
  m.confirmAnswer(doc, { actorId: 'p_0', gameId, option: answerOf(doc), now: NOW + 7 * S });
  m.nextStep(doc, { actorId: 'p_0', gameId, now: NOW + 8 * S, randomInt: first });
  m.walkAway(doc, { actorId: 'p_0', gameId, now: NOW + 9 * S });
  assert.deepEqual(doc.game.ladder.outcome, { kind: 'walk', level: 3, points: 2 });

  const doc2 = room();
  const asked = toHotSeat(doc2, 'p_0');
  assert.equal(doc2.game.phaseEndsAt - asked, mconfig.PROGRESSIVE_SECONDS[1] * S, 'pregunta fácil: 20 s');
  m.advance(doc2, doc2.game.phaseEndsAt, first);
  assert.equal(doc2.game.reveal.result, 'timeout');
  assert.equal(doc2.game.ladder.outcome.points, 0);
});

test('comodines: 50:50 sin revelar la correcta, público con pausa del reloj y llamada privada', () => {
  const doc = room(['Ana', 'Luis', 'Eva', 'Pablo']);
  const asked = toHotSeat(doc, 'p_0');
  const gameId = doc.game.gameId;
  // 50:50: quedan la correcta y una incorrecta; el DTO no dice cuál es cuál.
  m.fiftyFifty(doc, { actorId: 'p_0', gameId, now: asked + 1 * S, randomInt: first });
  const removed = doc.game.ladder.current.removed;
  assert.equal(removed.length, 2);
  assert.ok(!removed.includes(answerOf(doc)));
  assert.equal(errCode(() => m.fiftyFifty(doc, { actorId: 'p_0', gameId, now: asked + 2 * S })), 'LIFELINE_USED');
  assert.equal(errCode(() => m.predict(doc, { actorId: 'p_1', gameId, option: removed[0], now: asked + 2 * S })), 'INVALID_ANSWER');

  // Público: el reloj se pausa con el tiempo restante y se reanuda igual.
  const remaining = doc.game.phaseEndsAt - (asked + 4 * S);
  m.predict(doc, { actorId: 'p_1', gameId, option: answerOf(doc), now: asked + 3 * S });
  m.askAudience(doc, { actorId: 'p_0', gameId, now: asked + 4 * S });
  assert.equal(doc.phase, 'lifeline');
  m.predict(doc, { actorId: 'p_2', gameId, option: answerOf(doc), now: asked + 5 * S });
  m.predict(doc, { actorId: 'p_3', gameId, option: wrongOf(doc), now: asked + 6 * S });
  assert.equal(project(doc, 'p_0').question.audience, null, 'porcentajes solo al terminar la consulta');
  const resumeAt = doc.game.phaseEndsAt;
  m.advance(doc, resumeAt, first);
  assert.equal(doc.phase, 'question');
  assert.equal(doc.game.phaseEndsAt - resumeAt, remaining);
  const audience = project(doc, 'p_3').question.audience;
  assert.equal(audience.total, 3);
  assert.equal(audience.counts[answerOf(doc)], 2);

  // Llamada: solo el concursante ve la sugerencia.
  assert.equal(errCode(() => m.callFriend(doc, { actorId: 'p_0', gameId, targetId: 'p_0', now: resumeAt + S })), 'INVALID_TARGET');
  m.callFriend(doc, { actorId: 'p_0', gameId, targetId: 'p_2', now: resumeAt + S });
  assert.equal(errCode(() => m.friendSuggest(doc, { actorId: 'p_1', gameId, option: 0, now: resumeAt + 2 * S })), 'NOT_FRIEND');
  m.friendSuggest(doc, { actorId: 'p_2', gameId, option: answerOf(doc), comment: '  Lo vimos en la retro  ', now: resumeAt + 2 * S });
  assert.equal(doc.phase, 'question', 'la respuesta del compañero reanuda la pregunta');
  assert.equal(project(doc, 'p_0').question.friend.comment, 'Lo vimos en la retro');
  assert.equal(project(doc, 'p_1').question.friend.option, null);
  assert.equal(project(doc, 'p_2').question.friend.comment, null);

  // El público suma 1 punto por acierto; las predicciones individuales no se publican.
  assert.ok(!JSON.stringify(project(doc, 'p_1')).includes('"predictions":{'));
  m.confirmAnswer(doc, { actorId: 'p_0', gameId, option: answerOf(doc), now: resumeAt + 3 * S });
  const reveal = project(doc, 'p_1').reveal;
  assert.deepEqual(reveal.hits.sort(), ['Eva', 'Luis']);
  assert.equal(reveal.myHit, true);
  assert.equal(project(doc, 'p_3').reveal.myHit, false);
  assert.equal(doc.series.scores.find((s) => s.playerId === 'p_1').audiencePoints, 1);
});

test('serie: «Continuar», podio al final y reinicio que conserva la configuración', () => {
  const doc = room(['Ana', 'Luis', 'Eva'], { bank: 'mixto', rounds: 2, ladder: 5, questionSeconds: 30 });
  toHotSeat(doc, 'p_1');
  const g1 = doc.game.gameId;
  assert.equal(doc.game.phaseEndsAt - doc.game.phaseStartedAt, 30 * S, 'tiempo fijo de 30 s');
  m.walkAway(doc, { actorId: 'p_1', gameId: g1, now: NOW + 5 * S });
  m.nextStep(doc, { actorId: 'p_1', gameId: g1, now: NOW + 6 * S, randomInt: first });
  assert.equal(doc.phase, 'roundEnd');
  assert.equal(errCode(() => m.continueSeries(doc, { actorId: 'p_1', gameId: g1, now: NOW + 7 * S })), 'NOT_HOST');
  m.continueSeries(doc, { actorId: 'p_0', gameId: g1, now: NOW + 7 * S, randomInt: first });
  assert.equal(doc.series.current, 2);
  assert.equal(doc.phase, 'fastest');
  assert.notEqual(doc.game.gameId, g1, 'cada ronda tiene su identificador');
  assert.equal(errCode(() => m.walkAway(doc, { actorId: 'p_1', gameId: g1, now: NOW + 8 * S })), 'STALE_GAME');

  toHotSeat(doc, 'p_2', NOW + 8 * S);
  const g2 = doc.game.gameId;
  const used = new Set(doc.series.usedQuestions);
  assert.equal(used.size, doc.series.usedQuestions.length, 'sin preguntas repetidas en la serie');
  m.endLadder(doc, { actorId: 'p_0', gameId: g2, now: NOW + 9 * S });
  m.advance(doc, doc.game.phaseEndsAt, first); // revelación → fin de ronda
  m.advance(doc, doc.game.phaseEndsAt, first); // fin de ronda → final
  assert.equal(doc.phase, 'finished');
  assert.equal(doc.series.complete, true);
  assert.equal(project(doc, 'p_0').series.scores.length, 3);
  m.playAgain(doc, { actorId: 'p_0', gameId: g2, now: NOW + 10 * S });
  assert.equal(doc.phase, 'lobby');
  assert.equal(doc.settings.ladder, 5);
  assert.equal(doc.series, null);
});

test('las opciones públicas de millonario.js coinciden con el servidor', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../public/millonario.js'), 'utf8');
  const match = source.match(/var OPTIONS = Object\.freeze\((\{.*?\})\);/u);
  assert.ok(match, 'OPTIONS en millonario.js');
  const options = JSON.parse(match[1]);
  const expected = {
    banks: bank.bankOptions().map((b) => ({ ...b, capacity: Object.fromEntries(mconfig.SETTINGS_OPTIONS.ladder.map((n) => [String(n), bank.maxRounds(b.id, n)])) })),
    rounds: mconfig.SETTINGS_OPTIONS.rounds,
    ladder: mconfig.SETTINGS_OPTIONS.ladder,
    questionSeconds: mconfig.SETTINGS_OPTIONS.questionSeconds,
    defaults: mconfig.DEFAULT_SETTINGS,
    friendCommentMax: mconfig.FRIEND_COMMENT_MAX,
  };
  assert.deepEqual(options, expected);
});
