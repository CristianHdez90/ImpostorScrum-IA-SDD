'use strict';

/**
 * Millonario Ágil por API sobre servidor HTTP real, almacén en MEMORIA y reloj
 * controlado: anfitrión presentador, sorteo, turno, consola y privacidad.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApiHandler } = require('../../lib/api');
const { createMemoryStore } = require('../../lib/store/memory-store');
const bank = require('../../lib/millonario/bank');

const T0 = 1_763_478_000_000;

async function setup(t, settings, names = ['Luis', 'Eva', 'Pablo']) {
  const time = { now: T0 };
  const store = createMemoryStore({ ttlSeconds: 21_600, now: () => time.now });
  const server = http.createServer(createApiHandler({ store, syncMode: 'poll', now: () => time.now, log: () => {} }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, cookie) => {
    const headers = { origin };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (cookie) headers.cookie = cookie;
    const res = await fetch(`${origin}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, data: JSON.parse(text), text, setCookie: res.headers.get('set-cookie') };
  };
  const created = await call('POST', '/api/create', { name: 'Ana', gameType: 'millonario', settings });
  assert.equal(created.status, 201, created.text);
  const code = created.data.code;
  const players = { Ana: created.setCookie.split(';')[0] };
  for (const name of names) {
    const r = await call('POST', '/api/join', { code, name });
    assert.equal(r.status, 201, r.text);
    players[name] = r.setCookie.split(';')[0];
  }
  const state = (name) => call('GET', `/api/state?code=${code}`, undefined, players[name]).then((r) => r.data);
  const act = async (name, type, payload) => {
    const { gameId } = await state(name);
    return call('POST', '/api/action', { code, type, payload, gameId: gameId ?? undefined }, players[name]);
  };
  return { time, code, players, call, state, act, created };
}

/** Respuesta correcta a partir del banco (el cliente nunca la recibe). */
function correctIndex(question) {
  const q = bank.CATEGORY_IDS.flatMap((id) => bank.questionsOf(id)).find((x) => x.text === question.text);
  return question.options.indexOf(q.options[q.answer]);
}

test('crear sala: categorías, sin rondas, el anfitrión no cuenta como participante', async (t) => {
  const s = await setup(t, { categories: ['musica', 'historia'], ladder: 5, questionSeconds: 30 }, ['Luis', 'Eva']);
  const view = await s.state('Ana');
  assert.deepEqual(view.settings, { categories: ['musica', 'historia'], ladder: 5, questionSeconds: 30 });
  assert.equal(view.capacity.count, 2);
  assert.equal(view.capacity.max, 50);
  assert.equal(view.canStart.ok, false, 'hacen falta 3 participantes sin contar al anfitrión');
  assert.equal(view.options.categories.some((c) => Object.hasOwn(c, 'questions')), false);

  let r = await s.call('POST', '/api/create', { name: 'Ana', gameType: 'millonario', settings: { categories: [] } });
  assert.deepEqual([r.status, r.data.error.code], [400, 'INVALID_SETTINGS']);
  r = await s.act('Ana', 'settings', { categories: ['geografia'], ladder: 10, questionSeconds: 45 });
  assert.equal(r.status, 200, r.text);
  r = await s.act('Luis', 'settings', { categories: ['geografia'] });
  assert.deepEqual([r.status, r.data.error.code], [403, 'NOT_HOST']);
});

test('una partida por API: sorteo, acierto, fallo, consola y final sin filtrar respuestas', async (t) => {
  const s = await setup(t, { categories: ['geografia'], ladder: 5, questionSeconds: 30 });
  let r = await s.act('Ana', 'start');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.phase, 'selecting');
  assert.equal(r.data.contestant, null, 'el sorteo no revela al elegido');

  s.time.now += 5_500;
  const intro = await s.state('Ana');
  assert.equal(intro.phase, 'intro');
  const name = intro.contestant.name;
  assert.notEqual(name, 'Ana');
  s.time.now += 5_500;
  const q = await s.state(name);
  assert.equal(q.phase, 'question');
  assert.equal(q.me.role, 'contestant');
  for (const who of ['Ana', 'Luis', 'Eva', 'Pablo']) {
    const text = JSON.stringify(await s.state(who));
    assert.ok(!/"answer":\{/u.test(text) && !/"correct":\d/u.test(JSON.stringify((await s.state(who)).question)), `sin respuesta para ${who}`);
  }
  r = await s.act(name, 'confirm', { option: correctIndex(q.question) });
  assert.equal(r.data.answer.result, 'correct');
  s.time.now += 5_500;
  const q2 = await s.state(name);
  assert.equal(q2.question.level, 2);

  r = await s.act('Ana', 'pause');
  assert.equal(r.data.paused !== null, true);
  r = await s.act(name, 'confirm', { option: 0 });
  assert.deepEqual([r.status, r.data.error.code], [409, 'PAUSED']);
  r = await s.act('Ana', 'resume');
  assert.equal(r.data.paused, null);

  const wrong = [0, 1, 2, 3].find((i) => i !== correctIndex(q2.question));
  r = await s.act(name, 'confirm', { option: wrong });
  assert.equal(r.data.answer.result, 'wrong');
  assert.equal(r.data.history[0].name, name);
  assert.equal(r.data.ranking[0].points, 1);

  r = await s.act('Ana', 'finish');
  assert.equal(r.data.phase, 'finished');
  assert.equal(r.data.ranking.length, 3);
  r = await s.act('Ana', 'playAgain');
  assert.equal(r.data.phase, 'lobby');
});
