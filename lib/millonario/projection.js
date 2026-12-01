'use strict';

/**
 * Proyección de una sala de Millonario Ágil para un integrante (SPEC-FEAT-012).
 * Invariantes: nadie (tampoco el anfitrión, cuya pantalla se proyecta) recibe la
 * respuesta correcta antes de `answer`; durante el sorteo no se revela el elegido;
 * los votos del público solo se publican agregados; la sugerencia de la llamada
 * solo la recibe el concursante.
 */

const config = require('../config');
const { isConnected } = require('../game');
const mconfig = require('./config');
const bank = require('./bank');
const { settingsOf, startConditions, ranking } = require('./game');

function publicScore(s, meId) {
  return {
    name: s.name,
    points: s.points,
    correct: s.correct,
    timeMs: s.timeMs,
    status: s.status,
    level: s.level,
    category: s.category,
    rank: s.rank,
    isMe: s.playerId === meId,
  };
}

function projectMillonario({ doc, version, presence, meId, now, syncMode }) {
  const g = doc.game;
  const match = doc.match;
  const isHost = meId === doc.hostId;
  const ranked = match ? ranking(doc) : [];
  const statusOf = new Map((match ? match.scores : []).map((s) => [s.playerId, s.status]));
  const revealContestant = g && g.contestantId && doc.phase !== 'selecting' && doc.phase !== 'finished';
  const contestantId = revealContestant ? g.contestantId : null;
  const friendId = g && g.friend && doc.phase === 'lifeline' ? g.friend.playerId : null;

  const players = doc.players.map((p) => ({
    id: p.id,
    name: p.name,
    isHost: p.id === doc.hostId,
    isMe: p.id === meId,
    connected: isConnected(presence, p.id, now),
    points: null,
    status: p.id === doc.hostId ? 'host' : statusOf.get(p.id) ?? 'waiting',
    turnState: p.id === contestantId ? 'hotseat' : p.id === friendId ? 'friend' : null,
  }));
  const me = players.find((p) => p.isMe);
  const myScore = ranked.find((s) => s.playerId === meId);
  const role = isHost ? 'host' : meId === contestantId ? 'contestant' : 'player';

  const dto = {
    gameType: 'millonario',
    code: doc.code,
    version,
    phase: doc.phase,
    gameId: g ? g.gameId : null,
    round: null,
    serverNow: now,
    deadline: g && g.phaseEndsAt ? g.phaseEndsAt : null,
    paused: g && g.paused ? { remainingMs: g.paused.remainingMs } : null,
    me: { id: me.id, name: me.name, isHost: me.isHost, role, word: null },
    players,
    capacity: { min: mconfig.MIN_PLAYERS, max: mconfig.MAX_PLAYERS, count: players.filter((p) => !p.isHost).length },
    canStart: startConditions(doc, presence, now),
    settings: settingsOf(doc),
    options: { categories: bank.categoryOptions(), ...mconfig.SETTINGS_OPTIONS },
    // Ranking: top 10 para todos; completo para el anfitrión (consola) y al final.
    ranking: ranked
      .slice(0, isHost || doc.phase === 'finished' ? ranked.length : mconfig.RANKING_TOP)
      .map((s) => publicScore(s, meId)),
    myScore: myScore ? publicScore(myScore, meId) : null,
    history: match ? match.history.map((h) => ({ ...h, playerId: undefined, isMe: h.playerId === meId })) : [],
    stats: match ? {
      total: match.scores.length,
      waiting: match.scores.filter((s) => s.status === 'waiting').length,
      done: match.scores.filter((s) => s.status === 'done').length,
      turn: match.turns,
    } : null,
    selection: null,
    contestant: null,
    ladder: null,
    question: null,
    answer: null,
    // Campos de Farsante que la interfaz compartida espera vacíos.
    series: null,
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

  if (!g || doc.phase === 'lobby') return dto;

  if (doc.phase === 'selecting') {
    dto.selection = { candidates: [...g.candidates] };
  }

  if (revealContestant) {
    const s = ranked.find((x) => x.playerId === g.contestantId);
    dto.contestant = { name: s.name, isMe: s.playerId === meId, points: s.points, correct: s.correct, rank: s.rank, timeMs: s.timeMs };
  }

  if (g.ladder && ['question', 'lifeline', 'answer'].includes(doc.phase)) {
    const l = g.ladder;
    dto.ladder = { level: l.level, size: l.size, values: [...l.values], lifelines: { ...l.lifelines } };
    const cur = l.current;
    const isContestant = g.contestantId === meId;
    const friend = g.friend;
    dto.question = {
      level: l.level,
      category: bank.categoryLabel(cur.category),
      difficulty: cur.difficulty,
      text: bank.questionById(cur.questionId).text,
      options: [...cur.options],
      removed: [...cur.removed],
      seconds: g.questionSeconds,
      lifeline: doc.phase === 'lifeline' ? g.lifeline : null,
      myVote: Object.hasOwn(g.votes, meId) ? g.votes[meId] : null,
      votes: Object.keys(g.votes).length,
      voters: Math.max(0, players.filter((p) => !p.isHost).length - 1),
      audience: g.audience ? { counts: [...g.audience.counts], total: g.audience.total } : null,
      friend: friend
        ? {
          name: friend.name,
          isMe: friend.playerId === meId,
          answered: friend.answered,
          option: isContestant ? friend.option : null,
          comment: isContestant ? friend.comment : null,
        }
        : null,
    };
  }

  if (doc.phase === 'answer' && g.answer) {
    const q = bank.questionById(g.ladder.current.questionId);
    dto.answer = {
      result: g.answer.result,
      chosen: g.answer.chosen,
      correct: g.answer.correct,
      pointsWon: g.answer.pointsWon,
      turnEnded: g.answer.turnEnded,
      explanation: q.explanation,
      source: q.source,
    };
  }

  return dto;
}

module.exports = { projectMillonario };
