import { clone, finish, nextTurn, playing, validPlayers, type BaseState, type GameDefinition, type PlayerId } from "./types";

export interface MarkState extends BaseState {
  board: (PlayerId | null)[];
}
export interface MarkAction { playerId: PlayerId; cell: number }
export interface ConnectAction { playerId: PlayerId; column: number }

const lines3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export const ticTacToe: GameDefinition<MarkState, MarkAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 2)) throw new Error("Tic-Tac-Toe requires two distinct players");
    return { players: [...players], turn: 0, winner: null, status: "playing", board: Array(9).fill(null) };
  },
  validate(s, a) {
    return !!a && playing(s, a.playerId) && Number.isInteger(a.cell) && a.cell >= 0 && a.cell < 9 && s.board[a.cell] === null;
  },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid Tic-Tac-Toe move");
    const s = clone(state);
    s.board[action.cell] = action.playerId;
    if (lines3.some((line) => line.every((cell) => s.board[cell] === action.playerId))) finish(s, action.playerId);
    else if (s.board.every((cell) => cell !== null)) s.status = "finished";
    else s.turn = nextTurn(s);
    return s;
  }
};

export interface ConnectState extends BaseState {
  board: (PlayerId | null)[][];
  rows: number;
  columns: number;
}
export const connectFour: GameDefinition<ConnectState, ConnectAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 2)) throw new Error("Connect Four requires two distinct players");
    return { players: [...players], turn: 0, winner: null, status: "playing", board: Array.from({ length: 6 }, () => Array(7).fill(null)), rows: 6, columns: 7 };
  },
  validate(s, a) {
    return !!a && playing(s, a.playerId) && Number.isInteger(a.column) && a.column >= 0 && a.column < s.columns && s.board[0][a.column] === null;
  },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid Connect Four move");
    const s = clone(state);
    let row = s.rows - 1;
    while (row >= 0 && s.board[row][action.column] !== null) row--;
    s.board[row][action.column] = action.playerId;
    const directions = [[0, 1], [1, 0], [1, 1], [1, -1]];
    const wins = directions.some(([dr, dc]) => {
      let total = 1;
      for (const sign of [-1, 1]) {
        let r = row + dr * sign, c = action.column + dc * sign;
        while (r >= 0 && r < s.rows && c >= 0 && c < s.columns && s.board[r][c] === action.playerId) { total++; r += dr * sign; c += dc * sign; }
      }
      return total >= 4;
    });
    if (wins) finish(s, action.playerId);
    else if (s.board[0].every((cell) => cell !== null)) s.status = "finished";
    else s.turn = nextTurn(s);
    return s;
  }
};
