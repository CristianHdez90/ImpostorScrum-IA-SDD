/*
 * Millonario Ágil — interfaz (SPEC-FEAT-012).
 * El anfitrión presenta: su pantalla es la principal (proyectable) con la consola.
 * Los participantes juegan desde el móvil. La sala, la sesión, el QR y la
 * sincronización son los compartidos (`app.js`). Este archivo no contiene
 * preguntas ni respuestas: llegan del servidor cuando corresponde.
 */
(function () {
  'use strict';

  // Opciones públicas de configuración. Una prueba verifica que coincidan con el servidor.
  var OPTIONS = Object.freeze({"categories":[{"id":"musica","label":"Música","group":"cultura","count":50},{"id":"geografia","label":"Geografía","group":"cultura","count":50},{"id":"peliculas","label":"Películas taquilleras","group":"cultura","count":50},{"id":"historia","label":"Historia","group":"cultura","count":50},{"id":"scrum","label":"Scrum","group":"agil","count":18},{"id":"agil","label":"Agilidad y Kanban","group":"agil","count":18},{"id":"qa","label":"QA y pruebas","group":"agil","count":18},{"id":"devops","label":"DevOps","group":"agil","count":18},{"id":"ia","label":"IA para equipos","group":"agil","count":18}],"ladder":[5,10,15],"questionSeconds":[20,30,45,60],"defaults":{"categories":["musica","geografia","peliculas","historia"],"ladder":10,"questionSeconds":30},"maxPlayers":50});

  var LETTERS = ['A', 'B', 'C', 'D'];
  var PHASE_LABELS = { selecting: 'Sorteo', intro: 'Concursante', question: 'Pregunta', lifeline: 'Comodín', answer: 'Respuesta', finished: 'Final' };
  var PHASE_ICONS = { selecting: 'i-users', intro: 'i-trophy', question: 'i-question', lifeline: 'i-users', answer: 'i-eye', finished: 'i-trophy' };
  var REASONS = { wrong: 'Respuesta incorrecta', timeout: 'Se acabó el tiempo', complete: 'Completó la escalera', forced: 'Cambio de concursante', finished: 'Fin de la partida' };

  var shell = null;
  var Sounds = window.GameSounds;
  var $ = function (id) { return document.getElementById(id); };
  var ui = {
    optionKeys: {},
    selectionKey: '',
    selection: null,
    settingsSaved: null,
    settingsDirty: false,
    ticker: null,
    roller: null,
    last: { phase: null, gameId: null, questionKey: '', answerKey: '', players: 0, paused: false, finished: '' },
    warned10: '',
    lastUrgent: -1,
    pendingConfirm: null,
    podiumKey: '',
    reveal: { key: '', until: 0, timer: null },
  };

  function el(tag, className, text) { return shell.el(tag, className, text); }
  function points(n) { return n === 1 ? '1 punto' : n + ' puntos'; }
  function hits(n) { return n === 1 ? '1 acierto' : n + ' aciertos'; }
  function serverNow() { return Date.now() + shell.state.clockOffset; }
  function seconds(ms) { return (ms / 1000).toFixed(1).replace('.', ',') + ' s'; }
  function clock(at) {
    var d = new Date(at);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* ---------- Configuración ---------- */

  function timeText(n) { return n + ' segundos'; }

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

  function fillCategories(container, selected) {
    if (container.children.length === 0) {
      [['cultura', 'Cultura general'], ['agil', 'Temas ágiles']].forEach(function (group) {
        var box = el('div', 'category-group');
        box.appendChild(el('p', 'category-group-title', group[1]));
        OPTIONS.categories.filter(function (c) { return c.group === group[0]; }).forEach(function (c) {
          var label = el('label', 'category-option');
          var input = document.createElement('input');
          input.type = 'checkbox';
          input.value = c.id;
          label.appendChild(input);
          label.appendChild(el('span', null, c.label + ' (' + c.count + ')'));
          box.appendChild(label);
        });
        container.appendChild(box);
      });
    }
    var inputs = container.querySelectorAll('input');
    for (var i = 0; i < inputs.length; i += 1) inputs[i].checked = selected.indexOf(inputs[i].value) !== -1;
  }

  function fillSettingsForm(prefix, s) {
    fillCategories($(prefix + '-categories'), s.categories);
    fillSelect($(prefix + '-ladder'), OPTIONS.ladder.map(function (n) { return { value: n, label: n + ' preguntas' }; }), s.ladder);
    fillSelect($(prefix + '-qtime'), OPTIONS.questionSeconds.map(function (n) { return { value: n, label: timeText(n) }; }), s.questionSeconds);
  }

  function readSettingsForm(prefix) {
    var inputs = $(prefix + '-categories').querySelectorAll('input:checked');
    var categories = [];
    for (var i = 0; i < inputs.length; i += 1) categories.push(inputs[i].value);
    return { categories: categories, ladder: Number($(prefix + '-ladder').value), questionSeconds: Number($(prefix + '-qtime').value) };
  }

  function labelOf(id) {
    for (var i = 0; i < OPTIONS.categories.length; i += 1) if (OPTIONS.categories[i].id === id) return OPTIONS.categories[i].label;
    return id;
  }

  function settingsSummary(s) {
    return s.categories.map(labelOf).join(', ') + ' · hasta ' + s.ladder + ' preguntas por concursante · ' + s.questionSeconds + ' s por pregunta.';
  }

  function renderLobby(dto) {
    $('mset-summary').textContent = settingsSummary(dto.settings);
    var editable = dto.me.isHost && dto.phase === 'lobby';
    $('mset-form').hidden = !editable;
    if (!editable) { ui.settingsSaved = null; ui.settingsDirty = false; return; }
    var key = JSON.stringify(dto.settings);
    if (ui.settingsSaved === null || (key !== ui.settingsSaved && !ui.settingsDirty)) fillSettingsForm('mset', dto.settings);
    ui.settingsSaved = key;
    // Sonido de bienvenida en la pantalla del anfitrión cuando entra alguien.
    var count = dto.capacity.count;
    if (count > ui.last.players && ui.last.players > 0) Sounds.play('welcome');
    ui.last.players = count;
  }

  /* ---------- Paneles laterales: ranking e historial ---------- */

  function renderSide(dto) {
    var inGame = dto.phase !== 'lobby';
    $('mill-rank-panel').hidden = !inGame;
    $('mill-hist-panel').hidden = !inGame;
    if (!inGame) return;
    if (isRevealing(dto)) return; // el ranking y el historial no adelantan el resultado
    var top = dto.phase === 'finished' || dto.me.isHost ? dto.ranking : dto.ranking.slice(0, 10);
    $('mill-rank-heading').textContent = dto.phase === 'finished' ? 'Clasificación final' : 'Ranking (top 10)';
    var list = $('mill-rank');
    var finished = dto.phase === 'finished';
    var shown = finished ? top : top.filter(function (s) { return s.status !== 'waiting' || s.points > 0; });
    var key = JSON.stringify([shown, dto.phase === 'finished']);
    if (list.getAttribute('data-key') !== key) {
      list.setAttribute('data-key', key);
      list.textContent = '';
      shown.slice(0, dto.phase === 'finished' ? shown.length : 10).forEach(function (s) {
        var li = el('li', 'rank-row' + (s.isMe ? ' is-me' : '') + (s.status === 'playing' ? ' is-playing' : ''));
        li.appendChild(el('span', 'rank-pos', s.rank + '.º'));
        li.appendChild(shell.avatar({ name: s.name }));
        var who = el('span', 'rank-who');
        who.appendChild(el('span', 'rank-name', s.name + (s.isMe ? ' (tú)' : '')));
        who.appendChild(el('span', 'rank-meta', hits(s.correct) + ' · ' + seconds(s.timeMs)));
        li.appendChild(who);
        li.appendChild(el('span', 'rank-points', String(s.points)));
        list.appendChild(li);
      });
    }
    $('mill-rank-empty').hidden = shown.length > 0;

    var hist = $('mill-hist');
    var hkey = JSON.stringify(dto.history);
    if (hist.getAttribute('data-key') !== hkey) {
      hist.setAttribute('data-key', hkey);
      hist.textContent = '';
      dto.history.forEach(function (h) {
        var li = el('li', 'hist-row' + (h.isMe ? ' is-me' : ''));
        li.appendChild(el('span', 'hist-time', clock(h.at)));
        var who = el('span', 'hist-who');
        who.appendChild(el('span', 'hist-name', h.name));
        who.appendChild(el('span', 'hist-meta', points(h.points) + ' · ' + hits(h.correct) + ' · nivel ' + h.level + (h.category ? ' · ' + h.category : '') + ' · ' + (REASONS[h.reason] || '')));
        li.appendChild(who);
        hist.appendChild(li);
      });
    }
    $('mill-hist-empty').hidden = dto.history.length > 0;
  }

  /* ---------- Consola del anfitrión ---------- */

  function renderConsole(dto) {
    var box = $('mill-console');
    var show = dto.me.isHost && dto.phase !== 'lobby' && dto.phase !== 'finished';
    box.hidden = !show;
    if (!show) return;
    var active = dto.phase !== 'finished';
    var st = dto.stats;
    $('mill-stats').textContent = st ? 'Turno ' + st.turn + ' · ' + st.done + ' de ' + st.total + ' ya jugaron · ' + st.waiting + ' en espera' : '';
    $('mc-pause').disabled = !active;
    $('mc-pause-label').textContent = dto.paused ? 'Reanudar' : 'Pausar';
    $('mc-pause').setAttribute('aria-pressed', dto.paused ? 'true' : 'false');
    $('mc-next').hidden = ['selecting', 'intro', 'answer'].indexOf(dto.phase) === -1;
    $('mc-next').disabled = Boolean(dto.paused);
    $('mc-skip').disabled = ['question', 'lifeline'].indexOf(dto.phase) === -1;
    $('mc-change').disabled = ['intro', 'question', 'lifeline', 'answer'].indexOf(dto.phase) === -1;
    $('mc-finish').disabled = !active;
    if (!active) $('mc-confirm').hidden = true;
  }

  function askConsole(text, action) {
    ui.pendingConfirm = action;
    $('mc-confirm-text').textContent = text;
    $('mc-confirm').hidden = false;
    $('mc-confirm-yes').focus();
  }

  /* ---------- Mi estado (participantes) ---------- */

  function renderMe(dto) {
    var box = $('mill-me');
    var s = dto.myScore;
    var show = !dto.me.isHost && Boolean(s) && dto.phase !== 'finished';
    box.hidden = !show;
    if (!show) return;
    var text;
    if (s.status === 'playing') text = '¡Es tu turno! ' + points(s.points) + ' · posición ' + s.rank + '.º';
    else if (s.status === 'done') text = 'Ya jugaste: ' + points(s.points) + ', ' + hits(s.correct) + ' · posición provisional ' + s.rank + '.º';
    else text = 'En espera: el sorteo puede elegirte en cualquier momento.';
    if (box.textContent !== text) box.textContent = text;
    box.setAttribute('data-status', s.status);
  }

  /* ---------- Sorteo y presentación ---------- */

  function renderSelecting(dto) {
    var box = $('mill-selecting');
    box.hidden = dto.phase !== 'selecting';
    if (box.hidden) { stopRoller(); return; }
    var names = dto.selection ? dto.selection.candidates : [];
    if (!ui.roller && names.length) {
      var i = 0;
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      $('mill-roller').textContent = reduce ? '¿Quién será?' : names[0];
      if (!reduce) {
        ui.roller = setInterval(function () {
          i = (i + 1) % names.length;
          $('mill-roller').textContent = names[i];
        }, 110);
      }
    }
  }

  function stopRoller() {
    if (ui.roller) { clearInterval(ui.roller); ui.roller = null; }
  }

  function renderIntro(dto) {
    var box = $('mill-intro');
    box.hidden = dto.phase !== 'intro' || !dto.contestant;
    if (box.hidden) return;
    var c = dto.contestant;
    $('mill-intro-name').textContent = c.isMe ? '¡' + c.name + ', eres tú!' : c.name;
    $('mill-intro-points').textContent = points(c.points);
    $('mill-intro-rank').textContent = c.rank + '.º';
    $('mill-intro-correct').textContent = String(c.correct);
  }

  /* ---------- Pregunta ---------- */

  function renderOptions(dto, mode, containerId) {
    // mode: 'contestant' | 'vote' | 'friend' | 'view' | 'answer'
    var q = dto.question;
    var box = $(containerId);
    var questionKey = dto.gameId + '|' + q.level + '|' + q.text;
    if (ui.selectionKey !== questionKey) { ui.selectionKey = questionKey; ui.selection = null; }
    var interactive = mode === 'contestant' || mode === 'vote' || mode === 'friend';
    var key = [questionKey, q.removed.join(','), mode].join('|');
    if (ui.optionKeys[containerId] !== key) {
      ui.optionKeys[containerId] = key;
      box.textContent = '';
      q.options.forEach(function (text, i) {
        var label = el('label', 'answer' + (interactive ? '' : ' is-static'));
        label.setAttribute('data-index', String(i));
        var input = document.createElement('input');
        input.type = 'radio';
        input.name = containerId;
        input.value = String(i);
        input.className = 'visually-hidden';
        input.disabled = !interactive || q.removed.indexOf(i) !== -1;
        input.addEventListener('change', function () { onOptionChosen(i, mode); });
        label.appendChild(input);
        label.appendChild(el('span', 'answer-letter', LETTERS[i]));
        label.appendChild(el('span', 'answer-text', text));
        if (q.removed.indexOf(i) !== -1) label.appendChild(el('span', 'answer-tag', 'Eliminada'));
        box.appendChild(label);
      });
    }
    var selected = mode === 'contestant' ? ui.selection : (mode === 'vote' || mode === 'friend') ? q.myVote : null;
    var a = dto.answer;
    var labels = box.querySelectorAll('.answer');
    for (var i = 0; i < labels.length; i += 1) {
      var index = Number(labels[i].getAttribute('data-index'));
      var input = labels[i].querySelector('input');
      if (interactive) input.checked = selected === index;
      labels[i].classList.toggle('is-selected', interactive && selected === index);
      labels[i].classList.toggle('is-removed', q.removed.indexOf(index) !== -1);
      labels[i].classList.toggle('is-correct', Boolean(a) && a.correct === index);
      labels[i].classList.toggle('is-wrong', Boolean(a) && a.chosen === index && a.correct !== index);
      var mark = labels[i].querySelector('.answer-mark');
      var markText = a ? (a.correct === index ? 'Correcta' : a.chosen === index ? 'Elegida' : '') : '';
      if (markText && !mark) { mark = el('span', 'answer-mark'); labels[i].appendChild(mark); }
      if (mark) { mark.textContent = markText; mark.hidden = !markText; }
    }
  }

  function onOptionChosen(index, mode) {
    var dto = shell.state.lastDto;
    if (!dto || !dto.question) return;
    if (mode === 'contestant') {
      ui.selection = index;
      $('mill-confirm-panel').hidden = true;
      renderQuestion(dto);
      return;
    }
    if (mode === 'vote') {
      shell.sendAction('audienceVote', { option: index }, { onSuccess: function () { shell.announce('Voto registrado: ' + LETTERS[index] + '.'); } });
      return;
    }
    if (mode === 'friend') {
      // La sugerencia usa la opción marcada; se guarda localmente hasta enviarla.
      ui.friendChoice = index;
      dto.question.myVote = index;
      renderQuestion(dto);
    }
  }

  function renderQuestion(dto) {
    var box = $('mill-question');
    var show = (dto.phase === 'question' || dto.phase === 'lifeline') && Boolean(dto.question);
    box.hidden = !show;
    if (!show) return;
    var q = dto.question;
    var l = dto.ladder;
    var role = dto.me.role;
    var isContestant = role === 'contestant';
    var c = dto.contestant;
    var isFriend = q.lifeline === 'friend' && q.friend && q.friend.isMe;
    var canVote = q.lifeline === 'audience' && role === 'player';
    if (isFriend && ui.friendChoice !== undefined && ui.friendKey === dto.gameId + q.level) q.myVote = ui.friendChoice;
    if (ui.friendKey !== dto.gameId + q.level) { ui.friendKey = dto.gameId + q.level; ui.friendChoice = undefined; }

    $('mill-q-category').textContent = q.category;
    $('mill-q-level').textContent = 'Pregunta ' + l.level + ' de ' + l.size + ' · vale ' + points(l.values[l.level - 1]);
    $('mill-q-who').textContent = c ? (c.isMe ? 'Responde: tú' : 'Responde: ' + c.name + ' · ' + points(c.points)) : '';
    $('mill-q-text').textContent = q.text;
    var mode = isContestant ? 'contestant' : canVote ? 'vote' : isFriend ? 'friend' : 'view';
    renderOptions(dto, mode, 'mill-q-options');

    var notice = $('mill-q-lifeline');
    var text = '';
    if (q.lifeline === 'audience') {
      text = isContestant ? 'Consultaste al público: están votando. El reloj está en pausa.'
        : role === 'player' ? '¡Consulta al público! Elige la opción que crees correcta. Tu voto es secreto.'
          : 'Consulta al público en curso: ' + q.votes + ' de ' + q.voters + ' votaron. El reloj está en pausa.';
    } else if (q.lifeline === 'friend' && q.friend) {
      text = isFriend ? (c ? c.name : 'El concursante') + ' te llamó: elige la opción que recomiendas y envíala. Solo la verá esa persona.'
        : isContestant ? 'Llamaste a ' + q.friend.name + '. Esperando su sugerencia… (el reloj está en pausa)'
          : (c ? c.name : 'El concursante') + ' llamó a ' + q.friend.name + '. El reloj está en pausa.';
    }
    notice.textContent = text;
    notice.hidden = !text;

    var vote = $('mill-vote-box');
    vote.hidden = !canVote;
    if (canVote) vote.textContent = q.myVote === null ? 'Toca una opción para votar.' : 'Tu voto: ' + LETTERS[q.myVote] + '. Puedes cambiarlo mientras dure la consulta.';

    $('mill-contestant-actions').hidden = !isContestant;
    if (isContestant) {
      var inQuestion = dto.phase === 'question' && !dto.paused;
      $('mill-confirm').disabled = !inQuestion || ui.selection === null;
      $('mill-confirm-help').textContent = ui.selection === null ? 'Elige una opción para poder confirmar.' : 'Tu selección: ' + LETTERS[ui.selection] + '. Puedes cambiarla hasta confirmar.';
      setLifelineButton('ll-fifty', l.lifelines.fifty, inQuestion);
      setLifelineButton('ll-audience', l.lifelines.audience, inQuestion);
      setLifelineButton('ll-friend', l.lifelines.friend, inQuestion);
      if (!inQuestion) { $('ll-friend-pick').hidden = true; $('mill-confirm-panel').hidden = true; }
      renderFriendTargets(dto);
    }
    $('mill-watch').hidden = isContestant || canVote || isFriend || dto.me.isHost;

    renderBars($('mill-audience-result'), q.audience ? q.audience.counts : null, q.audience ? 'Consulta al público (' + q.audience.total + ' votos)' : '');

    var friendBox = $('mill-friend-box');
    var showSuggestion = isContestant && q.friend && q.friend.answered;
    friendBox.hidden = !(showSuggestion || isFriend);
    $('mill-friend-suggestion').hidden = !showSuggestion;
    $('mill-friend-form').hidden = !isFriend;
    if (showSuggestion) {
      $('mill-friend-suggestion').textContent = q.friend.name + ' sugiere la ' + LETTERS[q.friend.option] + (q.friend.comment ? ': «' + q.friend.comment + '»' : '.');
    }
    if (isFriend) {
      $('mill-friend-send').disabled = q.myVote === null || q.myVote === undefined;
      $('mill-friend-help').textContent = q.myVote === null || q.myVote === undefined ? 'Primero elige una opción arriba.' : 'Vas a sugerir la ' + LETTERS[q.myVote] + '.';
    }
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
    var others = dto.players.filter(function (p) { return !p.isMe && !p.isHost; });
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

  function renderBars(container, counts, title) {
    container.hidden = !counts;
    if (!counts) return;
    var key = JSON.stringify([counts, title]);
    if (container.getAttribute('data-key') === key) return;
    container.setAttribute('data-key', key);
    container.textContent = '';
    container.appendChild(el('p', 'bars-title', title));
    var total = counts.reduce(function (a, b) { return a + b; }, 0);
    var list = el('ul', 'bars');
    counts.forEach(function (n, i) {
      var pct = total ? Math.round((n / total) * 100) : 0;
      var li = el('li', 'bar-row');
      li.appendChild(el('span', 'bar-letter', LETTERS[i]));
      var track = el('span', 'tally-track');
      track.setAttribute('aria-hidden', 'true');
      var bar = el('span', 'tally-bar');
      bar.style.width = pct + '%';
      track.appendChild(bar);
      li.appendChild(track);
      li.appendChild(el('span', 'bar-pct', pct + ' %'));
      li.setAttribute('aria-label', LETTERS[i] + ': ' + pct + ' por ciento');
      list.appendChild(li);
    });
    container.appendChild(list);
  }

  /* ---------- Respuesta ---------- */

  /**
   * Suspenso antes de revelar (como en el plató): durante REVEAL_DELAY_MS desde que la
   * pantalla recibe la fase `answer` solo se ve la opción bloqueada. Si se agotó el
   * tiempo no hay opción elegida y se revela de inmediato.
   */
  function revealKey(dto) {
    return dto.gameId + '|' + (dto.ladder ? dto.ladder.level : '') + '|' + (dto.question ? dto.question.text : '');
  }

  function isRevealing(dto) {
    if (dto.phase !== 'answer' || !dto.answer || dto.answer.chosen === null || dto.answer.chosen === undefined) return false;
    var key = revealKey(dto);
    if (ui.reveal.key !== key) {
      ui.reveal.key = key;
      ui.reveal.until = Date.now() + Sounds.REVEAL_DELAY_MS;
      clearTimeout(ui.reveal.timer);
      ui.reveal.timer = setTimeout(function () {
        var current = shell.state.lastDto;
        if (!current) return;
        render(current);
        if (current.phase === 'answer' && current.answer && revealKey(current) === key) shell.announce(resultMessage(current));
      }, Sounds.REVEAL_DELAY_MS + 20);
    }
    return Date.now() < ui.reveal.until;
  }

  function renderAnswer(dto) {
    var box = $('mill-answer');
    var show = dto.phase === 'answer' && Boolean(dto.answer) && Boolean(dto.question);
    box.hidden = !show;
    if (!show) return;
    var a = dto.answer;
    var c = dto.contestant;
    var name = c ? (c.isMe ? 'Tú' : c.name) : '';
    $('mill-ans-question').textContent = dto.question.text;
    if (isRevealing(dto)) {
      // Pausa de suspenso: la opción elegida queda «bloqueada» antes de revelar.
      $('mill-ans-banner').setAttribute('data-result', 'pending');
      $('mill-ans-title').textContent = 'Respuesta final…';
      $('mill-ans-detail').textContent = name + (c && c.isMe ? ' elegiste la ' : ' eligió la ') + LETTERS[a.chosen] + '. ¿Será la correcta?';
      renderOptions({ gameId: dto.gameId, question: dto.question, answer: null }, 'answer', 'mill-ans-options');
      var locked = $('mill-ans-options').querySelector('[data-index="' + a.chosen + '"]');
      if (locked) {
        locked.classList.add('is-selected', 'is-locked');
        var mark = locked.querySelector('.answer-mark');
        if (!mark) { mark = el('span', 'answer-mark'); locked.appendChild(mark); }
        mark.textContent = 'Bloqueada';
        mark.hidden = false;
      }
      $('mill-ans-expl').hidden = true;
      return;
    }
    var lockedNow = $('mill-ans-options').querySelector('.is-locked');
    if (lockedNow) lockedNow.classList.remove('is-locked');
    var good = a.result === 'correct';
    $('mill-ans-banner').setAttribute('data-result', good ? 'correct' : 'wrong');
    $('mill-ans-title').textContent = good ? '¡Respuesta correcta!' : a.result === 'timeout' ? '¡Se acabó el tiempo!' : 'Respuesta incorrecta';
    var detail;
    if (good && !a.turnEnded) detail = '+' + points(a.pointsWon) + '. ' + name + ' sigue en la silla caliente.';
    else if (good) detail = '+' + points(a.pointsWon) + '. ¡' + name + ' completó la escalera!';
    else detail = name + ' queda fuera con ' + points(c ? c.points : 0) + '. La respuesta correcta era la ' + LETTERS[a.correct] + '.';
    $('mill-ans-detail').textContent = detail;
    renderOptions(dto, 'answer', 'mill-ans-options');
    $('mill-ans-expl').textContent = a.explanation || '';
    $('mill-ans-expl').hidden = !a.explanation;
  }

  /* ---------- Final ---------- */

  function renderFinal(dto) {
    var box = $('mill-final');
    var show = dto.phase === 'finished';
    box.hidden = !show;
    if (!show) return;
    $('mill-play-again').hidden = !dto.me.isHost;
    var key = JSON.stringify(dto.ranking.slice(0, 3));
    if (ui.podiumKey === key) return;
    ui.podiumKey = key;
    var podium = $('mill-podium');
    podium.textContent = '';
    var places = { 1: 'Primer lugar', 2: 'Segundo lugar', 3: 'Tercer lugar' };
    [1, 2, 3].forEach(function (rank) {
      var group = dto.ranking.filter(function (s) { return s.rank === rank; });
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
      li.appendChild(el('span', 'podium-points', points(group[0].points) + ' · ' + hits(group[0].correct)));
      var block = el('span', 'podium-block', String(rank));
      block.setAttribute('aria-hidden', 'true');
      li.appendChild(block);
      podium.appendChild(li);
    });
  }

  /* ---------- Confeti ---------- */

  function confetti() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var canvas = $('confetti');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.classList.add('is-active');
    var colors = ['#ffd166', '#4cc9ff', '#5eead4', '#b9a3ff', '#f6f0e1', '#ff8fab'];
    var pieces = [];
    for (var i = 0; i < 160; i += 1) {
      pieces.push({ x: Math.random() * canvas.width, y: -20 - Math.random() * canvas.height * 0.5, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, vy: 2 + Math.random() * 3, vx: -1.5 + Math.random() * 3, r: Math.random() * Math.PI, vr: -0.1 + Math.random() * 0.2, c: colors[i % colors.length] });
    }
    var start = window.performance.now();
    function frame(t) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (t - start < 5000) window.requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, canvas.width, canvas.height); canvas.classList.remove('is-active'); }
    }
    window.requestAnimationFrame(frame);
  }

  /* ---------- Reloj de la pregunta y avisos sonoros ---------- */

  function tick() {
    var dto = shell.state.lastDto;
    if (!dto || dto.gameType !== 'millonario') return;
    var ring = $('mill-ring');
    if (dto.phase !== 'question' || !dto.question) return;
    var total = dto.question.seconds * 1000;
    var remaining = dto.paused ? dto.paused.remainingMs : Math.max(0, (dto.deadline || 0) - serverNow());
    var secs = Math.ceil(remaining / 1000);
    $('mill-ring-num').textContent = String(secs);
    ring.style.setProperty('--p', String(Math.max(0, Math.min(1, remaining / total))));
    ring.classList.toggle('is-warn', secs <= 10 && secs > 5);
    ring.classList.toggle('is-urgent', secs <= 5);
    if (dto.paused) return;
    var key = ui.last.questionKey;
    if (secs <= 10 && secs > 5 && ui.warned10 !== key) { ui.warned10 = key; Sounds.play('warn'); }
    if (secs <= 5 && secs > 0 && ui.lastUrgent !== secs) { ui.lastUrgent = secs; Sounds.play('urgent'); }
  }

  /* ---------- Sonidos por evento ---------- */

  function soundEvents(dto) {
    var last = ui.last;
    var phaseChanged = dto.phase !== last.phase || dto.gameId !== last.gameId;
    var questionKey = dto.question ? dto.gameId + '|' + dto.question.level + '|' + dto.question.text : '';
    if (dto.paused && !last.paused) Sounds.stopTension();
    if (phaseChanged) {
      if (dto.phase === 'selecting') { Sounds.stopTension(); Sounds.play('suspense'); }
      if (dto.phase === 'intro') Sounds.play('jingle');
      if (dto.phase === 'lifeline') { Sounds.stopTension(); Sounds.play('lifeline'); }
    }
    var removedKey = dto.question ? questionKey + '|' + dto.question.removed.join(',') : '';
    if (dto.question && dto.question.removed.length && removedKey !== last.removedKey && questionKey === last.questionKey) Sounds.play('lifeline');
    last.removedKey = removedKey;
    if (dto.phase === 'question' && !dto.paused && (questionKey !== last.questionKey || last.paused || last.phase === 'lifeline')) {
      if (questionKey !== last.questionKey) { Sounds.play('question'); ui.lastUrgent = -1; }
      Sounds.startTension(dto.ladder && dto.ladder.size > 1 ? (dto.ladder.level - 1) / (dto.ladder.size - 1) : 0);
    }
    if (dto.phase === 'answer' && dto.answer) {
      var answerKey = questionKey + '|' + dto.answer.result;
      if (answerKey !== last.answerKey) {
        last.answerKey = answerKey;
        Sounds.stopTension();
        var result = dto.answer.result === 'correct' ? 'correct' : 'wrong';
        if (ui.reveal.key === revealKey(dto) && Date.now() < ui.reveal.until) {
          Sounds.play('lock');
          setTimeout(function () { Sounds.play(result); }, Math.max(0, ui.reveal.until - Date.now()));
        } else {
          Sounds.play(result);
        }
      }
    }
    if (dto.phase === 'finished' && last.finished !== dto.gameId) {
      last.finished = dto.gameId;
      Sounds.stopTension();
      if (last.phase && last.phase !== 'finished') { Sounds.play('finale'); confetti(); }
    }
    last.phase = dto.phase;
    last.gameId = dto.gameId;
    last.questionKey = questionKey || last.questionKey;
    last.paused = Boolean(dto.paused);
  }

  /* ---------- Botón de sonido ---------- */

  function renderSoundToggle(dto) {
    var button = $('sound-toggle');
    var inMill = Boolean(dto) && dto.gameType === 'millonario';
    button.hidden = !inMill;
    if (!inMill) { Sounds.setEnabled(false); return; }
    if (ui.soundRoom !== dto.code) {
      ui.soundRoom = dto.code;
      var pref = Sounds.preference();
      // Por defecto suena la pantalla principal (anfitrión); los móviles lo activan si quieren.
      Sounds.setEnabled(pref === null ? dto.me.isHost : pref);
    }
    var on = Sounds.isEnabled();
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    $('sound-label').textContent = on ? 'Sonido activado' : 'Sonido desactivado';
    $('sound-icon').setAttribute('href', on ? '#i-sound' : '#i-sound-off');
  }

  /* ---------- Render principal ---------- */

  var TITLES = { selecting: 'Sorteo del concursante', intro: 'Concursante', question: 'Pregunta', lifeline: 'Comodín', answer: 'Respuesta', finished: 'Fin del juego' };

  function render(dto) {
    if (!dto || dto.gameType !== 'millonario') return;
    document.body.setAttribute('data-theme', 'millonario');
    document.body.classList.toggle('stage-mode', dto.me.isHost && dto.phase !== 'lobby');
    renderSoundToggle(dto);
    renderLobby(dto);
    renderSide(dto);
    if (dto.phase === 'lobby') { stopTicker(); stopRoller(); Sounds.stopTension(); ui.last.phase = 'lobby'; return; }
    $('mill-title').textContent = TITLES[dto.phase] || 'Millonario Ágil';
    $('mill-paused').hidden = !dto.paused;
    renderConsole(dto);
    renderMe(dto);
    renderSelecting(dto);
    renderIntro(dto);
    renderQuestion(dto);
    renderAnswer(dto);
    renderFinal(dto);
    soundEvents(dto);
    startTicker();
    tick();
  }

  function startTicker() {
    if (!ui.ticker) ui.ticker = setInterval(tick, 250);
  }

  function stopTicker() {
    if (ui.ticker) { clearInterval(ui.ticker); ui.ticker = null; }
  }

  function resultMessage(dto) {
    return dto.answer.result === 'correct' ? 'Respuesta correcta.' : 'Respuesta incorrecta. La correcta era la ' + LETTERS[dto.answer.correct] + '.';
  }

  function phaseMessage(dto) {
    switch (dto.phase) {
      case 'selecting': return 'Sorteando al próximo concursante.';
      case 'intro': return dto.contestant ? (dto.contestant.isMe ? '¡Te toca! Pasas a la silla caliente.' : dto.contestant.name + ' pasa a la silla caliente.') : '';
      case 'question': return dto.ladder ? 'Pregunta ' + dto.ladder.level + ' de ' + dto.ladder.size + '.' : '';
      case 'lifeline': return 'Comodín en curso.';
      case 'answer': return dto.answer ? (isRevealing(dto) ? 'Respuesta final: ' + LETTERS[dto.answer.chosen] + '.' : resultMessage(dto)) : '';
      case 'finished': return 'Fin del juego. Mira el podio.';
      case 'lobby': return 'Todos están en la sala de espera.';
      default: return '';
    }
  }

  /** Al salir de una sala de Millonario se restablece el tema y el sonido. */
  function leave() {
    document.body.removeAttribute('data-theme');
    document.body.classList.remove('stage-mode');
    stopTicker();
    stopRoller();
    Sounds.stopTension();
    $('sound-toggle').hidden = true;
    ui.soundRoom = null;
    ui.last = { phase: null, gameId: null, questionKey: '', answerKey: '', players: 0, paused: false, finished: '' };
  }

  /* ---------- Eventos ---------- */

  function act(type, button, payload) {
    shell.sendAction(type, payload || null, { button: button });
  }

  function init(api) {
    shell = api;
    fillSettingsForm('mcreate', OPTIONS.defaults);
    // El primer gesto del usuario habilita el audio del navegador.
    document.addEventListener('pointerdown', function () { Sounds.unlock(); }, { passive: true });
    document.addEventListener('keydown', function () { Sounds.unlock(); });
    $('sound-toggle').addEventListener('click', function () {
      Sounds.setEnabled(!Sounds.isEnabled(), true);
      if (Sounds.isEnabled()) Sounds.play('welcome');
      if (shell.state.lastDto) renderSoundToggle(shell.state.lastDto);
    });
    $('mset-form').addEventListener('change', function () { ui.settingsDirty = true; $('mset-draft').hidden = false; });
    $('mset-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var settings = readSettingsForm('mset');
      var error = $('mset-error');
      if (settings.categories.length === 0) { error.textContent = 'Elige al menos una categoría.'; error.hidden = false; return; }
      error.hidden = true;
      shell.sendAction('settings', settings, {
        button: $('mset-form').querySelector('button[type="submit"]'),
        onSuccess: function (dto) {
          ui.settingsDirty = false;
          $('mset-draft').hidden = true;
          ui.settingsSaved = null;
          renderLobby(dto);
          shell.announce('Configuración guardada: ' + settingsSummary(dto.settings));
        },
      });
    });
    // Consola del anfitrión.
    $('mc-pause').addEventListener('click', function () {
      var dto = shell.state.lastDto;
      act(dto && dto.paused ? 'resume' : 'pause', $('mc-pause'));
    });
    $('mc-next').addEventListener('click', function () { act('next', $('mc-next')); });
    $('mc-skip').addEventListener('click', function () { act('skip', $('mc-skip')); });
    $('mc-change').addEventListener('click', function () { askConsole('¿Cambiar de concursante? Conserva sus puntos y se sortea otro.', 'forceChange'); });
    $('mc-finish').addEventListener('click', function () { askConsole('¿Finalizar la partida ahora y mostrar el podio?', 'finish'); });
    $('mc-reset').addEventListener('click', function () { askConsole('¿Reiniciar el juego? Todos vuelven a la sala de espera y se borran los puntos.', 'reset'); });
    $('mc-confirm-no').addEventListener('click', function () { $('mc-confirm').hidden = true; ui.pendingConfirm = null; });
    $('mc-confirm-yes').addEventListener('click', function () {
      var action = ui.pendingConfirm;
      $('mc-confirm').hidden = true;
      ui.pendingConfirm = null;
      if (action) act(action, $('mc-confirm-yes'));
    });
    // Concursante.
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
    $('ll-fifty').addEventListener('click', function () {
      shell.sendAction('fiftyFifty', null, { button: $('ll-fifty'), onSuccess: function () { shell.announce('50:50: se eliminaron dos opciones incorrectas.'); } });
    });
    $('ll-audience').addEventListener('click', function () { act('askAudience', $('ll-audience')); });
    $('ll-friend').addEventListener('click', function () { $('ll-friend-pick').hidden = false; $('ll-friend-target').focus(); });
    $('ll-friend-cancel').addEventListener('click', function () { $('ll-friend-pick').hidden = true; $('ll-friend').focus(); });
    $('ll-friend-go').addEventListener('click', function () {
      $('ll-friend-pick').hidden = true;
      shell.sendAction('callFriend', { playerId: $('ll-friend-target').value }, { button: $('ll-friend-go') });
    });
    $('mill-friend-send').addEventListener('click', function () {
      if (ui.friendChoice === undefined) return;
      shell.sendAction('friendSuggest', { option: ui.friendChoice, comment: $('mill-friend-comment').value }, {
        button: $('mill-friend-send'),
        onSuccess: function () { $('mill-friend-comment').value = ''; ui.friendChoice = undefined; shell.announce('Sugerencia enviada.'); },
      });
    });
    $('mill-play-again').addEventListener('click', function () { act('playAgain', $('mill-play-again')); });
    $('mill-leave').addEventListener('click', function () { act('leave', $('mill-leave')); });
  }

  window.MillonarioUI = {
    OPTIONS: OPTIONS,
    PHASE_LABELS: PHASE_LABELS,
    PHASE_ICONS: PHASE_ICONS,
    init: init,
    render: render,
    leave: leave,
    phaseMessage: phaseMessage,
    readCreateSettings: function () { return readSettingsForm('mcreate'); },
  };
})();
