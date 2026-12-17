import { clone, nextTurn, playing, validPlayers, type BaseState, type GameDefinition, type PlayerId } from "./types";

/** A null piece is a pass, legal only when this die leaves no piece able to move. */
export interface LudoAction { playerId: PlayerId; die: number; piece: number | null }
export interface LudoState extends BaseState {
  pieces: Record<PlayerId, number[]>;
  startOffsets: number[];
}

export const ludo: GameDefinition<LudoState, LudoAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 4)) throw new Error("Ludo requires 2-4 distinct players");
    return { players: [...players], turn: 0, winner: null, status: "playing", pieces: Object.fromEntries(players.map((p) => [p, [-1, -1, -1, -1]])), startOffsets: players.map((_, i) => i * 13) };
  },
  validate(s, a) {
    if (!a || !playing(s, a.playerId) || !Number.isInteger(a.die) || a.die < 1 || a.die > 6) return false;
    if (a.piece === null) return !s.pieces[a.playerId].some((progress) => progress === -1 ? a.die === 6 : progress >= 0 && progress < 57 && progress + a.die <= 57);
    const index = a.piece;
    if (!Number.isInteger(index) || index! < 0 || index! > 3) return false;
    const progress = s.pieces[a.playerId][index!];
    return (progress === -1 ? a.die === 6 : progress + a.die <= 57);
  },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid Ludo move");
    const s = clone(state);
    if (action.piece === null) { if (action.die !== 6) s.turn = nextTurn(s); return s; }
    const playerIndex = s.turn, pieceIndex = action.piece!;
    const previous = s.pieces[action.playerId][pieceIndex];
    const progress = previous === -1 ? 0 : previous + action.die;
    s.pieces[action.playerId][pieceIndex] = progress;
    if (progress === 57 && s.pieces[action.playerId].every((p) => p >= 57)) {
      s.winner = action.playerId; s.status = "finished"; return s;
    }
    if (progress < 52) {
      const square = (s.startOffsets[playerIndex] + progress) % 52;
      if (progress !== 0 && !s.startOffsets.includes(square)) {
        for (const opponent of s.players.filter((p) => p !== action.playerId)) {
          s.pieces[opponent] = s.pieces[opponent].map((p) => p >= 0 && p < 52 && (s.startOffsets[s.players.indexOf(opponent)] + p) % 52 === square ? -1 : p);
        }
      }
    }
    if (action.die !== 6) s.turn = nextTurn(s);
    return s;
  }
};

export interface SnakesState extends BaseState { positions: Record<PlayerId, number>; }
export interface SnakesAction { playerId: PlayerId; die: number }
const snakes: Record<number, number> = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
const ladders: Record<number, number> = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
export const snakesAndLadders: GameDefinition<SnakesState, SnakesAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 4)) throw new Error("Snakes & Ladders requires 2-4 distinct players");
    return { players: [...players], turn: 0, winner: null, status: "playing", positions: Object.fromEntries(players.map((p) => [p, 0])) };
  },
  validate(s, a) { return !!a && playing(s, a.playerId) && Number.isInteger(a.die) && a.die >= 1 && a.die <= 6; },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid Snakes & Ladders move");
    const s = clone(state), next = s.positions[action.playerId] + action.die;
    s.positions[action.playerId] = next > 100 ? s.positions[action.playerId] : (snakes[next] ?? ladders[next] ?? next);
    if (s.positions[action.playerId] === 100) { s.winner = action.playerId; s.status = "finished"; }
    else s.turn = nextTurn(s);
    return s;
  }
};
