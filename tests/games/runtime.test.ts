import { describe, expect, it } from "vitest";
import {
  applyRoomGameAction,
  createRoomGameState,
  isRoomGameStateFor,
  makePublicGameState
} from "../../src/client/games/runtime";
import { GAME_IDS } from "../../src/shared/games";

describe("room game runtime", () => {
  it("applies validated actions without mutating the previous game state", () => {
    const initial = createRoomGameState("tic-tac-toe", ["alice", "bob"]);
    const next = applyRoomGameAction("tic-tac-toe", initial, {
      playerId: "alice",
      cell: 4
    });

    expect(next).not.toBeNull();
    expect(initial.players[initial.turn]).toBe("alice");
    expect(next?.players[next.turn]).toBe("bob");
    expect(applyRoomGameAction("tic-tac-toe", initial, { playerId: "alice", cell: 12 })).toBeNull();
  });

  it("keeps the secret word out of the state shared with other players", () => {
    const state = createRoomGameState("secret-word", ["alice", "bob"], "market");
    const publicState = makePublicGameState("secret-word", state);

    if (!("secretWord" in state) || !("secretWord" in publicState)) {
      throw new Error("Secret-word state is missing its private field.");
    }
    expect(state.secretWord).toBe("market");
    expect(publicState.secretWord).toBe("");
  });

  it("recognizes the state shape for every catalog game", () => {
    for (const gameId of GAME_IDS) {
      const state = createRoomGameState(gameId, ["alice", "bob"]);
      expect(isRoomGameStateFor(gameId, state), gameId).toBe(true);
    }

    expect(
      isRoomGameStateFor("tic-tac-toe", {
        players: ["alice", "bob"],
        turn: 0,
        winner: null,
        status: "playing",
        board: [null]
      })
    ).toBe(false);
  });
});
