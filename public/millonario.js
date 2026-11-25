/*
 * Millonario Ágil — interfaz del juego (prompt maestro §12).
 * La sala, la sesión, el QR, la sincronización y la mesa son los de Farsante
 * Scrum (`app.js`); este módulo solo pinta las fases propias del juego.
 * No contiene preguntas ni respuestas: llegan del servidor cuando corresponde.
 */
(function () {
  'use strict';

  // Opciones públicas de configuración. Una prueba verifica que coincidan con el servidor.
  var OPTIONS = Object.freeze({"banks":[{"id":"mixto","label":"Mixto","count":90,"capacity":{"5":15,"10":7,"15":6}},{"id":"scrum","label":"Scrum","count":18,"capacity":{"5":3,"10":1,"15":1}},{"id":"agil","label":"Agilidad y Kanban","count":18,"capacity":{"5":3,"10":1,"15":1}},{"id":"qa","label":"QA y pruebas","count":18,"capacity":{"5":3,"10":1,"15":1}},{"id":"devops","label":"DevOps","count":18,"capacity":{"5":3,"10":1,"15":1}},{"id":"ia","label":"IA para equipos","count":18,"capacity":{"5":3,"10":1,"15":1}}],"rounds":[1,2,3,4,5,6,7,8,9,10,11,12],"ladder":[5,10,15],"questionSeconds":[0,30,45,60],"defaults":{"bank":"mixto","rounds":3,"ladder":10,"questionSeconds":0},"friendCommentMax":120});

  var LETTERS = ['A', 'B', 'C', 'D'];
  var PHASE_LABELS = {
    fastest: 'Dedo más rápido', fastestResult: 'Clasificación', question: 'Pregunta',
    lifeline: 'Comodín', reveal: 'Respuesta', roundEnd: 'Fin de ronda', finished: 'Final',
  };
  var PHASE_ICONS = {
    fastest: 'i-bolt', fastestResult: 'i-bolt', question: 'i-question', lifeline: 'i-users',
    reveal: 'i-eye', roundEnd: 'i-trophy', finished: 'i-trophy',
  };

  var shell = null;
  var $ = function (id) { return document.getElementById(id); };
  var ui = {
    optionKeys: {}, // por contenedor de opciones
    selectionKey: '',
    selection: null, // selección local del concursante (editable hasta confirmar)
    picked: [], // orden que va armando cada participante en el dedo más rápido
    fastestKey: '',
    settingsSaved: null,
    settingsDirty: false,
    ticker: null,
    podiumKey: '',
    announcedReveal: '',
  };

  function el(tag, className, text) { return shell.el(tag, className, text); }
  function points(n) { return n === 1 ? '1 punto' : n + ' puntos'; }
  function serverNow() { return Date.now() + shell.state.clockOffset; }

  /* ---------- Configuración (crear y sala de espera) ---------- */

  function bankById(id) {
    for (var i = 0; i < OPTIONS.banks.length; i += 1) if (OPTIONS.banks[i].id === id) return OPTIONS.banks[i];
    return OPTIONS.banks[0];
  }

  function timeText(seconds) {
    return seconds === 0 ? 'Progresivo (20, 30 y 45 s)' : seconds + ' segundos';
  }

  function fillSelect(select, items, value) {
    if (select.options.length === 0) {
      items.forEach(function (item) {
        var option = el('option', null, item.label);
        option.value = String(item.value);
        select.appendChild(option);
      });
    }
    select.value = String(value);
  }

  function fillSettingsForm(prefix, settings) {
    fillSelect($(prefix + '-bank'), OPTIONS.banks.map(function (b) { return { value: b.id, label: b.label + ' (' + b.count + ' preguntas)' }; }), settings.bank);
    fillSelect($(prefix + '-ladder'), OPTIONS.ladder.map(function (n) { return { value: n, label: n + ' preguntas' }; }), settings.ladder);
    fillSelect($(prefix + '-rounds'), OPTIONS.rounds.map(function (n) { return { value: n, label: n === 1 ? '1 ronda' : n + ' rondas' }; }), settings.rounds);
    fillSelect($(prefix + '-qtime'), OPTIONS.questionSeconds.map(function (n) { return { value: n, label: timeText(n) }; }), settings.questionSeconds);
    updateCapacity(prefix);
  }

  function readSettingsForm(prefix) {
    return {
      bank: $(prefix + '-bank').value,
      rounds: Number($(prefix + '-rounds').value),
      ladder: Number($(prefix + '-ladder').value),
      questionSeconds: Number($(prefix + '-qtime').value),
    };
  }

  /** Deshabilita las rondas que el banco no alcanza a cubrir sin repetir preguntas. */
  function updateCapacity(prefix) {
    var s = readSettingsForm(prefix);
    var max = Math.min(12, bankById(s.bank).capacity[String(s.ladder)] || 0);
    var select = $(prefix + '-rounds');
    for (var i = 0; i < select.options.length; i += 1) select.options[i].disabled = Number(select.options[i].value) > max;
    if (Number(select.value) > max) select.value = String(Math.max(1, max));
    $(prefix + '-capacity').textContent = 'Con este banco y escaleras de ' + s.ladder + ' preguntas alcanzan hasta '
      + (max === 1 ? '1 ronda' : max + ' rondas') + ' sin repetir preguntas.';
  }

  function settingsSummary(s) {
    return bankById(s.bank).label + ' · ' + (s.rounds === 1 ? '1 ronda' : s.rounds + ' rondas') + ' · escaleras de '
      + s.ladder + ' preguntas · tiempo: ' + timeText(s.questionSeconds).toLowerCase() + '.';
  }

  function renderLobby(dto) {
    var s = dto.settings;
    $('mset-summary').textContent = settingsSummary(s);
    var editable = dto.me.isHost && dto.phase === 'lobby';
    $('mset-form').hidden = !editable;
    if (!editable) { ui.settingsSaved = null; ui.settingsDirty = false; return; }
    var key = JSON.stringify(s);
    if (ui.settingsSaved === null || (key !== ui.settingsSaved && !ui.settingsDirty)) fillSettingsForm('mset', s);
    ui.settingsSaved = key;
  }

  function setDirty(dirty) {
    ui.settingsDirty = dirty;
    $('mset-draft').hidden = !dirty;
  }

  /* ---------- Escalera (panel lateral) ---------- */

  function renderLadderPanel(dto) {
    var panel = $('mill-ladder-panel');
    var l = dto.ladder;
    panel.hidden = !l;
    if (!l) return;
    $('mill-ladder-who').textContent = l.isMine ? 'Tú estás en la silla caliente' : l.contestantName + ' está en la silla caliente';
    var list = $('mill-ladder');
    var key = JSON.stringify([l.level, l.size, l.banked, dto.phase, dto.reveal && dto.reveal.result]);
    if (list.getAttribute('data-key') === key) return;
    list.setAttribute('data-key', key);
    list.textContent = '';
    for (var level = l.size; level >= 1; level -= 1) {
      var passed = level < l.level || (level === l.level && Boolean(dto.reveal) && dto.reveal.result === 'correct');
      var li = el('li', 'rung' + (level === l.level ? ' is-current' : '') + (passed ? ' is-passed' : '') + (l.safe.indexOf(level) !== -1 ? ' is-safe' : ''));
      if (level === l.level) li.setAttribute('aria-current', 'step');
      li.appendChild(el('span', 'rung-level', String(level)));
      li.appendChild(el('span', 'rung-points', points(l.values[level - 1])));
      if (l.safe.indexOf(level) !== -1) li.appendChild(el('span', 'rung-safe', 'Seguro'));
      list.appendChild(li);
    }
    var used = l.lifelines;
    $('mill-ladder-lifelines').textContent = 'Comodines: '
      + ['50:50' + (used.fifty ? ' (usado)' : ''), 'Público' + (used.audience ? ' (usado)' : ''), 'Llamada' + (used.friend ? ' (usada)' : '')].join(', ') + '.';
  }

  /* ---------- Dedo más rápido ---------- */

  function renderFastest(dto) {
    var f = dto.fastest;
    var box = $('mill-fastest');
    box.hidden = dto.phase !== 'fastest';
    if (box.hidden) return;
    var started = serverNow() >= f.startsAt;
    var key = dto.gameId + ':' + f.attempt;
    if (ui.fastestKey !== key) {
      ui.fastestKey = key;
      ui.picked = [];
    }
    $('mill-fastest-attempt').hidden = f.attempt === 1;
    $('mill-countdown').hidden = started;
    $('mill-fastest-play').hidden = !started || f.submitted;
    $('mill-fastest-sent').hidden = !f.submitted;
    $('mill-fastest-progress').textContent = f.answered + ' de ' + f.total + ' ya enviaron su orden.';
    if (!started) {
      $('mill-countdown-num').textContent = String(Math.max(1, Math.ceil((f.startsAt - serverNow()) / 1000)));
      return;
    }
    if (f.submitted) {
      $('mill-fastest-sent').textContent = 'Orden enviado: ' + f.myOrder.map(function (i) { return f.items[i]; }).join(' → ') + '. Esperando a los demás…';
      return;
    }
    $('mill-fastest-prompt').textContent = f.prompt;
    renderOrderPicker(f);
  }

  function renderOrderPicker(f) {
    var items = $('mill-order-items');
    var picked = $('mill-order-picked');
    var key = JSON.stringify([f.items, ui.picked]);
    if (items.getAttribute('data-key') === key) return;
    items.setAttribute('data-key', key);
    items.textContent = '';
    picked.textContent = '';
    f.items.forEach(function (text, i) {
      var position = ui.picked.indexOf(i);
      var button = el('button', 'order-item' + (position !== -1 ? ' is-picked' : ''));
      button.type = 'button';
      button.disabled = position !== -1;
      if (position !== -1) button.appendChild(el('span', 'order-badge', String(position + 1)));
      button.appendChild(el('span', null, text));
      button.setAttribute('aria-label', position !== -1 ? text + ', posición ' + (position + 1) : 'Elegir ' + text + ' como posición ' + (ui.picked.length + 1));
      button.addEventListener('click', function () {
        ui.picked.push(i);
        renderOrderPicker(f);
        var next = items.querySelector('button:not([disabled])');
        if (next) next.focus(); else $('mill-order-send').focus();
      });
      items.appendChild(button);
    });
    ui.picked.forEach(function (i) { picked.appendChild(el('li', null, f.items[i])); });
    $('mill-order-undo').disabled = ui.picked.length === 0;
    $('mill-order-send').disabled = ui.picked.length !== 4;
    $('mill-order-status').textContent = ui.picked.length === 4 ? 'Orden completo. Revisa y confirma.' : 'Elige la posición ' + (ui.picked.length + 1) + ' de 4.';
  }

  function renderFastestResult(dto) {
    var box = $('mill-fastest-result');
    box.hidden = dto.phase !== 'fastestResult';
    if (box.hidden) return;
    var r = dto.fastest.result;
    var headline;
    if (r.repeat) headline = 'Nadie que pueda sentarse acertó el orden. ¡Va otra pregunta!';
    else if (r.winnerIsMe) headline = '¡Pasas a la silla caliente!';
    else headline = r.winnerName + ' pasa a la silla caliente.';
    $('mill-fr-headline').textContent = headline;
    var notes = [];
    if (r.repeat) notes.push('Solo se sienta en la silla caliente quien ordena bien.');
    if (r.seatedOnlyCorrect) notes.push('Acertó alguien que ya estuvo en la silla caliente: primero deben pasar los demás.');
    if (r.rotationApplied) notes.push('Quienes ya se sentaron en la silla caliente no pueden volver hasta que pasen los demás.');
    $('mill-fr-note').textContent = notes.join(' ');
    $('mill-fr-note').hidden = notes.length === 0;
    var correct = $('mill-fr-correct');
    correct.textContent = '';
    r.correctOrder.forEach(function (text) { correct.appendChild(el('li', null, text)); });
    $('mill-fr-expl').textContent = r.explanation;
    var rows = $('mill-fr-rows');
    rows.textContent = '';
    var sorted = r.rows.slice().sort(function (a, b) {
      if (a.correct !== b.correct) return a.correct ? -1 : 1;
      if (a.positions !== b.positions) return b.positions - a.positions;
      return (a.ms === null ? Infinity : a.ms) - (b.ms === null ? Infinity : b.ms);
    });
    sorted.forEach(function (row) {
      var li = el('li', 'fr-row' + (row.name === r.winnerName ? ' is-winner' : '') + (row.isMe ? ' is-me' : ''));
      li.appendChild(shell.avatar({ name: row.name }));
      li.appendChild(el('span', 'fr-name', row.name + (row.isMe ? ' (tú)' : '')));
      li.appendChild(el('span', 'fr-hits', !row.answered ? 'Sin respuesta' : row.correct ? 'Orden correcto' : row.positions + ' de 4 en su lugar'));
      li.appendChild(el('span', 'fr-time', row.ms === null ? '—' : (row.ms / 1000).toFixed(2).replace('.', ',') + ' s'));
      rows.appendChild(li);
    });
  }

  /* ---------- Pregunta, comodines y predicciones ---------- */

  function stakeText(l) {
    var next = l.values[l.level - 1];
    return 'Pregunta ' + l.level + ' de ' + l.size + ' · por ' + points(next);
  }

  function renderOptions(dto, mode, containerId) {
    // mode: 'contestant' | 'audience' | 'reveal'
    var q = dto.question;
    var box = $(containerId);
    var questionKey = dto.gameId + '|' + q.level;
    if (ui.selectionKey !== questionKey) { ui.selectionKey = questionKey; ui.selection = null; }
    var key = [questionKey, q.removed.join(','), mode].join('|');
    if (ui.optionKeys[containerId] !== key) {
      ui.optionKeys[containerId] = key;
      box.textContent = '';
      q.options.forEach(function (text, i) {
        var label = el('label', 'answer');
        label.setAttribute('data-index', String(i));
        var input = document.createElement('input');
        input.type = 'radio';
        input.name = containerId;
        input.value = String(i);
        input.className = 'visually-hidden';
        input.disabled = mode === 'reveal' || q.removed.indexOf(i) !== -1;
        input.addEventListener('change', function () { onOptionChosen(i); });
        label.appendChild(input);
        label.appendChild(el('span', 'answer-letter', LETTERS[i]));
        label.appendChild(el('span', 'answer-text', text));
        if (q.removed.indexOf(i) !== -1) label.appendChild(el('span', 'answer-tag', 'Eliminada'));
        box.appendChild(label);
      });
    }
    var selected = mode === 'contestant' ? ui.selection : q.myPrediction;
    var labels = box.querySelectorAll('.answer');
    for (var i = 0; i < labels.length; i += 1) {
      var index = Number(labels[i].getAttribute('data-index'));
      var input = labels[i].querySelector('input');
      if (mode !== 'reveal') input.checked = selected === index;
      labels[i].classList.toggle('is-selected', selected === index && mode !== 'reveal');
      labels[i].classList.toggle('is-removed', q.removed.indexOf(index) !== -1);
      var r = dto.reveal;
      labels[i].classList.toggle('is-correct', Boolean(r) && r.correct === index);
      labels[i].classList.toggle('is-wrong', Boolean(r) && r.chosen === index && r.correct !== index);
      var mark = labels[i].querySelector('.answer-mark');
      var markText = r ? (r.correct === index ? 'Correcta' : r.chosen === index ? 'Elegida' : '') : '';
      if (markText && !mark) { mark = el('span', 'answer-mark'); labels[i].appendChild(mark); }
      if (mark) { mark.textContent = markText; mark.hidden = !markText; }
    }
  }

  function onOptionChosen(index) {
    var dto = shell.state.lastDto;
    if (!dto || !dto.question) return;
    if (dto.me.role === 'contestant') {
      ui.selection = index;
      $('mill-confirm-panel').hidden = true;
      renderQuestion(dto);
      return;
    }
    // Público: la predicción se guarda al momento y puede cambiarse.
    shell.sendAction('predict', { option: index }, {
      onSuccess: function () { shell.announce('Predicción guardada: ' + LETTERS[index] + '.'); },
    });
  }

  function renderQuestion(dto) {
    var box = $('mill-question');
    var show = (dto.phase === 'question' || dto.phase === 'lifeline') && Boolean(dto.question);
    box.hidden = !show;
    if (!show) return;
    var q = dto.question;
    var l = dto.ladder;
    var isContestant = dto.me.role === 'contestant';
    $('mill-q-level').textContent = stakeText(l);
    $('mill-q-safe').textContent = l.isMine
      ? 'Si fallas, te quedas con ' + points(l.secured) + '. Si te retiras, con ' + points(l.banked) + '.'
      : l.contestantName + ' tiene ' + points(l.banked) + ' y un seguro de ' + points(l.secured) + '.';
    $('mill-q-text').textContent = q.text;
    renderOptions(dto, isContestant ? 'contestant' : 'audience', 'mill-q-options');

    // Aviso de comodín en curso.
    var notice = $('mill-q-lifeline');
    var text = '';
    if (q.lifeline === 'audience') {
      text = isContestant
        ? 'Consultaste al público: votan durante unos segundos. El reloj de la pregunta está en pausa.'
        : l.contestantName + ' consulta al público: elige tu opción ahora. El reloj de la pregunta está en pausa.';
    } else if (q.lifeline === 'friend' && q.friend) {
      text = q.friend.isMe
        ? l.contestantName + ' te llamó: elige la opción que recomiendas y envíala. Solo la verá ' + l.contestantName + '.'
        : isContestant ? 'Llamaste a ' + q.friend.name + '. Esperando su sugerencia… (el reloj está en pausa)'
          : l.contestantName + ' llamó a ' + q.friend.name + '. El reloj está en pausa.';
    }
    notice.textContent = text;
    notice.hidden = !text;

    // Concursante: confirmar, comodines y retirarse.
    $('mill-contestant-actions').hidden = !isContestant;
    if (isContestant) {
      var inQuestion = dto.phase === 'question';
      $('mill-confirm').disabled = !inQuestion || ui.selection === null;
      $('mill-confirm-help').textContent = ui.selection === null ? 'Elige una opción para poder confirmar.' : 'Tu selección: ' + LETTERS[ui.selection] + '. Puedes cambiarla hasta confirmar.';
      $('mill-walk-label').textContent = 'Retirarse con ' + points(l.banked);
      $('mill-walk').disabled = !inQuestion;
      setLifelineButton('ll-fifty', l.lifelines.fifty, inQuestion);
      setLifelineButton('ll-audience', l.lifelines.audience, inQuestion);
      setLifelineButton('ll-friend', l.lifelines.friend, inQuestion);
      if (!inQuestion) { $('ll-friend-pick').hidden = true; $('mill-confirm-panel').hidden = true; $('mill-walk-panel').hidden = true; }
      renderFriendTargets(dto);
    }

    // Público.
    var audience = $('mill-audience-actions');
    audience.hidden = isContestant;
    if (!isContestant) {
      $('mill-predict-status').textContent = q.myPrediction === null
        ? 'Eres público: elige en secreto qué responderías. Si aciertas, sumas 1 punto.'
        : 'Tu predicción: ' + LETTERS[q.myPrediction] + '. Puedes cambiarla hasta que ' + l.contestantName + ' confirme.';
    }
    $('mill-predict-count').textContent = q.predictions + ' de ' + q.audienceSize + ' del público ya eligieron.';

    // Resultado de la consulta al público (todos lo ven).
    renderBars($('mill-audience-result'), q.audience ? q.audience.counts : null, q.audience ? 'Consulta al público (' + q.audience.total + ' votos)' : '', null);

    // Llamada: sugerencia para el concursante o formulario para el compañero.
    var friendBox = $('mill-friend-box');
    var showSuggestion = isContestant && q.friend && q.friend.answered;
    var showForm = q.lifeline === 'friend' && q.friend && q.friend.isMe;
    friendBox.hidden = !(showSuggestion || showForm);
    $('mill-friend-suggestion').hidden = !showSuggestion;
    $('mill-friend-form').hidden = !showForm;
    if (showSuggestion) {
      $('mill-friend-suggestion').textContent = q.friend.name + ' sugiere la ' + LETTERS[q.friend.option] + (q.friend.comment ? ': «' + q.friend.comment + '»' : '.');
    }
    if (showForm) {
      $('mill-friend-send').disabled = q.myPrediction === null;
      $('mill-friend-help').textContent = q.myPrediction === null ? 'Primero elige una opción arriba.' : 'Vas a sugerir la ' + LETTERS[q.myPrediction] + '.';
    }

    // Anfitrión: terminar la escalera si el concursante se desconectó.
    var contestant = dto.players.filter(function (p) { return p.turnState === 'hotseat'; })[0];
    $('mill-end-ladder').hidden = !(dto.me.isHost && !isContestant && contestant && !contestant.connected);
  }

  function setLifelineButton(id, used, enabled) {
    var button = $(id);
    button.disabled = used || !enabled;
    button.classList.toggle('is-used', used);
    var status = button.querySelector('.ll-status');
    if (status) status.textContent = used ? 'Usado' : '';
  }

  function renderFriendTargets(dto) {
    var select = $('ll-friend-target');
    var others = dto.players.filter(function (p) { return !p.isMe; });
    var key = JSON.stringify(others.map(function (p) { return [p.id, p.name, p.connected]; }));
    if (select.getAttribute('data-key') === key) return;
    select.setAttribute('data-key', key);
    var current = select.value;
    select.textContent = '';
    others.forEach(function (p) {
      var option = el('option', null, p.name + (p.connected ? '' : ' (desconectado)'));
      option.value = p.id;
      select.appendChild(option);
    });
    if (current) select.value = current;
  }

  /** Barras de porcentajes A–D (consulta al público y revelación). */
  function renderBars(container, counts, title, correct) {
    container.hidden = !counts;
    if (!counts) return;
    container.textContent = '';
    container.appendChild(el('p', 'bars-title', title));
    var total = counts.reduce(function (a, b) { return a + b; }, 0);
    var list = el('ul', 'bars');
    counts.forEach(function (n, i) {
      var pct = total ? Math.round((n / total) * 100) : 0;
      var li = el('li', 'bar-row' + (correct === i ? ' is-correct' : ''));
      li.appendChild(el('span', 'bar-letter', LETTERS[i]));
      var track = el('span', 'tally-track');
      track.setAttribute('aria-hidden', 'true');
      var bar = el('span', 'tally-bar');
      bar.style.width = pct + '%';
      track.appendChild(bar);
      li.appendChild(track);
      li.appendChild(el('span', 'bar-pct', pct + ' %'));
      li.setAttribute('aria-label', LETTERS[i] + ': ' + pct + ' por ciento (' + n + ')');
      list.appendChild(li);
    });
    container.appendChild(list);
  }

  /* ---------- Revelación ---------- */

  var RESULT_TEXT = {
    correct: '¡Correcto!',
    wrong: 'Respuesta incorrecta',
    timeout: 'Se acabó el tiempo',
    walk: 'Se retiró',
    ended: 'El anfitrión terminó la escalera',
  };

  function renderReveal(dto) {
    var box = $('mill-reveal');
    var show = dto.phase === 'reveal' && Boolean(dto.reveal);
    box.hidden = !show;
    if (!show) return;
    var r = dto.reveal;
    var l = dto.ladder;
    var good = r.result === 'correct';
    $('mill-rv-banner').setAttribute('data-result', good ? 'good' : r.result === 'walk' ? 'neutral' : 'bad');
    $('mill-rv-title').textContent = RESULT_TEXT[r.result];
    var detail;
    if (good) detail = (l.isMine ? 'Sumas ' : l.contestantName + ' suma ') + points(l.banked) + (r.endsLadder ? ' y completa la escalera.' : '.');
    else if (r.result === 'walk') detail = (l.isMine ? 'Te llevas ' : l.contestantName + ' se lleva ') + points(l.banked) + '.';
    else detail = (l.isMine ? 'Conservas tu seguro: ' : l.contestantName + ' conserva su seguro: ') + points(l.secured) + '.';
    $('mill-rv-detail').textContent = detail;
    $('mill-rv-question').textContent = dto.question.text;
    renderOptions(dto, 'reveal', 'mill-rv-options');
    $('mill-rv-expl').textContent = r.explanation;
    $('mill-rv-source').textContent = r.source ? 'Fuente: ' + r.source : '';
    var mine = r.myHit === null ? '' : r.myHit ? 'Acertaste tu predicción: +1 punto.' : 'Tu predicción no fue la correcta.';
    $('mill-rv-mine').textContent = mine;
    $('mill-rv-mine').hidden = !mine;
    $('mill-rv-hits').textContent = r.hits.length ? 'Acertaron como público: ' + r.hits.join(', ') + ' (+1 punto).' : 'Nadie del público acertó esta vez.';
    renderBars($('mill-rv-bars'), r.counts.some(function (n) { return n > 0; }) ? r.counts : null, 'Predicciones del público', r.correct);
    var canNext = dto.me.isHost || l.isMine;
    $('mill-next').hidden = !canNext;
    $('mill-next-label').textContent = r.endsLadder ? 'Ver el resultado de la ronda' : 'Siguiente pregunta';
    var key = dto.gameId + ':' + l.level + ':' + r.result;
    if (ui.announcedReveal !== key) {
      ui.announcedReveal = key;
      shell.announce(RESULT_TEXT[r.result] + '. La respuesta correcta era la ' + LETTERS[r.correct] + '. ' + mine);
    }
  }

  /* ---------- Fin de ronda y final ---------- */

  var OUTCOME_TEXT = {
    complete: function (n, p) { return n + ' completó la escalera con ' + p + '. ¡Millonario!'; },
    walk: function (n, p) { return n + ' se retiró con ' + p + '.'; },
    wrong: function (n, p, lvl) { return n + ' falló en la pregunta ' + lvl + ' y se lleva ' + p + '.'; },
    timeout: function (n, p, lvl) { return 'A ' + n + ' se le acabó el tiempo en la pregunta ' + lvl + '; se lleva ' + p + '.'; },
    ended: function (n, p) { return 'Se terminó la escalera de ' + n + '; conserva ' + p + '.'; },
  };

  function renderRoundEnd(dto) {
    var box = $('mill-roundend');
    var show = dto.phase === 'roundEnd' && Boolean(dto.roundEnd);
    box.hidden = !show;
    if (!show) return;
    var r = dto.roundEnd;
    var name = r.isMine ? 'Tú' : r.contestantName;
    $('mill-re-banner').setAttribute('data-result', r.kind === 'complete' ? 'good' : r.points > 0 ? 'neutral' : 'bad');
    $('mill-re-title').textContent = r.kind === 'complete' ? '¡Escalera completa!' : 'Fin de la ronda';
    $('mill-re-detail').textContent = OUTCOME_TEXT[r.kind](name, points(r.points), r.level);
    $('mill-re-topic').textContent = r.topic.text;
    $('mill-re-topic-expl').textContent = r.topic.explanation;
    $('mill-re-next').textContent = r.isLast ? 'El podio aparece en ' : 'La siguiente ronda empieza en ';
    $('mill-continue').hidden = !dto.me.isHost;
    $('mill-continue-label').textContent = r.isLast ? 'Ver el podio' : 'Continuar';
  }

  function renderFinal(dto) {
    var box = $('mill-final');
    var show = dto.phase === 'finished' && Boolean(dto.series);
    box.hidden = !show;
    if (!show) return;
    $('mill-play-again').hidden = !dto.me.isHost;
    var scores = dto.series.scores;
    var key = JSON.stringify(scores);
    if (ui.podiumKey === key) return;
    ui.podiumKey = key;
    var podium = $('mill-podium');
    podium.textContent = '';
    var places = { 1: 'Primer puesto', 2: 'Segundo puesto', 3: 'Tercer puesto' };
    [1, 2, 3].forEach(function (rank) {
      var group = scores.filter(function (s) { return s.rank === rank; });
      if (group.length === 0) return;
      var li = el('li', 'podium-step podium-' + rank);
      li.setAttribute('data-rank', String(rank));
      li.appendChild(el('span', 'visually-hidden', places[rank] + ': '));
      var names = el('div', 'podium-names');
      group.forEach(function (s) {
        var who = el('span', 'podium-name' + (s.isMe ? ' is-me' : ''));
        who.appendChild(shell.avatar({ name: s.name }));
        who.appendChild(el('span', null, s.name + (s.isMe ? ' (tú)' : '')));
        names.appendChild(who);
      });
      li.appendChild(names);
      li.appendChild(el('span', 'podium-points', points(group[0].points)));
      var block = el('span', 'podium-block', String(rank));
      block.setAttribute('aria-hidden', 'true');
      li.appendChild(block);
      podium.appendChild(li);
    });
    var ranking = $('mill-ranking');
    ranking.textContent = '';
    scores.forEach(function (s) {
      var li = el('li', 'ranking-row mill-ranking-row' + (s.isMe ? ' is-me' : ''));
      li.appendChild(el('span', 'ranking-rank', s.rank + '.º'));
      li.appendChild(el('span', 'ranking-name', s.name + (s.isMe ? ' (tú)' : '')));
      li.appendChild(el('span', 'ranking-detail', 'Escalera ' + s.ladderPoints + ' · Público ' + s.audiencePoints));
      li.appendChild(el('span', 'ranking-points', points(s.points)));
      ranking.appendChild(li);
    });
    var winners = scores.filter(function (s) { return s.rank === 1; }).map(function (s) { return s.name; });
    shell.announce('Terminó la serie. Primer puesto: ' + winners.join(' y ') + '.');
  }

  /* ---------- Render principal ---------- */

  var TITLES = {
    fastest: 'Dedo más rápido',
    fastestResult: 'Dedo más rápido',
    question: 'Silla caliente',
    lifeline: 'Silla caliente',
    reveal: 'Respuesta',
    roundEnd: 'Fin de la ronda',
    finished: 'Podio',
  };

  function render(dto) {
    if (!dto || dto.gameType !== 'millonario') return;
    renderLobby(dto);
    if (dto.phase === 'lobby') { stopTicker(); return; }
    var title = TITLES[dto.phase] || '';
    if ($('mill-title').textContent !== title) $('mill-title').textContent = title;
    $('mill-round').textContent = dto.series ? 'Ronda ' + dto.series.current + ' de ' + dto.series.total : '';
    renderFastest(dto);
    renderFastestResult(dto);
    renderQuestion(dto);
    renderReveal(dto);
    renderRoundEnd(dto);
    renderFinal(dto);
    renderLadderPanel(dto);
    if (dto.phase === 'fastest' && serverNow() < dto.fastest.startsAt) startTicker(); else stopTicker();
  }

  /** Durante la cuenta atrás, repinta a tiempo para mostrar la pregunta a la vez a todos. */
  function startTicker() {
    if (ui.ticker) return;
    ui.ticker = setInterval(function () {
      var dto = shell.state.lastDto;
      if (!dto || dto.phase !== 'fastest') { stopTicker(); return; }
      renderFastest(dto);
      if (serverNow() >= dto.fastest.startsAt) {
        stopTicker();
        var first = $('mill-order-items').querySelector('button');
        if (first) first.focus();
        shell.announce('¡Ya! Ordena los elementos.');
      }
    }, 200);
  }

  function stopTicker() {
    if (ui.ticker) { clearInterval(ui.ticker); ui.ticker = null; }
  }

  function phaseMessage(dto) {
    switch (dto.phase) {
      case 'fastest': return 'Dedo más rápido: prepárate para ordenar.';
      case 'fastestResult': return dto.fastest && dto.fastest.result && dto.fastest.result.winnerName
        ? dto.fastest.result.winnerName + ' pasa a la silla caliente.' : 'Nadie acertó. Va otra pregunta.';
      case 'question': return dto.ladder ? stakeText(dto.ladder) + '.' : '';
      case 'lifeline': return 'Comodín en curso.';
      case 'roundEnd': return 'Terminó la ronda.';
      case 'finished': return 'Terminó la serie. Mira el podio.';
      case 'lobby': return 'Todos están en la sala de espera.';
      default: return '';
    }
  }

  /* ---------- Eventos ---------- */

  function init(api) {
    shell = api;
    fillSettingsForm('mcreate', OPTIONS.defaults);
    ['mcreate', 'mset'].forEach(function (prefix) {
      $(prefix + '-bank').addEventListener('change', function () { updateCapacity(prefix); });
      $(prefix + '-ladder').addEventListener('change', function () { updateCapacity(prefix); });
    });
    $('mset-form').addEventListener('change', function () { setDirty(true); });
    $('mset-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var settings = readSettingsForm('mset');
      shell.sendAction('settings', settings, {
        button: $('mset-form').querySelector('button[type="submit"]'),
        onSuccess: function (dto) {
          setDirty(false);
          ui.settingsSaved = null;
          renderLobby(dto);
          shell.announce('Configuración guardada: ' + settingsSummary(dto.settings));
        },
      });
    });
    $('mill-order-undo').addEventListener('click', function () {
      ui.picked.pop();
      var dto = shell.state.lastDto;
      if (dto && dto.fastest) renderOrderPicker(dto.fastest);
    });
    $('mill-order-send').addEventListener('click', function () {
      if (ui.picked.length !== 4) return;
      shell.sendAction('order', { order: ui.picked.slice() }, { button: $('mill-order-send') });
    });
    $('mill-confirm').addEventListener('click', function () {
      if (ui.selection === null) return;
      $('mill-confirm-text').textContent = '¿Confirmas tu respuesta ' + LETTERS[ui.selection] + '? Después no se puede cambiar.';
      $('mill-confirm-panel').hidden = false;
      $('mill-confirm-yes').focus();
    });
    $('mill-confirm-no').addEventListener('click', function () { $('mill-confirm-panel').hidden = true; $('mill-confirm').focus(); });
    $('mill-confirm-yes').addEventListener('click', function () {
      $('mill-confirm-panel').hidden = true;
      shell.sendAction('confirm', { option: ui.selection }, { button: $('mill-confirm-yes') });
    });
    $('mill-walk').addEventListener('click', function () { $('mill-walk-panel').hidden = false; $('mill-walk-yes').focus(); });
    $('mill-walk-no').addEventListener('click', function () { $('mill-walk-panel').hidden = true; $('mill-walk').focus(); });
    $('mill-walk-yes').addEventListener('click', function () {
      $('mill-walk-panel').hidden = true;
      shell.sendAction('walkAway', null, { button: $('mill-walk-yes') });
    });
    $('ll-fifty').addEventListener('click', function () {
      shell.sendAction('fiftyFifty', null, { button: $('ll-fifty'), onSuccess: function () { shell.announce('50:50: se eliminaron dos opciones incorrectas.'); } });
    });
    $('ll-audience').addEventListener('click', function () { shell.sendAction('askAudience', null, { button: $('ll-audience') }); });
    $('ll-friend').addEventListener('click', function () { $('ll-friend-pick').hidden = false; $('ll-friend-target').focus(); });
    $('ll-friend-cancel').addEventListener('click', function () { $('ll-friend-pick').hidden = true; $('ll-friend').focus(); });
    $('ll-friend-go').addEventListener('click', function () {
      $('ll-friend-pick').hidden = true;
      shell.sendAction('callFriend', { playerId: $('ll-friend-target').value }, { button: $('ll-friend-go') });
    });
    $('mill-friend-send').addEventListener('click', function () {
      var dto = shell.state.lastDto;
      if (!dto || !dto.question || dto.question.myPrediction === null) return;
      shell.sendAction('friendSuggest', { option: dto.question.myPrediction, comment: $('mill-friend-comment').value }, {
        button: $('mill-friend-send'),
        onSuccess: function () { $('mill-friend-comment').value = ''; shell.announce('Sugerencia enviada.'); },
      });
    });
    $('mill-end-ladder').addEventListener('click', function () { shell.sendAction('endLadder', null, { button: $('mill-end-ladder') }); });
    $('mill-next').addEventListener('click', function () { shell.sendAction('next', null, { button: $('mill-next') }); });
    $('mill-continue').addEventListener('click', function () { shell.sendAction('continue', null, { button: $('mill-continue') }); });
    $('mill-play-again').addEventListener('click', function () { shell.sendAction('playAgain', null, { button: $('mill-play-again') }); });
    $('mill-leave').addEventListener('click', function () { shell.sendAction('leave', null, { button: $('mill-leave') }); });
  }

  window.MillonarioUI = {
    OPTIONS: OPTIONS,
    PHASE_LABELS: PHASE_LABELS,
    PHASE_ICONS: PHASE_ICONS,
    init: init,
    render: render,
    phaseMessage: phaseMessage,
    readCreateSettings: function () { return readSettingsForm('mcreate'); },
    isLadderPhase: function (phase) { return ['question', 'lifeline', 'reveal', 'roundEnd'].indexOf(phase) !== -1; },
  };
})();
