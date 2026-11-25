'use strict';

/** Millonario Ágil en el navegador con 3 sesiones independientes y el menú de juegos. */
const { test, expect } = require('@playwright/test');

const BASE = 'http://127.0.0.1:4173';
const heading = (page, name) => page.getByRole('heading', { level: 1, name });

async function join(browser, code, name) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/?sala=${code}`);
  await page.locator('#invite-name').fill(name);
  await page.getByRole('button', { name: 'Unirme al juego' }).click();
  await expect(heading(page, 'Sala de espera')).toBeVisible();
  return { context, page };
}

/** Cada jugador ordena los elementos tal como aparecen (puede acertar o no). */
async function playFastest(pages) {
  for (const p of pages) {
    await expect(p.locator('#mill-fastest-play')).toBeVisible({ timeout: 15_000 }); // hasta 6 s de resultado + 3 s de cuenta atrás
    for (let i = 0; i < 4; i += 1) await p.locator('#mill-order-items button:not([disabled])').first().click();
    await p.getByRole('button', { name: 'Confirmar orden' }).click();
    // El último en enviar cierra la prueba: entonces ya se ve el resultado.
    await expect.poll(async () => (await p.locator('#mill-fastest-sent').isVisible()) || (await p.locator('#mill-fastest-result').isVisible()), { timeout: 4_000 }).toBe(true);
  }
}

test('menú de juegos: elegir Millonario, configurar y jugar una ronda hasta el podio', async ({ page, browser }) => {
  test.setTimeout(60_000); // incluye una posible segunda prueba de velocidad
  await page.goto(`${BASE}/`);
  await expect(heading(page, 'Elige un juego')).toBeVisible();
  await page.getByRole('button', { name: 'Jugar a Millonario Ágil' }).click();
  await expect(heading(page, '¿Cuánto sabe tu equipo?')).toBeVisible();
  await expect(page.locator('#create-group')).toBeHidden();
  await page.locator('#create-name').fill('Ana');
  await page.locator('#mcreate-ladder').selectOption('5');
  await page.locator('#mcreate-rounds').selectOption('1');
  await page.getByRole('button', { name: 'Crear sala' }).click();
  await expect(heading(page, 'Sala de espera')).toBeVisible();
  await expect(page.locator('#lobby-game')).toHaveText('Millonario Ágil');
  await expect(page.locator('#mset-summary')).toContainText('1 ronda · escaleras de 5 preguntas');
  await expect(page.locator('#words-card')).toBeHidden();

  // Con un banco de 18 preguntas y escaleras de 10 solo alcanza 1 ronda.
  await page.locator('#mset-bank').selectOption('scrum');
  await page.locator('#mset-ladder').selectOption('10');
  await expect(page.locator('#mset-capacity')).toContainText('hasta 1 ronda');
  await page.locator('#mset-ladder').selectOption('5');
  await page.locator('#mset-bank').selectOption('mixto');
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await expect(page.locator('#mset-draft')).toBeHidden();

  const code = await page.locator('#room-code').getAttribute('data-code');
  const luis = await join(browser, code, 'Luis');
  const eva = await join(browser, code, 'Eva');
  await expect(luis.page.locator('#mset-form')).toBeHidden();
  await expect(luis.page.locator('#mset-summary')).toContainText('Mixto');
  const pages = [page, luis.page, eva.page];

  await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeEnabled({ timeout: 4_000 });
  await page.getByRole('button', { name: 'Iniciar partida' }).click();
  for (const p of pages) await expect(heading(p, 'Dedo más rápido')).toBeVisible({ timeout: 4_000 });

  await playFastest(pages);
  // Si nadie acertó hay una segunda oportunidad y luego pasa quien más posiciones acertó.
  await expect(page.locator('#mill-fastest-result')).toBeVisible({ timeout: 4_000 });
  if ((await page.locator('#mill-fr-headline').innerText()).includes('Nadie acertó')) await playFastest(pages);
  for (const p of pages) await expect(heading(p, 'Silla caliente')).toBeVisible({ timeout: 12_000 });

  const findContestant = async () => {
    for (let i = 0; i < pages.length; i += 1) if (await pages[i].locator('#mill-contestant-actions').isVisible()) return i;
    return -1;
  };
  await expect.poll(findContestant, { timeout: 4_000 }).toBeGreaterThan(-1);
  const contestant = pages[await findContestant()];
  const audience = pages.filter((p) => p !== contestant);

  // El público predice en secreto; el concursante usa el 50:50.
  await audience[0].locator('#mill-q-options .answer').first().click();
  await expect(audience[0].locator('#mill-predict-status')).toContainText('Tu predicción: A');
  await contestant.getByRole('button', { name: /50:50/ }).click();
  await expect(contestant.locator('#mill-q-options .answer.is-removed')).toHaveCount(2);
  await expect(audience[1].locator('#mill-q-options .answer.is-removed')).toHaveCount(2, { timeout: 4_000 });
  await expect(contestant.getByRole('button', { name: /50:50/ })).toBeDisabled();
  await expect(contestant.getByRole('button', { name: 'Confirmar respuesta' })).toBeDisabled();
  await expect(page.getByTestId('seat').filter({ hasText: 'En la silla' })).toHaveCount(1);

  // Se retira con 0 puntos: se revela la respuesta y termina la ronda.
  await contestant.getByRole('button', { name: /Retirarse con 0 puntos/ }).click();
  await contestant.getByRole('button', { name: 'Sí, retirarme' }).click();
  for (const p of pages) {
    await expect(heading(p, 'Respuesta')).toBeVisible({ timeout: 4_000 });
    await expect(p.locator('#mill-rv-options .answer.is-correct')).toHaveCount(1);
  }
  await contestant.getByRole('button', { name: 'Ver el resultado de la ronda' }).click();
  for (const p of pages) await expect(heading(p, 'Fin de la ronda')).toBeVisible({ timeout: 4_000 });
  await expect(page.locator('#mill-re-detail')).toContainText('se retiró con 0 puntos');
  await page.getByRole('button', { name: 'Ver el podio' }).click();
  for (const p of pages) {
    await expect(heading(p, 'Podio')).toBeVisible({ timeout: 4_000 });
    await expect(p.locator('#mill-ranking li')).toHaveCount(3);
  }
  await page.getByRole('button', { name: 'Jugar otra serie' }).click();
  for (const p of pages) await expect(heading(p, 'Sala de espera')).toBeVisible({ timeout: 4_000 });
  await luis.context.close();
  await eva.context.close();
});
