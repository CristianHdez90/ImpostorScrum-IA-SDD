'use strict';

/**
 * Millonario Ágil v2 (SPEC-FEAT-012) en el navegador: el anfitrión presenta y no juega,
 * el concursante se sortea, consola del anfitrión, ranking, historial y podio.
 * La respuesta correcta nunca llega al navegador: la prueba la toma del banco del servidor.
 */
const { test, expect } = require('@playwright/test');
const bank = require('../../lib/millonario/bank');

const BASE = 'http://127.0.0.1:4173';
const heading = (page, name) => page.getByRole('heading', { level: 1, name });

const ALL = bank.CATEGORY_IDS.flatMap((id) => bank.questionsOf(id));
function correctText(questionText) {
  const q = ALL.find((item) => item.text === questionText);
  if (!q) throw new Error('Pregunta no encontrada en el banco: ' + questionText);
  return q.options[q.answer];
}

async function join(browser, code, name) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/?sala=${code}`);
  await page.locator('#invite-name').fill(name);
  await page.getByRole('button', { name: 'Unirme al juego' }).click();
  await expect(heading(page, 'Sala de espera')).toBeVisible();
  return page;
}

async function createRoom(page, { ladder = '5' } = {}) {
  await page.goto(`${BASE}/`);
  await expect(heading(page, 'Elige un juego')).toBeVisible();
  await page.getByRole('button', { name: 'Jugar a Millonario Ágil' }).click();
  await page.locator('#create-name').fill('Ana');
  await page.locator('#mcreate-ladder').selectOption(ladder);
  await page.getByRole('button', { name: 'Crear sala' }).click();
  await expect(heading(page, 'Sala de espera')).toBeVisible();
  return page.locator('#room-code').getAttribute('data-code');
}

/** Espera a que haya pregunta y devuelve la página del concursante. */
async function findContestant(host, players) {
  await expect(host.locator('#mill-question')).toBeVisible({ timeout: 20_000 });
  for (const p of players) {
    await expect(p.locator('#mill-question')).toBeVisible({ timeout: 4_000 });
  }
  for (const p of players) {
    if (await p.locator('#mill-contestant-actions').isVisible()) return p;
  }
  throw new Error('Nadie tiene los controles del concursante');
}

async function answer(contestant, right) {
  const text = await contestant.locator('#mill-q-text').innerText();
  const good = correctText(text);
  const options = contestant.locator('#mill-q-options .answer');
  const labels = await options.allInnerTexts();
  const index = labels.findIndex((l) => (right ? l.includes(good) : !l.includes(good)));
  await options.nth(index).click();
  await contestant.getByRole('button', { name: 'Confirmar respuesta' }).click();
  await contestant.getByRole('button', { name: 'Sí, confirmar' }).click();
}

test('el anfitrión presenta: sorteo, aciertos, eliminación, ranking, historial y podio', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const code = await createRoom(page);
  await expect(page.locator('#mset-summary')).toContainText('Música, Geografía, Películas taquilleras, Historia');
  await expect(page.locator('#player-count')).toHaveText('(0 de 50)');

  const players = [];
  for (const name of ['Luis', 'Eva', 'Sol']) players.push(await join(browser, code, name));
  await expect(page.locator('#player-count')).toHaveText('(3 de 50)', { timeout: 4_000 });
  await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeEnabled({ timeout: 4_000 });
  await page.getByRole('button', { name: 'Iniciar partida' }).click();

  // Sorteo con suspenso: el elegido no se revela antes de tiempo.
  await expect(page.locator('#mill-selecting')).toBeVisible({ timeout: 4_000 });
  await expect(page.locator('#mill-console')).toBeVisible();
  for (const p of players) await expect(p.locator('#mill-console')).toBeHidden();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('#mill-intro')).toBeVisible({ timeout: 4_000 });
  const introName = await page.locator('#mill-intro-name').innerText();
  expect(['Luis', 'Eva', 'Sol']).toContain(introName);
  await expect(page.locator('#mill-intro-points')).toHaveText('0 puntos');

  const contestant = await findContestant(page, players);
  // El anfitrión nunca tiene controles de concursante; los demás miran la pantalla.
  await expect(page.locator('#mill-contestant-actions')).toBeHidden();
  for (const p of players.filter((x) => x !== contestant)) await expect(p.locator('#mill-watch')).toBeVisible();
  await expect(page.locator('#mill-ring-num')).toHaveText(/^(30|29|28|27)$/);

  await answer(contestant, true);
  await expect(page.locator('#mill-ans-title')).toHaveText('¡Respuesta correcta!', { timeout: 4_000 });
  await expect(page.locator('#mill-rank .rank-row').first()).toContainText(introName);
  await page.getByRole('button', { name: 'Continuar' }).click();

  const again = await findContestant(page, players);
  expect(again).toBe(contestant);
  await answer(contestant, false);
  await expect(page.locator('#mill-ans-title')).toHaveText('Respuesta incorrecta', { timeout: 4_000 });
  await expect(page.locator('#mill-ans-options .answer.is-correct')).toHaveCount(1);
  await expect(page.locator('#mill-hist .hist-row').first()).toContainText(introName);
  await expect(page.locator('#mill-hist .hist-row').first()).toContainText('Respuesta incorrecta');

  // Después de una eliminación se sortea al siguiente automáticamente.
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('#mill-selecting')).toBeVisible({ timeout: 4_000 });

  // Finalizar desde la consola, con confirmación.
  await page.getByRole('button', { name: 'Finalizar partida' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  for (const p of [page, ...players]) await expect(p.locator('#mill-final')).toBeVisible({ timeout: 4_000 });
  await expect(page.locator('#mill-podium .podium-1')).toContainText(introName);
  await expect(page.locator('#mill-rank')).not.toContainText('Ana');
  await expect(page.getByRole('button', { name: 'Jugar de nuevo' })).toBeVisible();
  await expect(players[0].getByRole('button', { name: 'Jugar de nuevo' })).toBeHidden();
});

test('consola y comodines: pausa, saltar pregunta y llamada a un compañero', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const code = await createRoom(page);
  const players = [];
  for (const name of ['Luis', 'Eva', 'Sol']) players.push(await join(browser, code, name));
  await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeEnabled({ timeout: 4_000 });
  await page.getByRole('button', { name: 'Iniciar partida' }).click();
  await expect(page.locator('#mill-selecting')).toBeVisible({ timeout: 4_000 });
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('#mill-intro')).toBeVisible({ timeout: 4_000 });
  await page.getByRole('button', { name: 'Continuar' }).click();
  const contestant = await findContestant(page, players);

  // Pausa: el reloj se detiene y el concursante no puede confirmar.
  await page.getByRole('button', { name: 'Pausar' }).click();
  for (const p of [page, contestant]) await expect(p.locator('#mill-paused')).toBeVisible({ timeout: 4_000 });
  const frozen = await page.locator('#mill-ring-num').innerText();
  await page.waitForTimeout(1_500);
  await expect(page.locator('#mill-ring-num')).toHaveText(frozen);
  await expect(contestant.getByRole('button', { name: 'Confirmar respuesta' })).toBeDisabled();
  await page.getByRole('button', { name: 'Reanudar' }).click();
  await expect(page.locator('#mill-paused')).toBeHidden({ timeout: 4_000 });

  // Saltar pregunta: mismo nivel, otra pregunta.
  const before = await page.locator('#mill-q-text').innerText();
  await page.getByRole('button', { name: 'Saltar pregunta' }).click();
  await expect(page.locator('#mill-q-text')).not.toHaveText(before, { timeout: 4_000 });
  await expect(page.locator('#mill-q-level')).toContainText('Pregunta 1 de 5');

  // Llamada a un compañero: el anfitrión no aparece como opción.
  await expect(contestant.locator('#mill-q-text')).toHaveText(await page.locator('#mill-q-text').innerText(), { timeout: 4_000 });
  await contestant.getByRole('button', { name: 'Llamar a un compañero' }).click();
  const targets = await contestant.locator('#ll-friend-target option').allInnerTexts();
  expect(targets.some((t) => t.startsWith('Ana'))).toBe(false);
  const friend = players.find((p) => p !== contestant);
  const friendName = await friend.locator('#identity-name').innerText();
  await contestant.getByLabel('¿A quién llamas?').selectOption({ label: friendName });
  await contestant.getByRole('button', { name: 'Llamar', exact: true }).click();
  await expect(friend.locator('#mill-friend-form')).toBeVisible({ timeout: 4_000 });
  await friend.locator('#mill-q-options .answer').nth(1).click();
  await expect(friend.locator('#mill-friend-help')).toHaveText('Vas a sugerir la B.');
  await friend.getByLabel('Comentario para quien te llamó (opcional)').fill('Lo vi en clase');
  await friend.getByRole('button', { name: 'Enviar sugerencia' }).click();
  await expect(contestant.locator('#mill-friend-suggestion')).toHaveText(`${friendName} sugiere la B: «Lo vi en clase»`, { timeout: 4_000 });
  await expect(page.locator('#mill-friend-suggestion')).toBeHidden();
  await expect(contestant.getByRole('button', { name: /Llamar a un compañero/ })).toBeDisabled();

  // El concursante puede responder tras la sugerencia.
  await answer(contestant, true);
  await expect(page.locator('#mill-ans-title')).toHaveText('¡Respuesta correcta!', { timeout: 4_000 });

  // Botón de sonido visible y conmutable.
  await expect(page.locator('#sound-toggle')).toBeVisible();
  await expect(page.locator('#sound-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(players[0].locator('#sound-toggle')).toHaveAttribute('aria-pressed', 'false');
});
