'use strict';

/**
 * Proyección pública de una sala de Millonario Ágil para un integrante.
 * Invariantes (prompt maestro §08): ninguna proyección incluye la respuesta
 * correcta, la explicación ni la fuente antes de `reveal` (tampoco la del
 * anfitrión); los votos del público nunca van por persona; la sugerencia de la
 * llamada solo la ve el concursante; el orden del dedo más rápido solo es
 * visible para quien lo envió hasta el resultado.
 */

const config = require('../config');
const { isConnected, startConditions } = require('../game');
const mconfig = require('./config');
const bank = require('./bank');
const { settingsOf } = require('./game');

function rankScores(scores, meId) {
  return [...scores]
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'es'))
    .map((s) => ({
      name: s.name,
      points: s.points,
      ladderPoints: s.ladderPoints,
      audiencePoints: s.audiencePoints,
      rank: 1 + scores.filter((other) => other.points > s.points).length,
      isMe: s.playerId === meId,
    }));
}

function projectMillonario({ doc, version, presence, meId, now, syncMode }) {
  const g = doc.game;
  const ladder = g ? g.ladder : null;
  const inLadder = Boolean(ladder) && ['question', 'lifeline', 'reveal', 'roundEnd'].includes(doc.phase);
  const contestantId = inLadder ? ladder.contestantId : null;
  const friendId = g && g.friend && doc.phase === 'lifeline' ? g.friend.playerId : null;
  const scores = new Map((doc.series ? doc.series.scores : []).map((s) => [s.playerId, s.points]));

  const players = doc.players.map((p) => ({
    id: p.id,
    name: p.name,
    isHost: p.id === doc.hostId,
    isMe: p.id === meId,
    connected: isConnected(presence, p.id, now),
    points: doc.series ? scores.get(p.id) ?? 0 : null,
    turnState: p.id === contestantId ? 'hotseat' : p.id === friendId ? 'friend' : null,
  }));
  const me = players.find((p) => p.isMe);
  const settings = settingsOf(doc);

  const dto = {
    gameType: 'millonario',
    code: doc.code,
    version,
    phase: doc.phase,
    gameId: g ? g.gameId : null,
    round: null,
    serverNow: now,
    deadline: g && g.phaseEndsAt ? g.phaseEndsAt : null,
    me: {
      id: me.id,
      name: me.name,
      isHost: me.isHost,
      role: contestantId ? (contestantId === meId ? 'contestant' : 'audience') : null,
      word: null,
    },
    players,
    capacity: { min: config.MIN_PLAYERS, max: config.MAX_PLAYERS, count: players.length },
    canStart: startConditions(doc, presence, now),
    settings,
    options: {
      banks: bank.bankOptions(),
      ...mconfig.SETTINGS_OPTIONS,
      maxRounds: Object.fromEntries(mconfig.SETTINGS_OPTIONS.ladder.map((n) => [n, bank.maxRounds(settings.bank, n)])),
    },
    series: doc.series
      ? { current: doc.series.current, total: doc.series.total, complete: doc.series.complete, scores: rankScores(doc.series.scores, meId) }
      : null,
    fastest: null,
    ladder: null,
    question: null,
    reveal: null,
    roundEnd: null,
    // Campos de Farsante que la interfaz compartida espera vacíos.
    words: null,
    turn: null,
    clues: [],
    vote: null,
    outcome: null,
    result: null,
    ready: null,
    invite: { path: `/?sala=${doc.code}` },
    sync: { mode: syncMode, intervalMs: config.POLL_INTERVAL_MS },
  };

  if (!g) return dto;

  if (doc.phase === 'fastest' || doc.phase === 'fastestResult') {
    const f = g.fastest;
    const started = now >= f.startsAt;
    const mine = f.answers[meId] || null;
    dto.fastest = {
      attempt: f.attempt,
      startsAt: f.startsAt,
      started,
      // Se envían al empezar la cuenta atrás para que todos los vean a la vez al
      // llegar `startsAt` (con consultas cada 1,5 s, enviarlos después sería injusto).
      // Riesgo residual documentado: con herramientas de desarrollo se ven 3 s antes.
      prompt: bank.orderingById(f.orderingId).prompt,
      items: [...f.items],
      submitted: Boolean(mine),
      myOrder: mine ? [...mine.order] : null,
      answered: Object.keys(f.answers).length,
      total: doc.players.length,
      result: null,
    };
    if (doc.phase === 'fastestResult') {
      const r = f.result;
      const ordering = bank.orderingById(f.orderingId);
      dto.fastest.result = {
        repeat: r.repeat,
        winnerName: r.winnerId ? doc.players.find((p) => p.id === r.winnerId)?.name ?? '' : null,
        winnerIsMe: r.winnerId === meId,
        seatedOnlyCorrect: r.seatedOnlyCorrect,
        rotationApplied: r.rotationApplied,
        correctOrder: [...ordering.items],
        explanation: ordering.explanation,
        rows: r.rows.map((row) => ({ name: row.name, isMe: row.playerId === meId, answered: row.answered, positions: row.positions, correct: row.correct, ms: row.ms })),
      };
    }
  }

  if (inLadder) {
    dto.ladder = {
      contestantName: doc.players.find((p) => p.id === ladder.contestantId)?.name ?? '',
      isMine: ladder.contestantId === meId,
      level: ladder.level,
      size: ladder.size,
      values: [...ladder.values],
      safe: [...ladder.safe],
      banked: ladder.banked,
      secured: ladder.secured,
      lifelines: { ...ladder.lifelines },
    };
  }

  if (['question', 'lifeline', 'reveal'].includes(doc.phase)) {
    const cur = ladder.current;
    const isContestant = ladder.contestantId === meId;
    const friend = g.friend;
    dto.question = {
      level: ladder.level,
      difficulty: cur.difficulty,
      text: bank.questionById(cur.questionId).text,
      options: [...cur.options],
      removed: [...cur.removed],
      lifeline: doc.phase === 'lifeline' ? g.lifeline : null,
      myPrediction: Object.hasOwn(g.predictions, meId) ? g.predictions[meId] : null,
      predictions: Object.keys(g.predictions).filter((id) => id !== ladder.contestantId).length,
      audienceSize: doc.players.length - 1,
      // Agregado del público: solo tras el comodín (o en la revelación).
      audience: g.audience ? { counts: [...g.audience.counts], total: g.audience.total } : null,
      friend: friend
        ? {
          name: friend.name,
          isMe: friend.playerId === meId,
          answered: friend.answered,
          // La sugerencia solo para el concursante.
          option: isContestant ? friend.option : null,
          comment: isContestant ? friend.comment : null,
        }
        : null,
    };
  }

  if (doc.phase === 'reveal') {
    const q = bank.questionById(ladder.current.questionId);
    const r = g.reveal;
    const counted = Object.keys(g.predictions).filter((id) => id !== ladder.contestantId);
    dto.reveal = {
      result: r.result,
      chosen: r.chosen,
      correct: r.correct,
      explanation: q.explanation,
      source: q.source,
      counts: [...r.counts],
      hits: r.hits.map((id) => doc.players.find((p) => p.id === id)?.name ?? '').filter(Boolean),
      myHit: counted.includes(meId) ? r.hits.includes(meId) : null,
      endsLadder: Boolean(ladder.outcome),
    };
  }

  if (doc.phase === 'roundEnd') {
    const o = ladder.outcome;
    const q = bank.questionById(ladder.current.questionId);
    dto.roundEnd = {
      contestantName: dto.ladder.contestantName,
      isMine: ladder.contestantId === meId,
      kind: o.kind,
      level: o.level,
      points: o.points,
      isLast: g.roundEnd.isLast,
      topic: { text: q.text, explanation: q.explanation },
    };
  }

  return dto;
}

module.exports = { projectMillonario };
