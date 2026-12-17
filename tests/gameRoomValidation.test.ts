import { describe, expect, it } from "vitest";
import { supportsPlayerCount } from "../src/shared/games";
import { createGameRoomSchema } from "../src/shared/validation";

describe("game room settings", () => {
  it("accepts supported rooms with public or private visibility", () => {
    expect(
      createGameRoomSchema.safeParse({
        gameId: "ludo",
        visibility: "public",
        maxPlayers: 4
      }).success
    ).toBe(true);
    expect(
      createGameRoomSchema.safeParse({
        gameId: "chess",
        visibility: "private",
        maxPlayers: 2
      }).success
    ).toBe(true);
  });

  it("rejects unknown games and capacities outside the platform ceiling", () => {
    expect(
      createGameRoomSchema.safeParse({
        gameId: "mahjong",
        visibility: "public",
        maxPlayers: 4
      }).success
    ).toBe(false);
    expect(
      createGameRoomSchema.safeParse({
        gameId: "snakes-and-ladders",
        visibility: "public",
        maxPlayers: 10
      }).success
    ).toBe(false);
  });

  it("enforces each game's own seat range", () => {
    expect(supportsPlayerCount("ludo", 4)).toBe(true);
    expect(supportsPlayerCount("ludo", 5)).toBe(false);
    expect(supportsPlayerCount("chess", 3)).toBe(false);
    expect(supportsPlayerCount("word-chain", 8)).toBe(true);
    expect(supportsPlayerCount("snakes-and-ladders", 5)).toBe(false);
    expect(supportsPlayerCount("not-a-game", 4)).toBe(false);
  });
});
