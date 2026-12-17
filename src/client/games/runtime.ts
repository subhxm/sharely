import {
  applyAction,
  createState,
  validateAction,
  type ActionFor,
  type GameId,
  type StateFor
} from "./index";
import { categoryWordRound, secretWordGuessing } from "./word";

export type RoomGameState = StateFor<GameId>;

export function createRoomGameState(
  gameId: GameId,
  players: string[],
  secretWord = "sharely",
  category = "Everyday things"
): RoomGameState {
  if (gameId === "secret-word") return secretWordGuessing.createState(players, { secretWord });
  if (gameId === "category-round") return categoryWordRound.createState(players, { category });
  return createState(gameId, players);
}

export function applyRoomGameAction(
  gameId: GameId,
  state: RoomGameState,
  action: unknown
): RoomGameState | null {
  if (!isRecord(action) || typeof action.playerId !== "string") return null;
  const playerId = action.playerId;

  switch (gameId) {
    case "ludo": {
      if (!isInteger(action.die) || !(action.piece === null || isInteger(action.piece)))
        return null;
      const move: ActionFor<"ludo"> = { playerId, die: action.die, piece: action.piece };
      return apply(gameId, state as StateFor<"ludo">, move);
    }
    case "snakes-and-ladders": {
      if (!isInteger(action.die)) return null;
      const move: ActionFor<"snakes-and-ladders"> = { playerId, die: action.die };
      return apply(gameId, state as StateFor<"snakes-and-ladders">, move);
    }
    case "chess": {
      if (!isSquare(action.from) || !isSquare(action.to)) return null;
      const promotion = action.promotion;
      if (
        promotion !== undefined &&
        promotion !== "queen" &&
        promotion !== "rook" &&
        promotion !== "bishop" &&
        promotion !== "knight"
      ) {
        return null;
      }
      const move: ActionFor<"chess"> = {
        playerId,
        from: action.from,
        to: action.to,
        ...(promotion ? { promotion } : {})
      };
      return apply(gameId, state as StateFor<"chess">, move);
    }
    case "tic-tac-toe": {
      if (!isInteger(action.cell)) return null;
      const move: ActionFor<"tic-tac-toe"> = { playerId, cell: action.cell };
      return apply(gameId, state as StateFor<"tic-tac-toe">, move);
    }
    case "connect-four": {
      if (!isInteger(action.column)) return null;
      const move: ActionFor<"connect-four"> = { playerId, column: action.column };
      return apply(gameId, state as StateFor<"connect-four">, move);
    }
    case "checkers": {
      if (!isSquare(action.from) || !isSquare(action.to)) return null;
      const move: ActionFor<"checkers"> = { playerId, from: action.from, to: action.to };
      return apply(gameId, state as StateFor<"checkers">, move);
    }
    case "dots-and-boxes": {
      if (!isSquare(action.from) || !isSquare(action.to)) return null;
      const move: ActionFor<"dots-and-boxes"> = { playerId, from: action.from, to: action.to };
      return apply(gameId, state as StateFor<"dots-and-boxes">, move);
    }
    case "word-chain": {
      if (typeof action.word !== "string") return null;
      const move: ActionFor<"word-chain"> = { playerId, word: action.word };
      return apply(gameId, state as StateFor<"word-chain">, move);
    }
    case "secret-word": {
      if (typeof action.guess !== "string") return null;
      const move: ActionFor<"secret-word"> = { playerId, guess: action.guess };
      return apply(gameId, state as StateFor<"secret-word">, move);
    }
    case "category-round": {
      if (typeof action.word !== "string") return null;
      const move: ActionFor<"category-round"> = { playerId, word: action.word };
      return apply(gameId, state as StateFor<"category-round">, move);
    }
  }
}

export function isRoomGameState(
  value: unknown
): value is RoomGameState & Record<string, unknown> {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value.players) &&
    value.players.length > 0 &&
    value.players.every((player) => typeof player === "string") &&
    new Set(value.players).size === value.players.length &&
    Number.isInteger(value.turn) &&
    Number(value.turn) >= 0 &&
    Number(value.turn) < value.players.length &&
    (value.winner === null ||
      (typeof value.winner === "string" && value.players.includes(value.winner))) &&
    (value.status === "playing" || value.status === "finished")
  );
}

export function isRoomGameStateFor(gameId: GameId, value: unknown): value is RoomGameState {
  if (!isRoomGameState(value)) return false;
  const state = value;

  switch (gameId) {
    case "tic-tac-toe":
      return (
        Array.isArray(state.board) &&
        state.board.length === 9 &&
        state.board.every((cell) => cell === null || isPlayer(state, cell))
      );
    case "connect-four":
      return isGrid(state.board, 6, 7, (cell) => cell === null || isPlayer(state, cell));
    case "snakes-and-ladders":
      return isPlayerRecord(state.positions, state, (position) => isInteger(position) && position >= 0 && position <= 100);
    case "ludo":
      return isPlayerRecord(state.pieces, state, (pieces) =>
        Array.isArray(pieces) &&
        pieces.length === 4 &&
        pieces.every((position) => isInteger(position) && position >= -1 && position <= 57)
      );
    case "chess":
      return (
        isGrid(state.board, 8, 8, (piece) =>
          piece === null ||
          (isRecord(piece) &&
            (piece.color === "white" || piece.color === "black") &&
            ["king", "queen", "rook", "bishop", "knight", "pawn"].includes(String(piece.kind)))
        ) &&
        isRecord(state.colors) &&
        isRecord(state.castling)
      );
    case "checkers":
      return isGrid(state.board, 8, 8, (piece) =>
        piece === null ||
        (isRecord(piece) &&
          isPlayer(state, piece.playerId) &&
          typeof piece.king === "boolean")
      );
    case "dots-and-boxes":
      return (
        Array.isArray(state.edges) &&
        state.edges.every((edge) => typeof edge === "string") &&
        isRecord(state.boxes) &&
        isRecord(state.scores)
      );
    case "word-chain":
      return (
        Array.isArray(state.words) &&
        state.words.every((word) => typeof word === "string") &&
        (state.lastLetter === null || typeof state.lastLetter === "string")
      );
    case "secret-word":
      return (
        typeof state.secretWord === "string" &&
        Array.isArray(state.guesses) &&
        state.guesses.every(
          (guess) =>
            isRecord(guess) &&
            isPlayer(state, guess.playerId) &&
            typeof guess.word === "string"
        )
      );
    case "category-round":
      return (
        typeof state.category === "string" &&
        Array.isArray(state.entries) &&
        state.entries.every(
          (entry) =>
            isRecord(entry) &&
            isPlayer(state, entry.playerId) &&
            typeof entry.word === "string"
        )
      );
  }
}

export function makePublicGameState(gameId: GameId, state: RoomGameState): RoomGameState {
  if (gameId !== "secret-word") return state;
  return { ...(state as StateFor<"secret-word">), secretWord: "" };
}

function apply<K extends GameId>(
  gameId: K,
  state: StateFor<K>,
  action: ActionFor<K>
): RoomGameState | null {
  if (!validateAction(gameId, state, action)) return null;
  return applyAction(gameId, state, action);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPlayer(state: Record<string, unknown>, value: unknown): value is string {
  return typeof value === "string" && Array.isArray(state.players) && state.players.includes(value);
}

function isPlayerRecord(
  value: unknown,
  state: Record<string, unknown>,
  isValue: (value: unknown) => boolean
): boolean {
  return (
    isRecord(value) &&
    Array.isArray(state.players) &&
    state.players.every((player) => typeof player === "string" && isValue(value[player]))
  );
}

function isGrid(
  value: unknown,
  rows: number,
  columns: number,
  isCell: (value: unknown) => boolean
): boolean {
  return (
    Array.isArray(value) &&
    value.length === rows &&
    value.every(
      (row) => Array.isArray(row) && row.length === columns && row.every(isCell)
    )
  );
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isSquare(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(isInteger);
}
