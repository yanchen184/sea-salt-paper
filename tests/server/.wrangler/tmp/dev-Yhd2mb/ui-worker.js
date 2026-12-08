var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../../src/lib/roomCode.ts
var ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var ROOM_CODE_LENGTH = 4;
function generateRoomCode(randomValues = crypto.getRandomValues(new Uint32Array(ROOM_CODE_LENGTH))) {
  return Array.from(randomValues.slice(0, ROOM_CODE_LENGTH), (v) => ROOM_CODE_ALPHABET[v % ROOM_CODE_ALPHABET.length]).join("");
}
__name(generateRoomCode, "generateRoomCode");
function isRoomCode(code) {
  return code.length === ROOM_CODE_LENGTH && [...code].every((ch) => ROOM_CODE_ALPHABET.includes(ch));
}
__name(isRoomCode, "isRoomCode");
function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
__name(randomSeed, "randomSeed");

// ../../worker/game-room.ts
import { DurableObject } from "cloudflare:workers";

// ../../src/rooms/types.ts
var MAX_PLAYERS = 4;
var MIN_PLAYERS = 2;
var ROOM_ERROR_MESSAGES = {
  ROOM_NOT_FOUND: "\u627E\u4E0D\u5230\u9019\u500B\u623F\u9593",
  ROOM_FULL: "\u623F\u9593\u5DF2\u6EFF 4 \u4EBA",
  ROOM_STARTED: "\u9019\u500B\u623F\u9593\u7684\u904A\u6232\u5DF2\u7D93\u958B\u59CB",
  KICKED: "\u4F60\u5DF2\u88AB\u623F\u4E3B\u79FB\u51FA\u9019\u500B\u623F\u9593",
  NOT_MEMBER: "\u4F60\u4E0D\u5728\u9019\u500B\u623F\u9593\u88E1",
  NOT_HOST: "\u53EA\u6709\u623F\u4E3B\u53EF\u4EE5\u9019\u6A23\u505A",
  BAD_PLAYER_COUNT: "\u9700\u8981 2\u20134 \u4F4D\u73A9\u5BB6\u624D\u80FD\u958B\u59CB",
  NOT_LOBBY: "\u904A\u6232\u5DF2\u7D93\u958B\u59CB",
  NOT_PLAYING: "\u904A\u6232\u4E0D\u5728\u9032\u884C\u4E2D",
  NOT_FINISHED: "\u904A\u6232\u9084\u6C92\u7D50\u675F",
  GAME_IN_PROGRESS: "\u904A\u6232\u9032\u884C\u4E2D\u4E0D\u80FD\u96E2\u958B\u623F\u9593",
  KICK_SELF: "\u4E0D\u80FD\u628A\u81EA\u5DF1\u79FB\u51FA\u623F\u9593",
  KICK_AI: "AI \u5EA7\u4F4D\u4E0D\u80FD\u88AB\u79FB\u51FA",
  TARGET_ONLINE: "\u5C0D\u65B9\u9084\u5728\u7DDA\u4E0A\uFF0C\u4E0D\u80FD\u79FB\u51FA",
  STALE_VERSION: "\u756B\u9762\u4E0D\u662F\u6700\u65B0\u72C0\u614B\uFF0C\u5DF2\u91CD\u65B0\u6574\u7406\uFF0C\u8ACB\u518D\u64CD\u4F5C\u4E00\u6B21",
  NO_FREE_CODE: "\u66AB\u6642\u7121\u6CD5\u7522\u751F\u623F\u865F\uFF0C\u8ACB\u518D\u8A66\u4E00\u6B21",
  BAD_REQUEST: "\u8ACB\u6C42\u683C\u5F0F\u4E0D\u6B63\u78BA",
  CONNECTION: "\u8207\u4F3A\u670D\u5668\u7684\u9023\u7DDA\u4E2D\u65B7\uFF0C\u6B63\u5728\u91CD\u65B0\u9023\u7DDA"
};
var RoomError = class _RoomError extends Error {
  static {
    __name(this, "RoomError");
  }
  code;
  constructor(code, message) {
    super(message);
    this.name = "RoomError";
    this.code = code;
  }
  static of(code) {
    return new _RoomError(code, ROOM_ERROR_MESSAGES[code]);
  }
  static fromEngine(error) {
    return new _RoomError(error.code, error.message);
  }
};

// ../../worker/protocol.ts
var METHODS = [
  "createRoom",
  "createSoloGame",
  "joinRoom",
  "leaveRoom",
  "addAi",
  "removeAi",
  "startGame",
  "sendAction",
  "kickPlayer",
  "restartGame"
];
var NICKNAME_MAX = 12;
function bad() {
  return RoomError.of("BAD_REQUEST");
}
__name(bad, "bad");
function record(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw bad();
  return value;
}
__name(record, "record");
function str(value, max = 64) {
  if (typeof value !== "string" || value.length === 0 || value.length > max) throw bad();
  return value;
}
__name(str, "str");
function pile(value) {
  if (value !== 0 && value !== 1) throw bad();
  return value;
}
__name(pile, "pile");
function parseMethod(value) {
  if (typeof value !== "string" || !METHODS.includes(value)) throw bad();
  return value;
}
__name(parseMethod, "parseMethod");
function parseArgs(value) {
  return value === void 0 ? {} : record(value);
}
__name(parseArgs, "parseArgs");
function parseCode(value) {
  const code = str(value, 8);
  if (!isRoomCode(code)) throw RoomError.of("ROOM_NOT_FOUND");
  return code;
}
__name(parseCode, "parseCode");
function parseNickname(value) {
  if (typeof value !== "string") throw bad();
  const name = value.trim();
  const length = [...name].length;
  if (length < 1 || length > NICKNAME_MAX) throw bad();
  return name;
}
__name(parseNickname, "parseNickname");
function parseInteger(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw bad();
  return value;
}
__name(parseInteger, "parseInteger");
function parseAction(value) {
  const a = record(value);
  switch (a.type) {
    case "DRAW_DECK":
    case "END_TURN":
    case "NEXT_ROUND":
      return { type: a.type };
    case "KEEP_DRAWN":
      return { type: "KEEP_DRAWN", keepCardId: str(a.keepCardId), discardPile: pile(a.discardPile) };
    case "TAKE_DISCARD":
      return { type: "TAKE_DISCARD", pile: pile(a.pile) };
    case "PICK_CRAB":
      return { type: "PICK_CRAB", cardId: str(a.cardId) };
    case "DECLARE":
      if (a.kind !== "stop" && a.kind !== "lastChance") throw bad();
      return { type: "DECLARE", kind: a.kind };
    case "PLAY_DUO": {
      if (!Array.isArray(a.cardIds) || a.cardIds.length !== 2) throw bad();
      const action = { type: "PLAY_DUO", cardIds: [str(a.cardIds[0]), str(a.cardIds[1])] };
      if (a.crab !== void 0) action.crab = { pile: pile(record(a.crab).pile) };
      if (a.steal !== void 0) action.steal = { targetId: str(record(a.steal).targetId, 128) };
      return action;
    }
    default:
      throw bad();
  }
}
__name(parseAction, "parseAction");

// ../../src/engine/cards.ts
var DECK_SPEC = [
  ["crab", ["darkBlue", "darkBlue", "lightBlue", "lightBlue", "yellow", "yellow", "black", "lightGreen", "lightGray"]],
  ["boat", ["darkBlue", "darkBlue", "lightBlue", "lightBlue", "black", "black", "yellow", "yellow"]],
  ["fish", ["darkBlue", "darkBlue", "black", "black", "lightBlue", "yellow", "lightGreen"]],
  ["swimmer", ["darkBlue", "lightBlue", "black", "yellow", "lightOrange"]],
  ["shark", ["darkBlue", "lightBlue", "black", "lightGreen", "purple"]],
  ["shell", ["darkBlue", "lightBlue", "black", "yellow", "lightGreen", "lightGray"]],
  ["octopus", ["lightBlue", "yellow", "lightGreen", "lightGray", "purple"]],
  ["penguin", ["purple", "lightOrange", "pink"]],
  ["sailor", ["pink", "orange"]],
  ["lighthouse", ["purple"]],
  ["shoal", ["lightGray"]],
  ["penguinColony", ["lightGreen"]],
  ["captain", ["lightOrange"]],
  ["mermaid", ["white", "white", "white", "white"]]
];
var CARD_NAMES = {
  crab: "\u8783\u87F9",
  boat: "\u5E06\u8239",
  fish: "\u9B5A",
  swimmer: "\u6E38\u6CF3\u8005",
  shark: "\u9BCA\u9B5A",
  shell: "\u8C9D\u6BBC",
  octopus: "\u7AE0\u9B5A",
  penguin: "\u4F01\u9D5D",
  sailor: "\u6C34\u624B",
  lighthouse: "\u71C8\u5854",
  shoal: "\u9B5A\u7FA4",
  penguinColony: "\u4F01\u9D5D\u7FA4",
  captain: "\u8239\u9577",
  mermaid: "\u7F8E\u4EBA\u9B5A"
};
var COLOR_NAMES = {
  darkBlue: "\u6DF1\u85CD",
  lightBlue: "\u6DFA\u85CD",
  black: "\u9ED1",
  yellow: "\u9EC3",
  lightGreen: "\u6DFA\u7DA0",
  white: "\u767D",
  purple: "\u7D2B",
  lightGray: "\u6DFA\u7070",
  lightOrange: "\u6DFA\u6A58",
  pink: "\u7C89\u7D05",
  orange: "\u6A58"
};
function buildDeck() {
  return DECK_SPEC.flatMap(
    ([kind, colors]) => colors.map((color, i) => ({ id: `${kind}-${i + 1}`, kind, color }))
  );
}
__name(buildDeck, "buildDeck");
function describeCard(card) {
  return `${COLOR_NAMES[card.color]}${CARD_NAMES[card.kind]}`;
}
__name(describeCard, "describeCard");

// ../../src/engine/scoring.ts
var COLLECTOR_TABLE = {
  shell: [0, 0, 2, 4, 6, 8, 10],
  octopus: [0, 0, 3, 6, 9, 12],
  penguin: [0, 1, 3, 5],
  sailor: [0, 0, 5]
};
var MULTIPLIERS = [
  ["lighthouse", "boat", 1],
  ["shoal", "fish", 1],
  ["penguinColony", "penguin", 2],
  ["captain", "sailor", 3]
];
function countKinds(cards) {
  const counts = /* @__PURE__ */ new Map();
  for (const card of cards) counts.set(card.kind, (counts.get(card.kind) ?? 0) + 1);
  return counts;
}
__name(countKinds, "countKinds");
function countColors(cards) {
  const counts = /* @__PURE__ */ new Map();
  for (const card of cards) counts.set(card.color, (counts.get(card.color) ?? 0) + 1);
  return counts;
}
__name(countColors, "countColors");
function cardPoints(cards) {
  const kinds = countKinds(cards);
  const n = /* @__PURE__ */ __name((kind) => kinds.get(kind) ?? 0, "n");
  const duo = Math.floor(n("crab") / 2) + Math.floor(n("boat") / 2) + Math.floor(n("fish") / 2) + Math.min(n("shark"), n("swimmer"));
  let collector = 0;
  for (const [kind, table] of Object.entries(COLLECTOR_TABLE)) {
    collector += table[Math.min(n(kind), table.length - 1)] ?? 0;
  }
  let multiplier = 0;
  for (const [card, target, each] of MULTIPLIERS) {
    multiplier += n(card) * n(target) * each;
  }
  const colorCounts = countColors(cards.filter((c) => c.kind !== "mermaid"));
  const ranked = [...colorCounts.values()].sort((a, b) => b - a);
  const mermaid = ranked.slice(0, n("mermaid")).reduce((sum, v) => sum + v, 0);
  return { duo, collector, multiplier, mermaid, total: duo + collector + multiplier + mermaid };
}
__name(cardPoints, "cardPoints");
function colorBonus(cards) {
  return Math.max(0, ...countColors(cards).values());
}
__name(colorBonus, "colorBonus");
function scoreRound(players, declaration) {
  const base = players.map((p) => {
    const all = [...p.hand, ...p.field];
    return { playerId: p.id, cardPoints: cardPoints(all).total, colorBonus: colorBonus(all) };
  });
  if (declaration.kind === "stop") {
    return { declarerWon: null, scores: base.map((s) => ({ ...s, gained: s.cardPoints })) };
  }
  const declarer = base.find((s) => s.playerId === declaration.playerId);
  if (!declarer) throw new Error(`\u5BA3\u544A\u8005 ${declaration.playerId} \u4E0D\u5728\u73A9\u5BB6\u4E2D`);
  const declarerWon = base.every((s) => s === declarer || declarer.cardPoints >= s.cardPoints);
  const scores = base.map((s) => {
    const isDeclarer = s === declarer;
    let gained;
    if (declarerWon) gained = isDeclarer ? s.cardPoints + s.colorBonus : s.colorBonus;
    else gained = isDeclarer ? s.colorBonus : s.cardPoints;
    return { ...s, gained };
  });
  return { declarerWon, scores };
}
__name(scoreRound, "scoreRound");

// ../../src/engine/rng.ts
function nextRandom(state) {
  const next = state + 1831565813 >>> 0;
  let t = next;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return [((t ^ t >>> 14) >>> 0) / 4294967296, next];
}
__name(nextRandom, "nextRandom");
function randomInt(state, n) {
  const [r, next] = nextRandom(state);
  return [Math.floor(r * n), next];
}
__name(randomInt, "randomInt");
function shuffle(items, state) {
  const result = [...items];
  let s = state;
  for (let i = result.length - 1; i > 0; i--) {
    const [j, next] = randomInt(s, i + 1);
    s = next;
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return [result, s];
}
__name(shuffle, "shuffle");

// ../../src/engine/game.ts
var DECLARE_MIN_POINTS = 7;
var TARGET_SCORES = { 2: 40, 3: 35, 4: 30 };
var MAX_EVENTS = 20;
var ERROR_MESSAGES = {
  UNKNOWN_PLAYER: "\u4F60\u4E0D\u5728\u9019\u5834\u904A\u6232\u4E2D",
  UNKNOWN_ACTION: "\u672A\u77E5\u7684\u52D5\u4F5C",
  GAME_NOT_PLAYING: "\u9019\u4E00\u5C40\u5DF2\u7D93\u7D50\u675F",
  NOT_YOUR_TURN: "\u9084\u6C92\u8F2A\u5230\u4F60",
  WRONG_PHASE: "\u73FE\u5728\u4E0D\u80FD\u505A\u9019\u500B\u52D5\u4F5C",
  DECK_EMPTY: "\u724C\u5EAB\u5DF2\u7D93\u6C92\u6709\u724C",
  INVALID_PILE: "\u68C4\u724C\u5806\u53EA\u80FD\u9078\u5DE6\u6216\u53F3",
  PILE_EMPTY: "\u9019\u500B\u68C4\u724C\u5806\u662F\u7A7A\u7684",
  MUST_USE_EMPTY_PILE: "\u6709\u7A7A\u7684\u68C4\u724C\u5806\u6642\uFF0C\u5FC5\u9808\u653E\u5230\u7A7A\u7684\u90A3\u4E00\u5806",
  CARD_NOT_FOUND: "\u627E\u4E0D\u5230\u9019\u5F35\u724C",
  INVALID_DUO: "\u9019\u5169\u5F35\u724C\u4E0D\u80FD\u7D44\u6210 Duo",
  CRAB_TARGET_REQUIRED: "\u8ACB\u9078\u64C7\u8981\u5F9E\u54EA\u500B\u68C4\u724C\u5806\u6311\u724C",
  INVALID_CRAB_TARGET: "\u53EA\u80FD\u9078\u975E\u7A7A\u7684\u68C4\u724C\u5806",
  MUST_PICK_CRAB: "\u8ACB\u5148\u5F9E\u68C4\u724C\u5806\u6311 1 \u5F35\u724C",
  STEAL_TARGET_REQUIRED: "\u8ACB\u9078\u64C7\u8981\u5077\u724C\u7684\u5C0D\u624B",
  INVALID_STEAL_TARGET: "\u4E0D\u80FD\u5077\u9019\u4F4D\u73A9\u5BB6\u7684\u724C",
  ALREADY_DECLARED: "\u9019\u4E00\u5C40\u5DF2\u7D93\u6709\u4EBA\u5BA3\u544A",
  NOT_ENOUGH_POINTS: `\u5361\u724C\u5206\u81F3\u5C11 ${DECLARE_MIN_POINTS} \u5206\u624D\u80FD\u5BA3\u544A`,
  NOT_ROUND_END: "\u9019\u4E00\u5C40\u9084\u6C92\u7D50\u675F"
};
var PILE_NAMES = ["\u5DE6", "\u53F3"];
function fail(code) {
  return { code, message: ERROR_MESSAGES[code] };
}
__name(fail, "fail");
function isPile(value) {
  return value === 0 || value === 1;
}
__name(isPile, "isPile");
function duoEffect(a, b) {
  if (a === b && (a === "crab" || a === "boat" || a === "fish")) return a;
  if (a === "shark" && b === "swimmer" || a === "swimmer" && b === "shark") return "steal";
  return null;
}
__name(duoEffect, "duoEffect");
function allCards(player) {
  return [...player.hand, ...player.field];
}
__name(allCards, "allCards");
function currentPlayer(s) {
  const player = s.players[s.current];
  if (!player) throw new Error(`current ${s.current} \u8D85\u51FA\u73A9\u5BB6\u7BC4\u570D`);
  return player;
}
__name(currentPlayer, "currentPlayer");
function addLog(s, text) {
  s.log.push({ round: s.round, text });
}
__name(addLog, "addLog");
function addEvent(s, event) {
  const events = s.events ?? [];
  const seq = (events[events.length - 1]?.seq ?? 0) + 1;
  s.events = [...events, { ...event, seq }].slice(-MAX_EVENTS);
}
__name(addEvent, "addEvent");
function nonEmptyPiles(s) {
  return [0, 1].filter((i) => s.discards[i].cards.length > 0);
}
__name(nonEmptyPiles, "nonEmptyPiles");
function emptyPiles(s) {
  return [0, 1].filter((i) => s.discards[i].cards.length === 0);
}
__name(emptyPiles, "emptyPiles");
function stealTargets(s, thiefIndex) {
  const protectedId = s.declaration?.kind === "lastChance" ? s.declaration.playerId : null;
  return s.players.filter((p, i) => i !== thiefIndex && p.hand.length > 0 && p.id !== protectedId).map((p) => p.id);
}
__name(stealTargets, "stealTargets");
function startRound(s, starter) {
  const removedIds = new Set(s.removed.map((c) => c.id));
  const [deck, rngState] = shuffle(
    buildDeck().filter((c) => !removedIds.has(c.id)),
    s.rngState
  );
  const [left, right, ...rest] = deck;
  if (!left || !right) throw new Error("\u724C\u7D44\u4E0D\u8DB3 2 \u5F35");
  s.rngState = rngState;
  s.deck = rest;
  s.discards = [{ cards: [left] }, { cards: [right] }];
  s.players = s.players.map((p) => ({ ...p, hand: [], field: [] }));
  s.round += 1;
  s.roundStarter = starter;
  s.starterLeft = false;
  s.current = starter;
  s.phase = "draw";
  s.status = "playing";
  s.pendingDraw = [];
  s.crabPile = null;
  s.extraTurn = false;
  s.declaration = null;
  s.roundResult = null;
  addLog(s, `\u7B2C ${s.round} \u5C40\u958B\u59CB\uFF0C\u7531 ${currentPlayer(s).name} \u5148\u624B`);
}
__name(startRound, "startRound");
function createGame(players, seed) {
  const targetScore = TARGET_SCORES[players.length];
  if (targetScore === void 0) throw new Error("\u73A9\u5BB6\u4EBA\u6578\u9808\u70BA 2\u20134 \u4EBA");
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error("\u73A9\u5BB6 id \u91CD\u8907");
  const [starter, rngState] = randomInt(seed >>> 0, players.length);
  const s = {
    players: players.map((p) => ({ id: p.id, name: p.name, hand: [], field: [], score: 0 })),
    deck: [],
    discards: [{ cards: [] }, { cards: [] }],
    rngState,
    round: 0,
    targetScore,
    roundStarter: starter,
    current: starter,
    phase: "draw",
    status: "playing",
    pendingDraw: [],
    crabPile: null,
    extraTurn: false,
    declaration: null,
    roundResult: null,
    winnerId: null,
    winReason: null,
    removed: [],
    kicked: [],
    log: [],
    events: []
  };
  startRound(s, starter);
  return s;
}
__name(createGame, "createGame");
function pickWinner(s) {
  const n = s.players.length;
  const order = /* @__PURE__ */ __name((i) => (i - s.roundStarter + n) % n, "order");
  let best2 = 0;
  s.players.forEach((p, i) => {
    const b = s.players[best2];
    if (p.score > b.score || p.score === b.score && order(i) > order(best2)) best2 = i;
  });
  return s.players[best2];
}
__name(pickWinner, "pickWinner");
function finishRound(s) {
  if (!s.declaration) throw new Error("\u6C92\u6709\u5BA3\u544A\u4E0D\u80FD\u8A08\u5206");
  const { declarerWon, scores } = scoreRound(s.players, s.declaration);
  s.players = s.players.map((p, i) => ({ ...p, score: p.score + (scores[i]?.gained ?? 0) }));
  const declarerIndex = s.players.findIndex((p) => p.id === s.declaration?.playerId);
  s.roundResult = {
    reason: s.declaration.kind,
    declarerId: s.declaration.playerId,
    declarerWon,
    scores,
    nextStarter: (declarerIndex + 1) % s.players.length
  };
  s.status = "roundEnd";
  addLog(s, `\u7B2C ${s.round} \u5C40\u7D50\u675F\uFF1A${scores.map((sc, i) => `${s.players[i]?.name} +${sc.gained}`).join("\u3001")}`);
  if (s.players.some((p) => p.score >= s.targetScore)) {
    const winner = pickWinner(s);
    s.status = "gameOver";
    s.winnerId = winner.id;
    s.winReason = "score";
    addLog(s, `${winner.name} \u4EE5 ${winner.score} \u5206\u7372\u52DD`);
  }
}
__name(finishRound, "finishRound");
function voidRound(s) {
  s.roundResult = {
    reason: "void",
    declarerId: null,
    declarerWon: null,
    scores: s.players.map((p) => ({ playerId: p.id, cardPoints: 0, colorBonus: 0, gained: 0 })),
    nextStarter: s.starterLeft ? s.roundStarter : (s.roundStarter + 1) % s.players.length
  };
  s.status = "roundEnd";
  addLog(s, `\u724C\u5EAB\u8017\u76E1\u4E14\u7121\u4EBA\u5BA3\u544A\uFF0C\u7B2C ${s.round} \u5C40\u4F5C\u5EE2`);
}
__name(voidRound, "voidRound");
function checkMermaids(s) {
  if (s.status !== "playing") return;
  const winner = s.players.find((p) => allCards(p).filter((c) => c.kind === "mermaid").length >= 4);
  if (!winner) return;
  s.status = "gameOver";
  s.winnerId = winner.id;
  s.winReason = "mermaids";
  addLog(s, `${winner.name} \u96C6\u6EFF 4 \u5F35\u7F8E\u4EBA\u9B5A\uFF0C\u7ACB\u5373\u7372\u52DD`);
}
__name(checkMermaids, "checkMermaids");
function beginTurn(s) {
  if (s.deck.length === 0 && nonEmptyPiles(s).length === 0) {
    s.phase = "actions";
    addLog(s, `${currentPlayer(s).name} \u7121\u724C\u53EF\u53D6\uFF0C\u8DF3\u904E\u53D6\u724C`);
  } else {
    s.phase = "draw";
  }
}
__name(beginTurn, "beginTurn");
function advanceTurn(s) {
  if (s.extraTurn) {
    s.extraTurn = false;
    addLog(s, `${currentPlayer(s).name} \u9032\u884C\u984D\u5916\u56DE\u5408`);
    beginTurn(s);
    return;
  }
  const next = (s.current + 1) % s.players.length;
  if (s.declaration?.kind === "lastChance" && s.players[next]?.id === s.declaration.playerId) {
    finishRound(s);
    return;
  }
  s.current = next;
  beginTurn(s);
}
__name(advanceTurn, "advanceTurn");
function drawDeck(s) {
  if (s.phase !== "draw") return fail("WRONG_PHASE");
  if (s.deck.length === 0) return fail("DECK_EMPTY");
  const player = currentPlayer(s);
  if (s.deck.length === 1) {
    const drawn = s.deck.splice(0, 1);
    player.hand.push(...drawn);
    s.phase = "actions";
    addLog(s, `${player.name} \u5F9E\u724C\u5EAB\u62BD\u4E86\u6700\u5F8C 1 \u5F35`);
    addEvent(s, { type: "drawDeck", playerId: player.id, cards: drawn });
    return null;
  }
  s.pendingDraw = s.deck.splice(0, 2);
  s.phase = "chooseDrawn";
  addLog(s, `${player.name} \u5F9E\u724C\u5EAB\u62BD\u4E86 2 \u5F35`);
  addEvent(s, { type: "drawDeck", playerId: player.id, cards: [...s.pendingDraw] });
  return null;
}
__name(drawDeck, "drawDeck");
function keepDrawn(s, keepCardId, pile2) {
  if (s.phase !== "chooseDrawn") return fail("WRONG_PHASE");
  if (!isPile(pile2)) return fail("INVALID_PILE");
  const keep = s.pendingDraw.find((c) => c.id === keepCardId);
  const other = s.pendingDraw.find((c) => c.id !== keepCardId);
  if (!keep || !other) return fail("CARD_NOT_FOUND");
  const empties = emptyPiles(s);
  if (empties.length > 0 && !empties.includes(pile2)) return fail("MUST_USE_EMPTY_PILE");
  const player = currentPlayer(s);
  player.hand.push(keep);
  s.discards[pile2].cards.push(other);
  s.pendingDraw = [];
  s.phase = "actions";
  addLog(s, `${player.name} \u7559\u4E0B 1 \u5F35\uFF0C\u628A${describeCard(other)}\u653E\u5230${PILE_NAMES[pile2]}\u68C4\u724C\u5806`);
  addEvent(s, { type: "keepDrawn", playerId: player.id, discarded: other, pile: pile2 });
  return null;
}
__name(keepDrawn, "keepDrawn");
function takeDiscard(s, pile2) {
  if (s.phase !== "draw") return fail("WRONG_PHASE");
  if (!isPile(pile2)) return fail("INVALID_PILE");
  const card = s.discards[pile2].cards.pop();
  if (!card) return fail("PILE_EMPTY");
  const player = currentPlayer(s);
  player.hand.push(card);
  s.phase = "actions";
  addLog(s, `${player.name} \u62FF\u8D70${PILE_NAMES[pile2]}\u68C4\u724C\u5806\u7684${describeCard(card)}`);
  addEvent(s, { type: "takeDiscard", playerId: player.id, card, pile: pile2 });
  return null;
}
__name(takeDiscard, "takeDiscard");
function playDuo(s, action) {
  if (s.phase !== "actions") return fail("WRONG_PHASE");
  const player = currentPlayer(s);
  const ids = Array.isArray(action.cardIds) ? action.cardIds : [];
  const [idA, idB] = ids;
  if (ids.length !== 2 || idA === idB) return fail("INVALID_DUO");
  const a = player.hand.find((c) => c.id === idA);
  const b = player.hand.find((c) => c.id === idB);
  if (!a || !b) return fail("CARD_NOT_FOUND");
  const effect = duoEffect(a.kind, b.kind);
  if (!effect) return fail("INVALID_DUO");
  let crabPile = null;
  if (effect === "crab") {
    const available = nonEmptyPiles(s);
    if (action.crab) {
      const pile2 = action.crab.pile;
      if (!isPile(pile2) || !available.includes(pile2)) return fail("INVALID_CRAB_TARGET");
      crabPile = pile2;
    } else if (available.length > 0) {
      return fail("CRAB_TARGET_REQUIRED");
    }
  }
  let target;
  if (effect === "steal") {
    const targets = stealTargets(s, s.current);
    if (action.steal) {
      if (!targets.includes(action.steal.targetId)) return fail("INVALID_STEAL_TARGET");
      target = s.players.find((p) => p.id === action.steal?.targetId);
    } else if (targets.length > 0) {
      return fail("STEAL_TARGET_REQUIRED");
    }
  }
  player.hand = player.hand.filter((c) => c !== a && c !== b);
  player.field.push(a, b);
  let fishDrew = false;
  let stealFrom = null;
  switch (effect) {
    case "crab": {
      if (crabPile !== null) {
        s.phase = "crabPick";
        s.crabPile = crabPile;
        addLog(s, `${player.name} \u6253\u51FA\u8783\u87F9\u5C0D\uFF0C\u6B63\u5728\u5F9E${PILE_NAMES[crabPile]}\u68C4\u724C\u5806\u6311\u724C`);
      } else {
        addLog(s, `${player.name} \u6253\u51FA\u8783\u87F9\u5C0D\uFF0C\u68C4\u724C\u5806\u90FD\u662F\u7A7A\u7684\uFF0C\u6C92\u6709\u6548\u679C`);
      }
      break;
    }
    case "boat":
      s.extraTurn = true;
      addLog(s, `${player.name} \u6253\u51FA\u5E06\u8239\u5C0D\uFF0C\u672C\u56DE\u5408\u7D50\u675F\u5F8C\u518D\u9032\u884C\u4E00\u56DE\u5408`);
      break;
    case "fish":
      if (s.deck.length > 0) {
        player.hand.push(...s.deck.splice(0, 1));
        fishDrew = true;
        addLog(s, `${player.name} \u6253\u51FA\u9B5A\u5C0D\uFF0C\u5F9E\u724C\u5EAB\u62BD\u4E86 1 \u5F35`);
      } else {
        addLog(s, `${player.name} \u6253\u51FA\u9B5A\u5C0D\uFF0C\u724C\u5EAB\u5DF2\u7A7A\uFF0C\u6C92\u6709\u6548\u679C`);
      }
      break;
    case "steal":
      if (target) {
        const [i, rngState] = randomInt(s.rngState, target.hand.length);
        s.rngState = rngState;
        player.hand.push(...target.hand.splice(i, 1));
        stealFrom = target.id;
        addLog(s, `${player.name} \u6253\u51FA\u9BCA\u9B5A\u8207\u6E38\u6CF3\u8005\uFF0C\u5F9E ${target.name} \u624B\u4E2D\u5077\u4E86 1 \u5F35`);
      } else {
        addLog(s, `${player.name} \u6253\u51FA\u9BCA\u9B5A\u8207\u6E38\u6CF3\u8005\uFF0C\u6C92\u6709\u53EF\u5077\u7684\u5C0D\u624B`);
      }
      break;
  }
  addEvent(s, { type: "playDuo", playerId: player.id, cards: [a, b], effect, crabPile, stealFrom, fishDrew });
  return null;
}
__name(playDuo, "playDuo");
function pickCrab(s, cardId) {
  if (s.phase !== "crabPick" || s.crabPile === null) return fail("WRONG_PHASE");
  const pile2 = s.discards[s.crabPile];
  const index = pile2.cards.findIndex((c) => c.id === cardId);
  if (index < 0) return fail("CARD_NOT_FOUND");
  const player = currentPlayer(s);
  player.hand.push(...pile2.cards.splice(index, 1));
  addLog(s, `${player.name} \u5F9E${PILE_NAMES[s.crabPile]}\u68C4\u724C\u5806\u6311\u4E86 1 \u5F35`);
  addEvent(s, { type: "pickCrab", playerId: player.id, pile: s.crabPile });
  s.phase = "actions";
  s.crabPile = null;
  return null;
}
__name(pickCrab, "pickCrab");
function declare(s, kind) {
  if (s.phase !== "actions") return fail("WRONG_PHASE");
  if (kind !== "stop" && kind !== "lastChance") return fail("UNKNOWN_ACTION");
  if (s.declaration) return fail("ALREADY_DECLARED");
  const player = currentPlayer(s);
  if (cardPoints(allCards(player)).total < DECLARE_MIN_POINTS) return fail("NOT_ENOUGH_POINTS");
  s.declaration = { kind, playerId: player.id };
  s.extraTurn = false;
  addEvent(s, { type: "declare", playerId: player.id, kind });
  if (kind === "stop") {
    addLog(s, `${player.name} \u5BA3\u544A STOP`);
    finishRound(s);
  } else {
    addLog(s, `${player.name} \u5BA3\u544A LAST CHANCE`);
    advanceTurn(s);
  }
  return null;
}
__name(declare, "declare");
function endTurn(s) {
  if (s.phase !== "actions") return fail("WRONG_PHASE");
  addLog(s, `${currentPlayer(s).name} \u7D50\u675F\u56DE\u5408`);
  if (s.deck.length === 0 && !s.declaration) voidRound(s);
  else advanceTurn(s);
  return null;
}
__name(endTurn, "endTurn");
function nextRound(s) {
  if (s.status !== "roundEnd" || !s.roundResult) return fail("NOT_ROUND_END");
  startRound(s, s.roundResult.nextStarter);
  return null;
}
__name(nextRound, "nextRound");
function handle(s, playerId, action) {
  const index = s.players.findIndex((p) => p.id === playerId);
  if (index < 0) return fail("UNKNOWN_PLAYER");
  if (s.status === "playing" && s.phase === "crabPick" && action.type !== "PICK_CRAB") {
    return fail(index === s.current ? "MUST_PICK_CRAB" : "NOT_YOUR_TURN");
  }
  if (action.type === "NEXT_ROUND") return nextRound(s);
  if (s.status !== "playing") return fail("GAME_NOT_PLAYING");
  if (index !== s.current) return fail("NOT_YOUR_TURN");
  switch (action.type) {
    case "DRAW_DECK":
      return drawDeck(s);
    case "KEEP_DRAWN":
      return keepDrawn(s, action.keepCardId, action.discardPile);
    case "TAKE_DISCARD":
      return takeDiscard(s, action.pile);
    case "PLAY_DUO":
      return playDuo(s, action);
    case "PICK_CRAB":
      return pickCrab(s, action.cardId);
    case "DECLARE":
      return declare(s, action.kind);
    case "END_TURN":
      return endTurn(s);
    default:
      return fail("UNKNOWN_ACTION");
  }
}
__name(handle, "handle");
function applyAction(state, playerId, action) {
  const draft = structuredClone(state);
  const error = handle(draft, playerId, action);
  if (error) return { ok: false, error };
  checkMermaids(draft);
  return { ok: true, state: draft };
}
__name(applyAction, "applyAction");
function listDuos(hand) {
  const pairs = [];
  hand.forEach((a, i) => {
    hand.slice(i + 1).forEach((b) => {
      if (duoEffect(a.kind, b.kind)) pairs.push([a.id, b.id]);
    });
  });
  return pairs;
}
__name(listDuos, "listDuos");
function getLegalActions(state, playerId) {
  const none = {
    isMyTurn: false,
    drawDeck: false,
    keepDrawn: null,
    takeDiscard: [],
    duos: [],
    crabPiles: [],
    crabPick: null,
    stealTargets: [],
    declare: false,
    endTurn: false,
    nextRound: false
  };
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return none;
  if (state.status === "roundEnd") return { ...none, nextRound: true };
  if (state.status !== "playing" || index !== state.current) return none;
  const mine = { ...none, isMyTurn: true };
  switch (state.phase) {
    case "draw":
      return { ...mine, drawDeck: state.deck.length > 0, takeDiscard: nonEmptyPiles(state) };
    case "chooseDrawn": {
      const empties = emptyPiles(state);
      return {
        ...mine,
        keepDrawn: { cardIds: state.pendingDraw.map((c) => c.id), piles: empties.length > 0 ? empties : [0, 1] }
      };
    }
    case "crabPick": {
      const pile2 = state.crabPile === null ? [] : state.discards[state.crabPile].cards;
      return { ...mine, crabPick: pile2.map((c) => c.id) };
    }
    case "actions": {
      const player = currentPlayer(state);
      return {
        ...mine,
        duos: listDuos(player.hand),
        crabPiles: nonEmptyPiles(state),
        stealTargets: stealTargets(state, index),
        declare: !state.declaration && cardPoints(allCards(player)).total >= DECLARE_MIN_POINTS,
        endTurn: true
      };
    }
  }
}
__name(getLegalActions, "getLegalActions");
function seatAfterRemoval(seat, removed, count) {
  if (seat > removed) return seat - 1;
  if (seat === removed) return removed % count;
  return seat;
}
__name(seatAfterRemoval, "seatAfterRemoval");
function removePlayer(state, playerId) {
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return { ok: false, error: fail("UNKNOWN_PLAYER") };
  if (state.status === "gameOver") return { ok: false, error: fail("GAME_NOT_PLAYING") };
  const s = structuredClone(state);
  const kicked = s.players[index];
  const wasCurrent = index === s.current && s.status === "playing";
  s.removed.push(...kicked.hand, ...kicked.field);
  if (wasCurrent) {
    s.removed.push(...s.pendingDraw);
    s.pendingDraw = [];
    s.crabPile = null;
    s.extraTurn = false;
  }
  s.kicked.push({ id: kicked.id, name: kicked.name, score: kicked.score });
  s.players = s.players.filter((p) => p !== kicked);
  const count = s.players.length;
  s.current = seatAfterRemoval(s.current, index, count);
  if (index === s.roundStarter && s.status === "playing") s.starterLeft = true;
  s.roundStarter = seatAfterRemoval(s.roundStarter, index, count);
  if (s.roundResult) {
    s.roundResult = {
      ...s.roundResult,
      scores: s.roundResult.scores.filter((sc) => sc.playerId !== kicked.id),
      nextStarter: seatAfterRemoval(s.roundResult.nextStarter, index, count)
    };
  }
  addLog(s, `${kicked.name} \u88AB\u623F\u4E3B\u79FB\u51FA\u904A\u6232`);
  if (count === 1) {
    const winner = s.players[0];
    s.status = "gameOver";
    s.winnerId = winner.id;
    s.winReason = "lastPlayer";
    addLog(s, `\u53EA\u5269 ${winner.name}\uFF0C${winner.name} \u7372\u52DD`);
    return { ok: true, state: s };
  }
  s.targetScore = TARGET_SCORES[count] ?? s.targetScore;
  if (s.status === "playing") {
    if (s.declaration?.playerId === kicked.id) {
      s.declaration = null;
      addLog(s, `${kicked.name} \u7684 LAST CHANCE \u5BA3\u544A\u53D6\u6D88`);
    }
    if (wasCurrent) {
      if (s.deck.length === 0 && !s.declaration) voidRound(s);
      else if (s.declaration?.kind === "lastChance" && currentPlayer(s).id === s.declaration.playerId) finishRound(s);
      else beginTurn(s);
    }
  }
  return { ok: true, state: s };
}
__name(removePlayer, "removePlayer");

// ../../src/engine/ai.ts
var DUO_KINDS = /* @__PURE__ */ new Set(["crab", "boat", "fish", "shark", "swimmer"]);
var DUO_PARTNER = { crab: "crab", boat: "boat", fish: "fish", shark: "swimmer", swimmer: "shark" };
var PARTIAL_VALUE = 0.5;
var COLOR_TIE_BREAK = 0.05;
var HIDDEN_CARD_ESTIMATE = 1;
function cardValue(card, mine) {
  const gain = cardPoints([...mine, card]).total - cardPoints(mine).total;
  const partnerKind = DUO_PARTNER[card.kind];
  const waitingPartner = partnerKind !== void 0 && !mine.some((c) => c.kind === partnerKind);
  const potential = gain === 0 && (waitingPartner || !DUO_KINDS.has(card.kind)) ? PARTIAL_VALUE : 0;
  const sameColor = mine.filter((c) => c.color === card.color).length;
  return gain + potential + sameColor * COLOR_TIE_BREAK;
}
__name(cardValue, "cardValue");
function worthTaking(card, mine) {
  if (card.kind === "mermaid") return true;
  if (mine.some((c) => c.kind === card.kind)) return true;
  return cardPoints([...mine, card]).total > cardPoints(mine).total;
}
__name(worthTaking, "worthTaking");
function best(items, score) {
  let chosen;
  let top = -Infinity;
  for (const item of items) {
    const s = score(item);
    if (s > top) {
      top = s;
      chosen = item;
    }
  }
  return chosen;
}
__name(best, "best");
function myCards(player) {
  return [...player.hand, ...player.field];
}
__name(myCards, "myCards");
function chooseDraw(state, mine, piles, canDraw) {
  const tops = piles.flatMap((pile2) => {
    const top = state.discards[pile2].cards.at(-1);
    return top ? [{ pile: pile2, top }] : [];
  });
  const wanted = best(
    tops.filter((t) => worthTaking(t.top, mine)),
    (t) => cardValue(t.top, mine)
  );
  if (wanted) return { type: "TAKE_DISCARD", pile: wanted.pile };
  if (canDraw) return { type: "DRAW_DECK" };
  const fallback = best(tops, (t) => cardValue(t.top, mine));
  return fallback ? { type: "TAKE_DISCARD", pile: fallback.pile } : null;
}
__name(chooseDraw, "chooseDraw");
function chooseStealTarget(state, targets) {
  const n = state.players.length;
  return best(targets, (id) => {
    const index = state.players.findIndex((p) => p.id === id);
    const player = state.players[index];
    if (!player) return -Infinity;
    const distance = (index - state.current + n) % n;
    return player.hand.length * 1e4 + player.score * 10 + (n - distance);
  });
}
__name(chooseStealTarget, "chooseStealTarget");
function chooseDeclare(state, me) {
  const mine = cardPoints(myCards(me)).total;
  const threat = Math.max(
    ...state.players.filter((p) => p.id !== me.id).map((p) => cardPoints(p.field).total + p.hand.length * HIDDEN_CARD_ESTIMATE)
  );
  return { type: "DECLARE", kind: mine >= threat ? "lastChance" : "stop" };
}
__name(chooseDeclare, "chooseDeclare");
function chooseActions(state, me) {
  const legal = getLegalActions(state, me.id);
  const duo = legal.duos[0];
  if (duo) {
    const kinds = duo.map((id) => me.hand.find((c) => c.id === id)?.kind);
    const action = { type: "PLAY_DUO", cardIds: duo };
    if (kinds[0] === "crab") {
      const pile2 = best(legal.crabPiles, (p) => state.discards[p].cards.length);
      if (pile2 !== void 0) action.crab = { pile: pile2 };
    }
    if (kinds.includes("shark")) {
      const targetId = chooseStealTarget(state, legal.stealTargets);
      if (targetId !== void 0) action.steal = { targetId };
    }
    return action;
  }
  if (legal.declare) return chooseDeclare(state, me);
  return { type: "END_TURN" };
}
__name(chooseActions, "chooseActions");
function chooseAiAction(state, playerId) {
  const legal = getLegalActions(state, playerId);
  if (!legal.isMyTurn) return null;
  const me = state.players[state.current];
  if (!me) return null;
  const mine = myCards(me);
  switch (state.phase) {
    case "draw":
      return chooseDraw(state, mine, legal.takeDiscard, legal.drawDeck);
    case "chooseDrawn": {
      const options = legal.keepDrawn;
      const keep = best(state.pendingDraw, (c) => cardValue(c, mine));
      const pile2 = options?.piles[0];
      if (!keep || pile2 === void 0) return null;
      return { type: "KEEP_DRAWN", keepCardId: keep.id, discardPile: pile2 };
    }
    case "crabPick": {
      const pile2 = state.crabPile === null ? [] : state.discards[state.crabPile].cards;
      const pick = best(pile2, (c) => cardValue(c, mine));
      return pick ? { type: "PICK_CRAB", cardId: pick.id } : null;
    }
    case "actions":
      return chooseActions(state, me);
  }
}
__name(chooseAiAction, "chooseAiAction");

// ../../src/rooms/aiSeats.ts
var AI_UID_PREFIX = "ai-";
var AI_NAMES = ["AI \u5C0F\u87F9", "AI \u5C0F\u9B5A", "AI \u5C0F\u9BCA"];
var AI_UID_PATTERN = /^ai-[1-3]$/;
function isAiUid(uid) {
  return AI_UID_PATTERN.test(uid);
}
__name(isAiUid, "isAiUid");
function humanPlayers(players) {
  return players.filter((p) => !isAiUid(p.uid));
}
__name(humanPlayers, "humanPlayers");
function nextAiPlayer(players) {
  const index = AI_NAMES.findIndex((_, i) => !players.some((p) => p.uid === `${AI_UID_PREFIX}${i + 1}`));
  const name = AI_NAMES[index];
  return name ? { uid: `${AI_UID_PREFIX}${index + 1}`, name } : null;
}
__name(nextAiPlayer, "nextAiPlayer");

// ../../worker/room-service.ts
var ROOM_IDLE_MS = 24 * 60 * 60 * 1e3;
function newGame(players, seed) {
  return createGame(
    players.map((p) => ({ id: p.uid, name: p.name })),
    seed
  );
}
__name(newGame, "newGame");
function bump(room, changes, now) {
  return { ...room, ...changes, version: room.version + 1, updatedAt: now };
}
__name(bump, "bump");
function requireHost(room, uid) {
  if (room.hostId !== uid) throw RoomError.of("NOT_HOST");
}
__name(requireHost, "requireHost");
function isMember(room, uid) {
  return room.players.some((p) => p.uid === uid);
}
__name(isMember, "isMember");
function nextHuman(players, seat, accept) {
  const ordered = [...players.slice(seat + 1), ...players.slice(0, seat)];
  return ordered.find((p) => !isAiUid(p.uid) && accept(p));
}
__name(nextHuman, "nextHuman");
function isCodeFree(existing, now) {
  if (!existing || existing.status === "finished") return true;
  return existing.updatedAt !== null && now - existing.updatedAt > ROOM_IDLE_MS;
}
__name(isCodeFree, "isCodeFree");
function createRoom(code, host, clock) {
  return {
    code,
    hostId: host.uid,
    status: "lobby",
    players: [host],
    kickedUids: [],
    offline: [],
    game: null,
    version: 0,
    updatedAt: clock.now
  };
}
__name(createRoom, "createRoom");
function createSoloGame(code, host, aiCount, clock) {
  if (!Number.isInteger(aiCount) || aiCount < MIN_PLAYERS - 1 || aiCount > MAX_PLAYERS - 1) throw RoomError.of("BAD_PLAYER_COUNT");
  let players = [host];
  for (let i = 0; i < aiCount; i++) {
    const ai = nextAiPlayer(players);
    if (!ai) throw RoomError.of("ROOM_FULL");
    players = [...players, ai];
  }
  return { ...createRoom(code, host, clock), status: "playing", players, game: newGame(players, clock.seed) };
}
__name(createSoloGame, "createSoloGame");
function addAi(room, uid, clock) {
  requireHost(room, uid);
  if (room.status !== "lobby") throw RoomError.of("NOT_LOBBY");
  const ai = room.players.length < MAX_PLAYERS ? nextAiPlayer(room.players) : null;
  if (!ai) throw RoomError.of("ROOM_FULL");
  return bump(room, { players: [...room.players, ai] }, clock.now);
}
__name(addAi, "addAi");
function removeAi(room, uid, aiUid, clock) {
  requireHost(room, uid);
  if (room.status !== "lobby") throw RoomError.of("NOT_LOBBY");
  if (!isAiUid(aiUid) || !isMember(room, aiUid)) throw RoomError.of("NOT_MEMBER");
  return bump(room, { players: room.players.filter((p) => p.uid !== aiUid) }, clock.now);
}
__name(removeAi, "removeAi");
function joinRoom(room, player, clock) {
  if (room.kickedUids.includes(player.uid)) throw RoomError.of("KICKED");
  if (isMember(room, player.uid)) return room;
  if (room.status !== "lobby") throw RoomError.of("ROOM_STARTED");
  if (room.players.length >= MAX_PLAYERS) throw RoomError.of("ROOM_FULL");
  return bump(room, { players: [...room.players, player] }, clock.now);
}
__name(joinRoom, "joinRoom");
function leaveRoom(room, uid, clock) {
  const seat = room.players.findIndex((p) => p.uid === uid);
  if (seat < 0) return room;
  if (humanPlayers(room.players).length === 1) return null;
  if (room.status === "playing") throw RoomError.of("GAME_IN_PROGRESS");
  const players = room.players.filter((p) => p.uid !== uid);
  const hostId = room.hostId === uid ? nextHuman(room.players, seat, (p) => p.uid !== uid)?.uid ?? room.hostId : room.hostId;
  return bump(room, { players, hostId, offline: room.offline.filter((id) => id !== uid) }, clock.now);
}
__name(leaveRoom, "leaveRoom");
function startGame(room, uid, clock) {
  requireHost(room, uid);
  if (room.status !== "lobby") throw RoomError.of("NOT_LOBBY");
  if (room.players.length < MIN_PLAYERS || room.players.length > MAX_PLAYERS) throw RoomError.of("BAD_PLAYER_COUNT");
  return bump(room, { status: "playing", game: newGame(room.players, clock.seed) }, clock.now);
}
__name(startGame, "startGame");
function commit(room, game, now) {
  return bump(room, { game, status: game.status === "gameOver" ? "finished" : "playing" }, now);
}
__name(commit, "commit");
function sendAction(room, uid, action, expectedVersion, clock) {
  if (!isMember(room, uid)) throw RoomError.of("NOT_MEMBER");
  if (room.status !== "playing" || !room.game) throw RoomError.of("NOT_PLAYING");
  if (room.version !== expectedVersion) throw RoomError.of("STALE_VERSION");
  if (action.type === "NEXT_ROUND") requireHost(room, uid);
  const result = applyAction(room.game, uid, action);
  if (!result.ok) throw RoomError.fromEngine(result.error);
  return commit(room, result.state, clock.now);
}
__name(sendAction, "sendAction");
function kickPlayer(room, uid, targetUid, clock) {
  requireHost(room, uid);
  if (targetUid === uid) throw RoomError.of("KICK_SELF");
  if (isAiUid(targetUid)) throw RoomError.of("KICK_AI");
  if (!isMember(room, targetUid)) throw RoomError.of("NOT_MEMBER");
  if (!room.offline.includes(targetUid)) throw RoomError.of("TARGET_ONLINE");
  let game = room.game;
  let status = room.status;
  if (room.status === "playing" && room.game) {
    const result = removePlayer(room.game, targetUid);
    if (!result.ok) throw RoomError.fromEngine(result.error);
    game = result.state;
    if (game.status === "gameOver") status = "finished";
  }
  return bump(
    room,
    {
      players: room.players.filter((p) => p.uid !== targetUid),
      kickedUids: [...room.kickedUids, targetUid],
      offline: room.offline.filter((id) => id !== targetUid),
      game,
      status
    },
    clock.now
  );
}
__name(kickPlayer, "kickPlayer");
function restartGame(room, uid, clock) {
  requireHost(room, uid);
  if (room.status !== "finished") throw RoomError.of("NOT_FINISHED");
  if (room.players.length < MIN_PLAYERS) throw RoomError.of("BAD_PLAYER_COUNT");
  return bump(room, { status: "playing", game: newGame(room.players, clock.seed) }, clock.now);
}
__name(restartGame, "restartGame");
function markOffline(room, uid, now) {
  if (!isMember(room, uid) || isAiUid(uid) || room.offline.includes(uid)) return room;
  const offline = [...room.offline, uid];
  let hostId = room.hostId;
  if (room.hostId === uid) {
    const seat = room.players.findIndex((p) => p.uid === uid);
    hostId = nextHuman(room.players, seat, (p) => !offline.includes(p.uid))?.uid ?? room.hostId;
  }
  return { ...room, offline, hostId, updatedAt: now };
}
__name(markOffline, "markOffline");
function markOnline(room, uid, now) {
  if (!room.offline.includes(uid)) return room;
  return { ...room, offline: room.offline.filter((id) => id !== uid), updatedAt: now };
}
__name(markOnline, "markOnline");
function aiToPlay(room) {
  const game = room.game;
  if (room.status !== "playing" || !game || game.status !== "playing") return null;
  const current = game.players[game.current]?.id;
  return current && isAiUid(current) ? current : null;
}
__name(aiToPlay, "aiToPlay");
function playAiStep(room, clock) {
  const aiUid = aiToPlay(room);
  if (!aiUid || !room.game) return room;
  const action = chooseAiAction(room.game, aiUid);
  if (!action) return room;
  const result = applyAction(room.game, aiUid, action);
  if (!result.ok) throw RoomError.fromEngine(result.error);
  return commit(room, result.state, clock.now);
}
__name(playAiStep, "playAiStep");

// ../../worker/hub.ts
var OFFLINE_GRACE_MS = 1e4;
var AI_TURN_DELAY_MS = 1e3;
var CODE_ATTEMPTS = 10;
var Hub = class {
  constructor(store, now = Date.now, seed = randomSeed, newCode = generateRoomCode) {
    this.store = store;
    this.now = now;
    this.seed = seed;
    this.newCode = newCode;
  }
  store;
  now;
  seed;
  newCode;
  static {
    __name(this, "Hub");
  }
  call(account, rawMethod, rawArgs) {
    const method = parseMethod(rawMethod);
    const args = parseArgs(rawArgs);
    const clock = { now: this.now(), seed: this.seed() };
    const me = /* @__PURE__ */ __name((name) => ({ uid: account.uid, name: parseNickname(name) }), "me");
    switch (method) {
      case "createRoom":
        return this.create((code) => createRoom(code, me(args.name), clock));
      case "createSoloGame": {
        const player = me(args.name);
        const aiCount = parseInteger(args.aiCount);
        return this.create((code) => createSoloGame(code, player, aiCount, clock));
      }
      case "joinRoom": {
        const player = me(args.name);
        return this.update(parseCode(args.code), (room) => joinRoom(room, player, clock));
      }
      case "leaveRoom":
        return this.update(parseCode(args.code), (room) => leaveRoom(room, account.uid, clock));
      case "addAi":
        return this.update(parseCode(args.code), (room) => addAi(room, account.uid, clock));
      case "removeAi":
        return this.update(parseCode(args.code), (room) => removeAi(room, account.uid, String(args.aiUid), clock));
      case "startGame":
        return this.update(parseCode(args.code), (room) => startGame(room, account.uid, clock));
      case "sendAction": {
        const action = parseAction(args.action);
        const expected = parseInteger(args.expectedVersion);
        return this.update(parseCode(args.code), (room) => sendAction(room, account.uid, action, expected, clock));
      }
      case "kickPlayer":
        return this.update(parseCode(args.code), (room) => kickPlayer(room, account.uid, String(args.target), clock));
      case "restartGame":
        return this.update(parseCode(args.code), (room) => restartGame(room, account.uid, clock));
    }
  }
  /** 訂閱者看得到的房間；不存在回傳 null */
  read(code) {
    return this.store.load(code);
  }
  /** 真人的連線回到房間：取消離線計時，已標離線的改回在線 */
  online(code, uid) {
    this.store.clearTimers(code, "offline", uid);
    const room = this.store.load(code);
    if (!room) return [];
    const next = markOnline(room, uid, this.now());
    if (next === room) return [];
    this.store.save(next);
    return [code];
  }
  /** 真人在這個房間已沒有任何連線：開始離線寬限 */
  away(code, uid) {
    const room = this.store.load(code);
    if (!room || !room.players.some((p) => p.uid === uid) || room.offline.includes(uid)) return;
    this.store.addTimer({ code, kind: "offline", uid, due: this.now() + OFFLINE_GRACE_MS });
  }
  /** 處理到期計時；isConnected 用來確認寬限期間有沒有重連。單一計時出錯只記錄，不影響其他計時 */
  runTimers(isConnected) {
    const now = this.now();
    const changed = /* @__PURE__ */ new Set();
    for (const timer of this.store.dueTimers(now)) {
      this.store.clearTimers(timer.code, timer.kind, timer.uid);
      try {
        if (this.runTimer(timer, now, isConnected)) changed.add(timer.code);
      } catch (error) {
        console.error(`timer ${timer.kind} ${timer.code} failed`, error);
      }
    }
    return [...changed];
  }
  nextDue() {
    return this.store.nextDue();
  }
  /** 直接寫入整個房間並重排 AI 計時（只給測試伺服器佈置牌面用） */
  put(room) {
    this.persist(room);
  }
  /** 回傳房間是否有變 */
  runTimer(timer, now, isConnected) {
    const room = this.store.load(timer.code);
    if (!room) return false;
    let next = room;
    if (timer.kind === "offline" && !isConnected(timer.code, timer.uid)) next = markOffline(room, timer.uid, now);
    if (timer.kind === "ai") next = playAiStep(room, { now, seed: this.seed() });
    if (next === room) return false;
    this.persist(next);
    return true;
  }
  create(build) {
    const now = this.now();
    for (let i = 0; i < CODE_ATTEMPTS; i++) {
      const code = this.newCode();
      const existing = this.store.load(code);
      if (!isCodeFree(existing, now)) continue;
      this.store.clearTimers(code);
      this.persist(build(code));
      return { value: code, changed: [code] };
    }
    throw RoomError.of("NO_FREE_CODE");
  }
  update(code, change) {
    const room = this.store.load(code);
    if (!room) throw RoomError.of("ROOM_NOT_FOUND");
    const next = change(room);
    if (next === null) {
      this.store.remove(code);
      this.store.clearTimers(code);
      return { value: code, changed: [code] };
    }
    if (next === room) return { value: code, changed: [] };
    this.persist(next);
    return { value: code, changed: [code] };
  }
  persist(room) {
    this.store.save(room);
    if (aiToPlay(room)) this.store.addTimer({ code: room.code, kind: "ai", uid: "", due: this.now() + AI_TURN_DELAY_MS });
    else this.store.clearTimers(room.code, "ai");
  }
};

// ../../worker/lobby-ticket.ts
var DEFAULT_LOBBY_ORIGIN = "https://game.yanchen.app";
var LOBBY_AUDIENCE = "sea-salt-paper";
var PLAYER_NAME_MAX_LENGTH = 12;
var MAX_TICKET_LENGTH = 4096;
var CLOCK_SKEW_SECONDS = 30;
var JWKS_TTL_MS = 10 * 60 * 1e3;
var JWKS_MIN_REFRESH_MS = 60 * 1e3;
var DEFAULT_NAME = "\u5927\u5EF3\u73A9\u5BB6";
var TICKET_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
var LOBBY_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
var JTI_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
var TicketError = class extends Error {
  static {
    __name(this, "TicketError");
  }
  constructor(message) {
    super(message);
    this.name = "TicketError";
  }
};
function base64UrlToBytes(segment) {
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
__name(base64UrlToBytes, "base64UrlToBytes");
function decodeJson(segment) {
  try {
    const value = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
    if (value === null || typeof value !== "object") throw new Error("not an object");
    return value;
  } catch {
    throw new TicketError("\u7968\u8B49\u683C\u5F0F\u932F\u8AA4");
  }
}
__name(decodeJson, "decodeJson");
function trimmed(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
__name(trimmed, "trimmed");
function lobbyPlayerName(name, maxLength = PLAYER_NAME_MAX_LENGTH) {
  return [...name].slice(0, maxLength).join("");
}
__name(lobbyPlayerName, "lobbyPlayerName");
async function signatureValid(jwk, signedPart, signature) {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256") return false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      base64UrlToBytes(signature),
      new TextEncoder().encode(signedPart)
    );
  } catch {
    return false;
  }
}
__name(signatureValid, "signatureValid");
async function verifyTicket(ticket, options) {
  if (typeof ticket !== "string" || ticket.length > MAX_TICKET_LENGTH || !TICKET_PATTERN.test(ticket)) {
    throw new TicketError("\u7968\u8B49\u683C\u5F0F\u932F\u8AA4");
  }
  const [head = "", body = "", signature = ""] = ticket.split(".");
  const header = decodeJson(head);
  if (header.alg !== "ES256") throw new TicketError("\u7968\u8B49\u6F14\u7B97\u6CD5\u4E0D\u7B26");
  const matches = /* @__PURE__ */ __name((k) => k.kid === header.kid, "matches");
  const jwk = (await options.keys()).find(matches) ?? (await options.keys(true)).find(matches);
  if (!jwk) throw new TicketError("\u627E\u4E0D\u5230\u5C0D\u61C9\u7684\u5927\u5EF3\u516C\u9470");
  if (!await signatureValid(jwk, `${head}.${body}`, signature)) throw new TicketError("\u7968\u8B49\u7C3D\u7AE0\u7121\u6548");
  const payload = decodeJson(body);
  const now = (options.nowSeconds ?? (() => Math.floor(Date.now() / 1e3)))();
  if (payload.iss !== options.issuer) throw new TicketError("\u7968\u8B49\u7C3D\u767C\u8005\u4E0D\u7B26");
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(options.audience)) throw new TicketError("\u7968\u8B49\u4E0D\u662F\u7D66\u9019\u6B3E\u904A\u6232\u7684");
  if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < now) throw new TicketError("\u7968\u8B49\u5DF2\u904E\u671F");
  if (typeof payload.iat === "number" && payload.iat - CLOCK_SKEW_SECONDS > now) throw new TicketError("\u7968\u8B49\u6642\u9593\u7121\u6548");
  if (typeof payload.sub !== "string" || !LOBBY_ID_PATTERN.test(payload.sub)) throw new TicketError("\u7968\u8B49\u5E33\u865F\u683C\u5F0F\u4E0D\u7B26");
  if (typeof payload.jti !== "string" || !JTI_PATTERN.test(payload.jti)) throw new TicketError("\u7968\u8B49\u7F3A\u5C11\u7DE8\u865F");
  return {
    id: payload.sub,
    name: lobbyPlayerName(trimmed(payload.name) ?? DEFAULT_NAME),
    ticket: { id: payload.jti, expiresAt: payload.exp + CLOCK_SKEW_SECONDS }
  };
}
__name(verifyTicket, "verifyTicket");
function jwksFetcher(origin, fetcher = (url) => fetch(url)) {
  let cache = null;
  return async (refresh = false) => {
    const now = Date.now();
    if (cache && (refresh ? now - cache.fetchedAt < JWKS_MIN_REFRESH_MS : cache.expiresAt > now)) return cache.keys;
    let res;
    try {
      res = await fetcher(`${origin}/.well-known/jwks.json`);
    } catch {
      throw new TicketError("\u7121\u6CD5\u53D6\u5F97\u5927\u5EF3\u516C\u9470\uFF08\u9023\u7DDA\u5931\u6557\uFF09");
    }
    if (!res.ok) throw new TicketError(`\u7121\u6CD5\u53D6\u5F97\u5927\u5EF3\u516C\u9470\uFF08HTTP ${res.status}\uFF09`);
    const keys = (await res.json().catch(() => null))?.keys;
    if (!Array.isArray(keys)) throw new TicketError("\u7121\u6CD5\u53D6\u5F97\u5927\u5EF3\u516C\u9470\uFF08\u683C\u5F0F\u932F\u8AA4\uFF09");
    cache = { keys, expiresAt: now + JWKS_TTL_MS, fetchedAt: now };
    return cache.keys;
  };
}
__name(jwksFetcher, "jwksFetcher");
function createLobbyVerifier(origin = DEFAULT_LOBBY_ORIGIN, audience = LOBBY_AUDIENCE, fetcher) {
  const issuer = origin.replace(/\/+$/, "");
  const keys = jwksFetcher(issuer, fetcher);
  return { issuer, verify: /* @__PURE__ */ __name((ticket) => verifyTicket(ticket, { issuer, audience, keys }), "verify") };
}
__name(createLobbyVerifier, "createLobbyVerifier");

// ../../worker/ticket-ledger.ts
var TicketLedger = class {
  constructor(sql, nowSeconds = () => Math.floor(Date.now() / 1e3)) {
    this.sql = sql;
    this.nowSeconds = nowSeconds;
    sql.exec("CREATE TABLE IF NOT EXISTS used_tickets (jti TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)");
  }
  sql;
  nowSeconds;
  static {
    __name(this, "TicketLedger");
  }
  /** 記下票證編號；已用過時回傳 false。過期的紀錄順便刪掉。 */
  consume(jti, expiresAt) {
    this.sql.exec("DELETE FROM used_tickets WHERE expires_at < ?", this.nowSeconds());
    if (this.sql.exec("SELECT 1 FROM used_tickets WHERE jti = ?", jti).toArray().length > 0) return false;
    this.sql.exec("INSERT INTO used_tickets (jti, expires_at) VALUES (?, ?)", jti, expiresAt);
    return true;
  }
};

// ../../src/rooms/hidden.ts
var HIDDEN_PREFIX = "hidden-";
function hiddenCard(id) {
  return { id: `${HIDDEN_PREFIX}${id}`, kind: "shell", color: "lightGray" };
}
__name(hiddenCard, "hiddenCard");

// ../../worker/view.ts
function mask(cards, prefix) {
  return cards.map((_, i) => hiddenCard(`${prefix}-${i}`));
}
__name(mask, "mask");
function maskEvent(event, viewerId) {
  if (event.type !== "drawDeck" || event.playerId === viewerId) return event;
  return { ...event, cards: mask(event.cards, `ev${event.seq}`) };
}
__name(maskEvent, "maskEvent");
function gameViewFor(game, viewerId) {
  const revealHands = game.status !== "playing";
  const viewerIsCurrent = game.players[game.current]?.id === viewerId;
  const openPile = viewerIsCurrent && game.phase === "crabPick" ? game.crabPile : null;
  return {
    ...game,
    rngState: 0,
    deck: mask(game.deck, "deck"),
    removed: mask(game.removed, "removed"),
    pendingDraw: viewerIsCurrent ? game.pendingDraw : mask(game.pendingDraw, "pending"),
    players: game.players.map((p) => revealHands || p.id === viewerId ? p : { ...p, hand: mask(p.hand, `hand-${p.id}`) }),
    discards: [0, 1].map((pile2) => {
      const cards = game.discards[pile2].cards;
      if (pile2 === openPile) return { cards };
      return { cards: [...mask(cards.slice(0, -1), `pile${pile2}`), ...cards.slice(-1)] };
    }),
    events: game.events.map((e) => maskEvent(e, viewerId))
  };
}
__name(gameViewFor, "gameViewFor");
function roomViewFor(room, viewerId) {
  return room.game ? { ...room, game: gameViewFor(room.game, viewerId) } : room;
}
__name(roomViewFor, "roomViewFor");

// ../../worker/game-room.ts
var MAX_MESSAGE_BYTES = 64 * 1024;
var MAX_WATCHES = 4;
var REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
function sqlStore(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, json TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS timers (code TEXT NOT NULL, kind TEXT NOT NULL, uid TEXT NOT NULL, due INTEGER NOT NULL, PRIMARY KEY (code, kind, uid))");
  return {
    load: /* @__PURE__ */ __name((code) => {
      const row = sql.exec("SELECT json FROM rooms WHERE code = ?", code).toArray()[0];
      return row ? JSON.parse(row.json) : null;
    }, "load"),
    save: /* @__PURE__ */ __name((room) => void sql.exec("INSERT OR REPLACE INTO rooms (code, json) VALUES (?, ?)", room.code, JSON.stringify(room)), "save"),
    remove: /* @__PURE__ */ __name((code) => void sql.exec("DELETE FROM rooms WHERE code = ?", code), "remove"),
    addTimer: /* @__PURE__ */ __name((t) => void sql.exec("INSERT OR IGNORE INTO timers (code, kind, uid, due) VALUES (?, ?, ?, ?)", t.code, t.kind, t.uid, t.due), "addTimer"),
    clearTimers: /* @__PURE__ */ __name((code, kind, uid) => {
      if (kind === void 0) sql.exec("DELETE FROM timers WHERE code = ?", code);
      else if (uid === void 0) sql.exec("DELETE FROM timers WHERE code = ? AND kind = ?", code, kind);
      else sql.exec("DELETE FROM timers WHERE code = ? AND kind = ? AND uid = ?", code, kind, uid);
    }, "clearTimers"),
    dueTimers: /* @__PURE__ */ __name((now) => sql.exec("SELECT code, kind, uid, due FROM timers WHERE due <= ? ORDER BY due", now).toArray(), "dueTimers"),
    nextDue: /* @__PURE__ */ __name(() => sql.exec("SELECT MIN(due) AS due FROM timers").toArray()[0]?.due ?? null, "nextDue")
  };
}
__name(sqlStore, "sqlStore");
function errorBody(error) {
  if (error instanceof RoomError) return { code: error.code, message: error.message };
  return { code: "SERVER", message: "\u4F3A\u670D\u5668\u932F\u8AA4\uFF0C\u8ACB\u7A0D\u5F8C\u518D\u8A66" };
}
__name(errorBody, "errorBody");
var GameRoom = class extends DurableObject {
  static {
    __name(this, "GameRoom");
  }
  hub;
  verifier;
  tickets;
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.hub = new Hub(sqlStore(sql));
    this.verifier = createLobbyVerifier(env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN);
    this.tickets = new TicketLedger(sql);
  }
  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("\u9700\u8981 WebSocket", { status: 426 });
    const { 0: client, 1: socket } = new WebSocketPair();
    this.ctx.acceptWebSocket(socket);
    socket.serializeAttachment({ account: null, watches: [] });
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(socket, raw) {
    const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
    if (text.length > MAX_MESSAGE_BYTES) return this.fail(socket, "\u8A0A\u606F\u592A\u5927");
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return this.fail(socket, "\u8A0A\u606F\u683C\u5F0F\u932F\u8AA4");
    }
    if (message === null || typeof message !== "object") return this.fail(socket, "\u8A0A\u606F\u683C\u5F0F\u932F\u8AA4");
    const attachment = socket.deserializeAttachment();
    if (message.type === "hello") return this.hello(socket, attachment, message.ticket);
    const account = attachment.account;
    if (!account) return this.fail(socket, "\u5C1A\u672A\u767B\u5165");
    switch (message.type) {
      case "call":
        return this.call(socket, account, message);
      case "watch":
        return this.watch(socket, attachment, account, message.code);
      case "unwatch":
        return this.unwatch(socket, attachment, account, message.code);
      default:
        return this.fail(socket, "\u4E0D\u652F\u63F4\u7684\u8A0A\u606F");
    }
  }
  async webSocketClose(socket, code) {
    const attachment = socket.deserializeAttachment();
    try {
      socket.close(code === 1005 ? 1e3 : code, "closed");
    } catch {
    }
    if (!attachment?.account) return;
    for (const room of attachment.watches) this.leaveWatch(room, attachment.account.uid, socket);
    await this.armAlarm();
  }
  async webSocketError(socket) {
    await this.webSocketClose(socket, 1011);
  }
  async alarm() {
    const changed = this.hub.runTimers((code, uid) => this.isConnected(code, uid));
    for (const code of changed) this.broadcast(code);
    await this.armAlarm();
  }
  async hello(socket, attachment, ticket) {
    if (attachment.account) return this.fail(socket, "\u5DF2\u7D93\u767B\u5165");
    try {
      const player = await this.verifier.verify(ticket);
      if (!this.tickets.consume(player.ticket.id, player.ticket.expiresAt)) throw new TicketError("\u7968\u8B49\u5DF2\u4F7F\u7528\u904E");
      const account = { uid: player.id, name: player.name };
      socket.serializeAttachment({ account, watches: [] });
      this.send(socket, { type: "welcome", uid: account.uid, name: account.name });
    } catch (error) {
      this.fail(socket, error instanceof TicketError ? error.message : "\u7968\u8B49\u9A57\u8B49\u5931\u6557");
    }
  }
  async call(socket, account, message) {
    const id = message.id;
    if (typeof id !== "string" || !REQUEST_ID_PATTERN.test(id)) return this.fail(socket, "\u8A0A\u606F\u683C\u5F0F\u932F\u8AA4");
    let changed = [];
    try {
      const result = this.hub.call(account, message.method, message.args);
      changed = result.changed;
      this.send(socket, { type: "result", id, ok: true, value: result.value });
    } catch (error) {
      this.send(socket, { type: "result", id, ok: false, error: errorBody(error) });
    }
    for (const code of changed) this.broadcast(code);
    await this.armAlarm();
  }
  async watch(socket, attachment, account, code) {
    if (typeof code !== "string" || !isRoomCode(code)) return this.fail(socket, "\u623F\u865F\u683C\u5F0F\u932F\u8AA4");
    if (!attachment.watches.includes(code)) {
      if (attachment.watches.length >= MAX_WATCHES) return this.fail(socket, "\u8A02\u95B1\u6578\u91CF\u904E\u591A");
      socket.serializeAttachment({ ...attachment, watches: [...attachment.watches, code] });
    }
    const changed = this.hub.online(code, account.uid);
    if (changed.length) this.broadcast(code);
    else this.push(socket, account.uid, code, this.hub.read(code));
    await this.armAlarm();
  }
  async unwatch(socket, attachment, account, code) {
    if (typeof code !== "string" || !attachment.watches.includes(code)) return;
    socket.serializeAttachment({ ...attachment, watches: attachment.watches.filter((c) => c !== code) });
    this.leaveWatch(code, account.uid, socket);
    await this.armAlarm();
  }
  /** 這條連線不再看 code：同一 uid 已沒有其他連線在看，就開始離線寬限 */
  leaveWatch(code, uid, leaving) {
    if (!this.isConnected(code, uid, leaving)) this.hub.away(code, uid);
  }
  isConnected(code, uid, except) {
    return this.ctx.getWebSockets().some((socket) => {
      if (socket === except || socket.readyState !== WebSocket.OPEN) return false;
      const attachment = socket.deserializeAttachment();
      return attachment?.account?.uid === uid && attachment.watches.includes(code);
    });
  }
  broadcast(code) {
    const room = this.hub.read(code);
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment?.account && attachment.watches.includes(code)) this.push(socket, attachment.account.uid, code, room);
    }
  }
  push(socket, uid, code, room) {
    this.send(socket, { type: "room", code, room: room ? roomViewFor(room, uid) : null });
  }
  async armAlarm() {
    const due = this.hub.nextDue();
    if (due === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(due);
  }
  send(socket, message) {
    try {
      socket.send(JSON.stringify(message));
    } catch {
    }
  }
  fail(socket, error) {
    this.send(socket, { type: "error", error });
    socket.close(1008, "policy violation");
  }
};

// ../../worker/index.ts
var SOCKET_PATH = "/api/ws";
function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
}
__name(allowedOrigins, "allowedOrigins");
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== SOCKET_PATH) return new Response("Not Found", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("\u9700\u8981 WebSocket", { status: 426 });
    if (!allowedOrigins(env).includes(request.headers.get("Origin") ?? "")) return new Response("\u4F86\u6E90\u4E0D\u5141\u8A31", { status: 403 });
    return env.GAME_ROOM.get(env.GAME_ROOM.idFromName("global")).fetch(request);
  }
};

// ui-worker.ts
var TEST_PREFIX = "/__test/";
var GameRoom2 = class extends GameRoom {
  static {
    __name(this, "GameRoom");
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(TEST_PREFIX)) return super.fetch(request);
    const code = url.searchParams.get("code") ?? "";
    const route = `${request.method} ${url.pathname.slice(TEST_PREFIX.length)}`;
    if (route === "PUT room") {
      const room2 = await request.json();
      if (!isRoomCode(room2.code)) return new Response("\u623F\u865F\u683C\u5F0F\u932F\u8AA4", { status: 400 });
      return this.commit(room2);
    }
    if (!isRoomCode(code)) return new Response("\u623F\u865F\u683C\u5F0F\u932F\u8AA4", { status: 400 });
    const room = this.hub.read(code);
    if (!room) return new Response("\u627E\u4E0D\u5230\u623F\u9593", { status: 404 });
    if (route === "GET room") return Response.json(room);
    if (route === "POST offline") return this.commit(markOffline(room, url.searchParams.get("uid") ?? "", Date.now()));
    return new Response("Not Found", { status: 404 });
  }
  async commit(room) {
    this.hub.put(room);
    this.broadcast(room.code);
    await this.armAlarm();
    return Response.json(room);
  }
};
var ui_worker_default = {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith(TEST_PREFIX)) return env.GAME_ROOM.get(env.GAME_ROOM.idFromName("global")).fetch(request);
    return worker_default.fetch(request, env, ctx);
  }
};

// ../../node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-eWRfIc/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = ui_worker_default;

// ../../node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-eWRfIc/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  GameRoom2 as GameRoom,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=ui-worker.js.map
