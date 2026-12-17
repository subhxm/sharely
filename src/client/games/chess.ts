import { clone, finish, nextTurn, playing, validPlayers, type BaseState, type GameDefinition, type PlayerId } from "./types";

export type ChessColor = "white" | "black";
export type ChessKind = "king" | "queen" | "rook" | "bishop" | "knight" | "pawn";
export interface ChessPiece { color: ChessColor; kind: ChessKind }
/** Board coordinates are [row, column]; a pawn reaching the final rank must name its promotion. */
export type Square = [number, number];
export interface ChessAction { playerId: PlayerId; from: Square; to: Square; promotion?: "queen" | "rook" | "bishop" | "knight" }
export interface ChessState extends BaseState {
  board: (ChessPiece | null)[][];
  colors: Record<PlayerId, ChessColor>;
  castling: Record<ChessColor, { kingSide: boolean; queenSide: boolean }>;
  enPassant: Square | null;
  halfMove: number;
}

function initialBoard(): (ChessPiece | null)[][] {
  const row: ChessKind[] = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];
  return [
    row.map((kind) => ({ color: "black" as const, kind })),
    Array.from({ length: 8 }, () => ({ color: "black" as const, kind: "pawn" as const })),
    ...Array.from({ length: 4 }, () => Array(8).fill(null)),
    Array.from({ length: 8 }, () => ({ color: "white" as const, kind: "pawn" as const })),
    row.map((kind) => ({ color: "white" as const, kind }))
  ];
}
const inside = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const opposite = (color: ChessColor): ChessColor => color === "white" ? "black" : "white";

function attacked(board: ChessState["board"], r: number, c: number, by: ChessColor): boolean {
  const pawnRow = r + (by === "white" ? 1 : -1);
  for (const dc of [-1, 1]) if (inside(pawnRow, c + dc) && board[pawnRow][c + dc]?.color === by && board[pawnRow][c + dc]?.kind === "pawn") return true;
  for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    const p = inside(r + dr, c + dc) ? board[r + dr][c + dc] : null;
    if (p?.color === by && p.kind === "knight") return true;
  }
  for (const [dr, dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
    let rr = r + dr, cc = c + dc, distance = 1;
    while (inside(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.color === by && (p.kind === "king" && distance === 1 ||
          (dr === 0 || dc === 0 ? p.kind === "rook" || p.kind === "queen" : p.kind === "bishop" || p.kind === "queen"))) return true;
        break;
      }
      rr += dr; cc += dc; distance++;
    }
  }
  return false;
}

function inCheck(state: ChessState, color: ChessColor): boolean {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = state.board[r][c];
    if (p?.color === color && p.kind === "king") return attacked(state.board, r, c, opposite(color));
  }
  return true;
}

function pseudo(state: ChessState, r: number, c: number): Square[] {
  const piece = state.board[r][c];
  if (!piece) return [];
  const out: Square[] = [], color = piece.color;
  const add = (rr: number, cc: number) => {
    if (inside(rr, cc) && state.board[rr][cc]?.color !== color && state.board[rr][cc]?.kind !== "king") out.push([rr, cc]);
  };
  if (piece.kind === "pawn") {
    const dir = color === "white" ? -1 : 1, start = color === "white" ? 6 : 1;
    if (inside(r + dir, c) && !state.board[r + dir][c]) {
      out.push([r + dir, c]);
      if (r === start && !state.board[r + 2 * dir][c]) out.push([r + 2 * dir, c]);
    }
    for (const dc of [-1, 1]) {
      const rr = r + dir, cc = c + dc;
      if (inside(rr, cc) && (state.board[rr][cc]?.color === opposite(color) && state.board[rr][cc]?.kind !== "king" || (state.enPassant?.[0] === rr && state.enPassant[1] === cc))) out.push([rr, cc]);
    }
  } else if (piece.kind === "knight") {
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) add(r + dr, c + dc);
  } else {
    const directions = piece.kind === "king" ? [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]
      : piece.kind === "rook" ? [[-1,0],[0,-1],[0,1],[1,0]]
      : piece.kind === "bishop" ? [[-1,-1],[-1,1],[1,-1],[1,1]]
      : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
    for (const [dr, dc] of directions) {
      let rr = r + dr, cc = c + dc;
      while (inside(rr, cc)) {
        if (state.board[rr][cc]?.color === color) break;
        out.push([rr, cc]);
        if (state.board[rr][cc]) break;
        if (piece.kind === "king") break;
        rr += dr; cc += dc;
      }
    }
    if (piece.kind === "king" && r === (color === "white" ? 7 : 0) && c === 4 && !inCheck(state, color)) {
      const rights = state.castling[color];
      if (rights.kingSide && !state.board[r][5] && !state.board[r][6] && state.board[r][7]?.kind === "rook" &&
        !attacked(state.board, r, 5, opposite(color)) && !attacked(state.board, r, 6, opposite(color))) out.push([r, 6]);
      if (rights.queenSide && !state.board[r][1] && !state.board[r][2] && !state.board[r][3] && state.board[r][0]?.kind === "rook" &&
        !attacked(state.board, r, 3, opposite(color)) && !attacked(state.board, r, 2, opposite(color))) out.push([r, 2]);
    }
  }
  return out;
}

function execute(state: ChessState, move: ChessAction): ChessState {
  const s = clone(state), [[fr, fc], [tr, tc]] = [move.from, move.to];
  const piece = s.board[fr][fc]!;
  const target = s.board[tr][tc];
  s.board[fr][fc] = null;
  if (piece.kind === "pawn" && tc !== fc && !target) s.board[fr][tc] = null;
  if (piece.kind === "king" && Math.abs(tc - fc) === 2) {
    const rookFrom = tc === 6 ? 7 : 0, rookTo = tc === 6 ? 5 : 3;
    s.board[tr][rookTo] = s.board[tr][rookFrom]; s.board[tr][rookFrom] = null;
  }
  s.board[tr][tc] = { ...piece, kind: piece.kind === "pawn" && (tr === 0 || tr === 7) ? (move.promotion ?? "queen") : piece.kind };
  if (piece.kind === "king") s.castling[piece.color] = { kingSide: false, queenSide: false };
  if (piece.kind === "rook" && fr === (piece.color === "white" ? 7 : 0)) {
    if (fc === 0) s.castling[piece.color].queenSide = false;
    if (fc === 7) s.castling[piece.color].kingSide = false;
  }
  if (target?.kind === "rook" && tr === (target.color === "white" ? 7 : 0)) {
    if (tc === 0) s.castling[target.color].queenSide = false;
    if (tc === 7) s.castling[target.color].kingSide = false;
  }
  s.enPassant = piece.kind === "pawn" && Math.abs(tr - fr) === 2 ? [(tr + fr) / 2, fc] : null;
  s.halfMove = piece.kind === "pawn" || target ? 0 : s.halfMove + 1;
  s.turn = nextTurn(s);
  return s;
}

function legalMoves(state: ChessState, playerId: PlayerId): ChessAction[] {
  const color = state.colors[playerId], moves: ChessAction[] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const piece = state.board[r][c];
    if (piece?.color !== color) continue;
    for (const [tr, tc] of pseudo(state, r, c)) {
      const promotions = piece.kind === "pawn" && (tr === 0 || tr === 7) ? ["queen", "rook", "bishop", "knight"] as const : [undefined];
      for (const promotion of promotions) {
        const action: ChessAction = { playerId, from: [r, c], to: [tr, tc], ...(promotion ? { promotion } : {}) };
        const result = execute(state, action);
        if (!inCheck(result, color)) moves.push(action);
      }
    }
  }
  return moves;
}

export const chess: GameDefinition<ChessState, ChessAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 2)) throw new Error("Chess requires two distinct players");
    return { players: [...players], turn: 0, winner: null, status: "playing", board: initialBoard(), colors: { [players[0]]: "white", [players[1]]: "black" }, castling: { white: { kingSide: true, queenSide: true }, black: { kingSide: true, queenSide: true } }, enPassant: null, halfMove: 0 };
  },
  validate(s, a) {
    return !!a && playing(s, a.playerId) && Array.isArray(a.from) && Array.isArray(a.to) &&
      a.from.length === 2 && a.to.length === 2 && [...a.from, ...a.to].every(Number.isInteger) &&
      a.from.every((n) => n >= 0 && n < 8) && a.to.every((n) => n >= 0 && n < 8) &&
      legalMoves(s, a.playerId).some((m) => m.from[0] === a.from[0] && m.from[1] === a.from[1] && m.to[0] === a.to[0] && m.to[1] === a.to[1] && m.promotion === a.promotion);
  },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Illegal Chess move");
    const s = execute(state, action), current = s.players[s.turn], moves = legalMoves(s, current);
    if (moves.length === 0) {
      if (inCheck(s, s.colors[current])) finish(s, action.playerId);
      else s.status = "finished";
    }
    return s;
  }
};
