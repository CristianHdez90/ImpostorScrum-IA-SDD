'use strict';

/**
 * Millonario Ágil por API sobre servidor HTTP real, almacén en MEMORIA y reloj
 * controlado: crear, configurar, jugar una ronda y privacidad de la respuesta.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApiHandler } = require('../../lib/api');
const { createMemoryStore } = require('../../lib/store/memory-store');
const bank = require('../../lib/millonario/bank');

const T0 = 1_763_478_000_000;

async function setup(t, settings) {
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
  const host = await call('POST', '/api/create', { name: 'Ana', gameType: 'millonario', settings });
  assert.equal(host.status, 201, host.text);
  const code = host.data.code;
  const players = { Ana: host.setCookie.split(';')[0] };
  for (const name of ['Luis', 'Eva']) {
    const r = await call('POST', '/api/join', { code, name });
    players[name] = r.setCookie.split(';')[0];
  }
  const state = (name) => call('GET', `/api/state?code=${code}`, undefined, players[name]).then((r) => r.data);
  const act = async (name, type, payload) => {
    const { gameId } = await state(name);
    return call('POST', '/api/action', { code, type, payload, gameId: gameId ?? undefined }, players[name]);
  };
  return { time, store, code, players, call, state, act, host };
}

test('crear una sala de Millonario: DTO propio, configuración y validación', async (t) => {
  const s = await setup(t, { bank: 'mixto', rounds: 2, ladder: 5, questionSeconds: 0 });
  assert.equal(s.host.data.gameType, 'millonario');
  assert.deepEqual(s.host.data.settings, { bank: 'mixto', rounds: 2, ladder: 5, questionSeconds: 0 });
  assert.equal(s.host.data.options.banks.length, 6);
  assert.equal(s.host.data.options.banks.some((b) => Object.hasOwn(b, 'questions')), false, 'sin contenido de preguntas');

  let r = await s.call('POST', '/api/create', { name: 'Ana', gameType: 'otro' });
  assert.equal(r.status, 400);
  r = await s.call('POST', '/api/create', { name: 'Ana', gameType: 'millonario', settings: { bank: 'scrum', rounds: 4, ladder: 10 } });
  assert.deepEqual([r.status, r.data.error.code], [400, 'INVALID_SETTINGS']);

  r = await s.act('Ana', 'settings', { bank: 'qa', rounds: 1, ladder: 10, questionSeconds: 45 });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.settings.bank, 'qa');
  r = await s.act('Luis', 'settings', { bank: 'qa', rounds: 1 });
  assert.deepEqual([r.status, r.data.error.code], [403, 'NOT_HOST']);
  r = await s.act('Ana', 'words', { items: ['a', 'b', 'c'] });
  assert.deepEqual([r.status, r.data.error.code], [400, 'INVALID_ACTION'], 'las acciones de Farsante no existen aquí');
});

test('una ronda completa por API sin filtrar la respuesta correcta', async (t) => {
  const s = await setup(t, { bank: 'mixto', rounds: 1, ladder: 5, questionSeconds: 0 });
  let r = await s.act('Ana', 'start');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.phase, 'fastest');
  assert.equal(r.data.fastest.started, false, 'cuenta atrás antes del inicio común');
  r = await s.act('Luis', 'order', { order: [0, 1, 2, 3] });
  assert.deepEqual([r.status, r.data.error.code], [409, 'WRONG_PHASE'], 'no se responde antes de tiempo');

  s.time.now += 3_500;
  const view = await s.state('Luis');
  assert.equal(view.fastest.items.length, 4);
  // El cliente solo conoce los elementos; aquí se usa el banco para construir el orden correcto.
  const ordering = bank.getBank('mixto').ordering.find((o) => o.prompt === view.fastest.prompt);
  const correct = ordering.items.map((item) => view.fastest.items.indexOf(item));
  r = await s.act('Luis', 'order', { order: correct });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.data.fastest.myOrder, correct);
  s.time.now += 500;
  await s.act('Eva', 'order', { order: [...correct].reverse() });
  r = await s.act('Ana', 'order', { order: [...correct].reverse() });
  assert.equal(r.data.phase, 'fastestResult');
  assert.equal(r.data.fastest.result.winnerName, 'Luis');

  s.time.now += 7_000;
  const luis = await s.state('Luis');
  assert.equal(luis.phase, 'question');
  assert.equal(luis.me.role, 'contestant');
  assert.equal(luis.players.find((p) => p.name === 'Luis').turnState, 'hotseat');
  for (const name of ['Ana', 'Luis', 'Eva']) {
    const text = JSON.stringify(await s.state(name));
    assert.ok(!/"answer"|"correct":\d/u.test(text), `sin respuesta para ${name}`);
  }
  r = await s.act('Eva', 'confirm', { option: 0 });
  assert.deepEqual([r.status, r.data.error.code], [403, 'NOT_CONTESTANT']);
  r = await s.act('Eva', 'predict', { option: 1 });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.question.myPrediction, 1);

  r = await s.act('Luis', 'walkAway');
  assert.equal(r.data.phase, 'reveal');
  assert.equal(typeof r.data.reveal.correct, 'number');
  assert.equal(r.data.reveal.result, 'walk');
  r = await s.act('Luis', 'next');
  assert.equal(r.data.phase, 'roundEnd');
  assert.equal(r.data.roundEnd.isLast, true);
  r = await s.act('Ana', 'continue');
  assert.equal(r.data.phase, 'finished');
  assert.equal(r.data.series.complete, true);
  r = await s.act('Ana', 'playAgain');
  assert.equal(r.data.phase, 'lobby');
});
