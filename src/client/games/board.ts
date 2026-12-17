import { clone, finish, nextTurn, playing, validPlayers, type BaseState, type GameDefinition, type PlayerId } from "./types";

export interface DraughtPiece { playerId: PlayerId; king: boolean }
export interface CheckersState extends BaseState { board: (DraughtPiece | null)[][]; forcedPiece: [number, number] | null }
export interface CheckersAction { playerId: PlayerId; from: [number, number]; to: [number, number] }
const inside8 = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

function captures(s: CheckersState, playerId: PlayerId, from?: [number, number]): CheckersAction[] {
  const result: CheckersAction[] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const piece = s.board[r][c];
    if (piece?.playerId !== playerId || (from && (from[0] !== r || from[1] !== c))) continue;
    for (const dr of piece.king ? [-1, 1] : [playerId === s.players[0] ? -1 : 1]) for (const dc of [-1, 1]) {
      const mr = r + dr, mc = c + dc, tr = r + dr * 2, tc = c + dc * 2;
      if (inside8(tr, tc) && s.board[mr][mc] && s.board[mr][mc]!.playerId !== playerId && !s.board[tr][tc])
        result.push({ playerId, from: [r, c], to: [tr, tc] });
    }
  }
  return result;
}
function canMove(s: CheckersState, playerId: PlayerId): boolean {
  if (captures(s, playerId).length) return true;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = s.board[r][c];
    if (p?.playerId === playerId) for (const dr of p.king ? [-1, 1] : [playerId === s.players[0] ? -1 : 1])
      for (const dc of [-1, 1]) if (inside8(r + dr, c + dc) && !s.board[r + dr][c + dc]) return true;
  }
  return false;
}
export const checkers: GameDefinition<CheckersState, CheckersAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 2)) throw new Error("Checkers requires two distinct players");
    const board: CheckersState["board"] = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) board[r][c] = { playerId: players[1], king: false };
    for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) board[r][c] = { playerId: players[0], king: false };
    return { players: [...players], turn: 0, winner: null, status: "playing", board, forcedPiece: null };
  },
  validate(s, a) {
    if (!a || !playing(s, a.playerId) || !Array.isArray(a.from) || !Array.isArray(a.to) ||
      [...a.from, ...a.to].some((n) => !Number.isInteger(n) || n < 0 || n > 7)) return false;
    const [r, c] = a.from, [tr, tc] = a.to, p = s.board[r][c];
    if (p?.playerId !== a.playerId || s.board[tr][tc] || Math.abs(tc - c) !== Math.abs(tr - r)) return false;
    if (s.forcedPiece && (s.forcedPiece[0] !== r || s.forcedPiece[1] !== c)) return false;
    const availableCaptures = captures(s, a.playerId, s.forcedPiece ?? undefined);
    if (availableCaptures.length) return availableCaptures.some((m) => m.from[0] === r && m.from[1] === c && m.to[0] === tr && m.to[1] === tc);
    const direction = a.playerId === s.players[0] ? -1 : 1;
    return Math.abs(tr - r) === 1 && (p.king || tr - r === direction);
  },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Illegal Checkers move");
    const s = clone(state), [r, c] = action.from, [tr, tc] = action.to, piece = s.board[r][c]!;
    s.board[r][c] = null;
    s.board[tr][tc] = piece;
    const captured = Math.abs(tr - r) === 2;
    if (captured) s.board[(r + tr) / 2][(c + tc) / 2] = null;
    const promoted = !piece.king && (tr === 0 || tr === 7);
    if (promoted) piece.king = true;
    if (captured && !promoted && captures(s, action.playerId, [tr, tc]).length) s.forcedPiece = [tr, tc];
    else { s.forcedPiece = null; s.turn = nextTurn(s); }
    if (!canMove(s, s.players[s.turn])) finish(s, action.playerId);
    return s;
  }
};

export interface DotsState extends BaseState {
  width: number;
  height: number;
  edges: string[];
  boxes: Record<string, PlayerId | null>;
  scores: Record<PlayerId, number>;
}
export interface DotsAction { playerId: PlayerId; from: [number, number]; to: [number, number] }
const edgeKey = (a: [number, number], b: [number, number]) => [a, b].sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(([r, c]) => `${r},${c}`).join("|");
export const dotsAndBoxes: GameDefinition<DotsState, DotsAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 4)) throw new Error("Dots and Boxes requires 2-4 distinct players");
    const boxes: Record<string, PlayerId | null> = {};
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) boxes[`${r},${c}`] = null;
    return { players: [...players], turn: 0, winner: null, status: "playing", width: 3, height: 3, edges: [], boxes, scores: Object.fromEntries(players.map((p) => [p, 0])) };
  },
  validate(s, a) {
    if (!a || !playing(s, a.playerId) || !Array.isArray(a.from) || !Array.isArray(a.to) ||
      [...a.from, ...a.to].some((n) => !Number.isInteger(n) || n < 0 || n > 3)) return false;
    const d = Math.abs(a.from[0] - a.to[0]) + Math.abs(a.from[1] - a.to[1]);
    return d === 1 && !s.edges.includes(edgeKey(a.from, a.to));
  },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid Dots and Boxes edge");
    const s = clone(state);
    s.edges.push(edgeKey(action.from, action.to));
    const [r1, c1] = action.from, [r2, c2] = action.to;
    let scored = false;
    for (const [r, c] of r1 === r2 ? [[r1 - 1, Math.min(c1, c2)], [r1, Math.min(c1, c2)]] : [[Math.min(r1, r2), c1 - 1], [Math.min(r1, r2), c1]]) {
      if (r < 0 || r >= s.height || c < 0 || c >= s.width || s.boxes[`${r},${c}`] !== null) continue;
      const boxEdges = [edgeKey([r, c], [r, c + 1]), edgeKey([r + 1, c], [r + 1, c + 1]), edgeKey([r, c], [r + 1, c]), edgeKey([r, c + 1], [r + 1, c + 1])];
      if (boxEdges.every((edge) => s.edges.includes(edge))) { s.boxes[`${r},${c}`] = action.playerId; s.scores[action.playerId]++; scored = true; }
    }
    if (Object.values(s.boxes).every((owner) => owner !== null)) {
      const high = Math.max(...s.players.map((p) => s.scores[p]));
      const winners = s.players.filter((p) => s.scores[p] === high);
      if (winners.length === 1) finish(s, winners[0]); else s.status = "finished";
    } else if (!scored) s.turn = nextTurn(s);
    return s;
  }
};
