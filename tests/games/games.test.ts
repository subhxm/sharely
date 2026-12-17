import { describe, expect, it } from "vitest";
import {
  applyAction, createState, validateAction, type ChessState, type CheckersState,
  type DotsState, type GameId, type PlayerId
} from "../../src/client/games";

describe("deterministic game rules API", () => {
  it("exposes exactly the ten first-release games and creates their initial states", () => {
    const ids: GameId[] = ["ludo", "snakes-and-ladders", "chess", "tic-tac-toe", "connect-four", "checkers", "dots-and-boxes", "word-chain", "secret-word", "category-round"];
    expect(ids).toHaveLength(10);
    expect(createState("ludo", ["a", "b"]).turn).toBe(0);
    expect(createState("snakes-and-ladders", ["a", "b"]).turn).toBe(0);
    expect(createState("chess", ["a", "b"]).board[7][4]).toEqual({ color: "white", kind: "king" });
    expect(createState("tic-tac-toe", ["a", "b"]).board).toHaveLength(9);
    expect(createState("connect-four", ["a", "b"]).board).toHaveLength(6);
    expect(createState("checkers", ["a", "b"]).board.flat().filter(Boolean)).toHaveLength(24);
    expect(createState("dots-and-boxes", ["a", "b"]).width).toBe(3);
    expect(createState("word-chain", ["a", "b"]).words).toEqual([]);
    expect(createState("secret-word", ["a", "b"], { secretWord: "tiger" }).secretWord).toBe("tiger");
    expect(createState("category-round", ["a", "b"], { category: "Birds" }).category).toBe("Birds");
  });

  it("rejects invalid player counts and duplicate ids", () => {
    expect(() => createState("chess", ["one"])).toThrow();
    expect(() => createState("ludo", ["same", "same"])).toThrow();
    expect(() => createState("secret-word", ["a", "b"])).toThrow();
  });

  it("applies Tic-Tac-Toe turns, rejects occupied/out-of-turn cells, and detects a win", () => {
    let s = createState("tic-tac-toe", ["x", "o"]);
    s = applyAction("tic-tac-toe", s, { playerId: "x", cell: 0 });
    expect(validateAction("tic-tac-toe", s, { playerId: "x", cell: 1 })).toBe(false);
    expect(validateAction("tic-tac-toe", s, { playerId: "o", cell: 0 })).toBe(false);
    s = applyAction("tic-tac-toe", s, { playerId: "o", cell: 3 });
    s = applyAction("tic-tac-toe", s, { playerId: "x", cell: 1 });
    s = applyAction("tic-tac-toe", s, { playerId: "o", cell: 4 });
    s = applyAction("tic-tac-toe", s, { playerId: "x", cell: 2 });
    expect(s.winner).toBe("x");
    expect(() => applyAction("tic-tac-toe", s, { playerId: "o", cell: 5 })).toThrow();
  });

  it("plays Connect Four gravity, rejects full columns, and recognizes a four-in-a-row", () => {
    let s = createState("connect-four", ["a", "b"]);
    expect(validateAction("connect-four", s, { playerId: "b", column: 0 })).toBe(false);
    for (const [playerId, column] of [["a", 0], ["b", 6], ["a", 1], ["b", 6], ["a", 2], ["b", 5], ["a", 3]] as const) {
      s = applyAction("connect-four", s, { playerId, column });
    }
    expect(s.board[5].slice(0, 4)).toEqual(["a", "a", "a", "a"]);
    expect(s.winner).toBe("a");
    expect(validateAction("connect-four", s, { playerId: "b", column: 0 })).toBe(false);
  });

  it("requires a six to leave Ludo home, grants the six turn, captures, and advances normally", () => {
    let s = createState("ludo", ["red", "blue"]);
    expect(validateAction("ludo", s, { playerId: "blue", die: 6, piece: 0 })).toBe(false);
    expect(validateAction("ludo", s, { playerId: "red", die: 5, piece: 0 })).toBe(false);
    expect(validateAction("ludo", s, { playerId: "red", die: 6, piece: null })).toBe(false);
    expect(validateAction("ludo", s, { playerId: "red", die: 1, piece: null })).toBe(true);
    s = applyAction("ludo", s, { playerId: "red", die: 1, piece: null });
    expect(s.turn).toBe(1);
    s = createState("ludo", ["red", "blue"]);
    s = applyAction("ludo", s, { playerId: "red", die: 6, piece: 0 });
    expect(s.pieces.red[0]).toBe(0);
    expect(s.turn).toBe(0);
    s = applyAction("ludo", s, { playerId: "red", die: 1, piece: 0 });
    expect(s.turn).toBe(1);
    expect(validateAction("ludo", s, { playerId: "red", die: 1, piece: 1 })).toBe(false);
  });

  it("uses exact finish in Snakes & Ladders, follows snakes/ladders, and changes turn", () => {
    let s = createState("snakes-and-ladders", ["a", "b"]);
    expect(validateAction("snakes-and-ladders", s, { playerId: "b", die: 1 })).toBe(false);
    expect(validateAction("snakes-and-ladders", s, { playerId: "a", die: 0 })).toBe(false);
    s.positions.a = 15;
    s = applyAction("snakes-and-ladders", s, { playerId: "a", die: 1 });
    expect(s.positions.a).toBe(6);
    expect(s.turn).toBe(1);
    s.positions.b = 97;
    s = applyAction("snakes-and-ladders", s, { playerId: "b", die: 6 });
    expect(s.positions.b).toBe(97);
  });

  it("enforces Chess legal moves and detects checkmate", () => {
    let s = createState("chess", ["white", "black"]);
    expect(validateAction("chess", s, { playerId: "black", from: [1, 4], to: [3, 4] })).toBe(false);
    expect(validateAction("chess", s, { playerId: "white", from: [7, 4], to: [5, 4] })).toBe(false);
    expect(validateAction("chess", s, { playerId: "white", from: [6, 4], to: [4, 4] })).toBe(true);
    const play = (playerId: PlayerId, from: [number, number], to: [number, number]) => { s = applyAction("chess", s, { playerId, from, to }); };
    play("white", [6, 5], [5, 5]); // f3
    play("black", [1, 4], [3, 4]); // e5
    play("white", [6, 6], [4, 6]); // g4
    play("black", [0, 3], [4, 7]); // Qh4#
    expect(s.winner).toBe("black");
    expect(s.status).toBe("finished");
    expect(validateAction("chess", s, { playerId: "white", from: [6, 4], to: [4, 4] })).toBe(false);
  });

  it("requires a Chess promotion choice when promoting and applies that piece", () => {
    const s = createState("chess", ["w", "b"]) as ChessState;
    s.board = Array.from({ length: 8 }, () => Array(8).fill(null));
    s.board[7][7] = { color: "white", kind: "king" };
    s.board[0][7] = { color: "black", kind: "king" };
    s.board[1][0] = { color: "white", kind: "pawn" };
    s.castling = { white: { kingSide: false, queenSide: false }, black: { kingSide: false, queenSide: false } };
    expect(validateAction("chess", s, { playerId: "w", from: [1, 0], to: [0, 0] })).toBe(false);
    const result = applyAction("chess", s, { playerId: "w", from: [1, 0], to: [0, 0], promotion: "knight" });
    expect(result.board[0][0]).toEqual({ color: "white", kind: "knight" });
  });

  it("recognizes Chess stalemate without awarding a winner", () => {
    let s = createState("chess", ["w", "b"]) as ChessState;
    s.board = Array.from({ length: 8 }, () => Array(8).fill(null));
    s.board[0][0] = { color: "black", kind: "king" };
    s.board[2][2] = { color: "white", kind: "king" };
    s.board[2][1] = { color: "white", kind: "queen" };
    s.castling = { white: { kingSide: false, queenSide: false }, black: { kingSide: false, queenSide: false } };
    s = applyAction("chess", s, { playerId: "w", from: [2, 1], to: [1, 2] });
    expect(s.status).toBe("finished");
    expect(s.winner).toBeNull();
  });

  it("enforces Checkers mandatory captures and chains a multi-jump", () => {
    const s = createState("checkers", ["red", "black"]) as CheckersState;
    s.board = Array.from({ length: 8 }, () => Array(8).fill(null));
    s.board[6][1] = { playerId: "red", king: false };
    s.board[5][2] = { playerId: "black", king: false };
    s.board[3][4] = { playerId: "black", king: false };
    expect(validateAction("checkers", s, { playerId: "black", from: [5, 2], to: [4, 1] })).toBe(false);
    expect(validateAction("checkers", s, { playerId: "red", from: [6, 1], to: [5, 2] })).toBe(false);
    let next = applyAction("checkers", s, { playerId: "red", from: [6, 1], to: [4, 3] });
    expect(next.turn).toBe(0);
    expect(next.forcedPiece).toEqual([4, 3]);
    next = applyAction("checkers", next, { playerId: "red", from: [4, 3], to: [2, 5] });
    expect(next.turn).toBe(1);
    expect(next.board[3][4]).toBeNull();
  });

  it("scores Dots and Boxes and grants another move for completing a box", () => {
    let s = createState("dots-and-boxes", ["a", "b"]) as DotsState;
    expect(validateAction("dots-and-boxes", s, { playerId: "b", from: [0, 0], to: [0, 1] })).toBe(false);
    const edges: Array<[[number, number], [number, number]]> = [
      [[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0], [1, 0]]
    ];
    for (const [from, to] of edges) s = applyAction("dots-and-boxes", s, { playerId: s.players[s.turn], from, to });
    expect(s.turn).toBe(1);
    s = applyAction("dots-and-boxes", s, { playerId: "b", from: [0, 1], to: [1, 1] });
    expect(s.scores.b).toBe(1);
    expect(s.turn).toBe(1);
    expect(validateAction("dots-and-boxes", s, { playerId: "b", from: [0, 1], to: [1, 1] })).toBe(false);
  });

  it("enforces Word Chain order, last-letter matching, and unique words", () => {
    let s = createState("word-chain", ["a", "b"]);
    expect(validateAction("word-chain", s, { playerId: "b", word: "apple" })).toBe(false);
    s = applyAction("word-chain", s, { playerId: "a", word: "Apple" });
    expect(s.lastLetter).toBe("e");
    expect(validateAction("word-chain", s, { playerId: "b", word: "pear" })).toBe(false);
    s = applyAction("word-chain", s, { playerId: "b", word: "eagle" });
    expect(validateAction("word-chain", s, { playerId: "a", word: "APPLE" })).toBe(false);
    expect(s.turn).toBe(0);
  });

  it("keeps Secret-word Guessing and Category Word Round deterministic and turn-based", () => {
    let secret = createState("secret-word", ["a", "b"], { secretWord: "Moon" });
    expect(validateAction("secret-word", secret, { playerId: "b", guess: "moon" })).toBe(false);
    secret = applyAction("secret-word", secret, { playerId: "a", guess: "star" });
    expect(secret.turn).toBe(1);
    secret = applyAction("secret-word", secret, { playerId: "b", guess: "MOON" });
    expect(secret.winner).toBe("b");
    let category = createState("category-round", ["a", "b"], { category: "Fruit" });
    expect(validateAction("category-round", category, { playerId: "b", word: "pear" })).toBe(false);
    category = applyAction("category-round", category, { playerId: "a", word: "plum" });
    expect(category.status).toBe("playing");
    category = applyAction("category-round", category, { playerId: "b", word: "pear" });
    expect(category.status).toBe("finished");
    expect(validateAction("category-round", category, { playerId: "a", word: "apple" })).toBe(false);
  });
});
