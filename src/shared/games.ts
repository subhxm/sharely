export const MAX_GAME_ROOM_PLAYERS = 8;

export const GAME_IDS = [
  "ludo",
  "snakes-and-ladders",
  "chess",
  "tic-tac-toe",
  "connect-four",
  "checkers",
  "dots-and-boxes",
  "word-chain",
  "secret-word",
  "category-round"
] as const;

export type GameId = (typeof GAME_IDS)[number];
export type GameCategory = "Board" | "Strategy" | "Quick play" | "Word";
export type RoomVisibility = "public" | "private";

export const GAME_CATALOG = [
  { id: "ludo", name: "Ludo", minPlayers: 2, maxPlayers: 4, category: "Board" },
  {
    id: "snakes-and-ladders",
    name: "Snakes & Ladders",
    minPlayers: 2,
    maxPlayers: 4,
    category: "Board"
  },
  { id: "chess", name: "Chess", minPlayers: 2, maxPlayers: 2, category: "Strategy" },
  {
    id: "tic-tac-toe",
    name: "Tic-Tac-Toe",
    minPlayers: 2,
    maxPlayers: 2,
    category: "Quick play"
  },
  {
    id: "connect-four",
    name: "Connect Four",
    minPlayers: 2,
    maxPlayers: 2,
    category: "Quick play"
  },
  { id: "checkers", name: "Checkers", minPlayers: 2, maxPlayers: 2, category: "Strategy" },
  {
    id: "dots-and-boxes",
    name: "Dots and Boxes",
    minPlayers: 2,
    maxPlayers: 4,
    category: "Quick play"
  },
  {
    id: "word-chain",
    name: "Word Chain",
    minPlayers: 2,
    maxPlayers: 8,
    category: "Word"
  },
  {
    id: "secret-word",
    name: "Secret-word Guessing",
    minPlayers: 2,
    maxPlayers: 8,
    category: "Word"
  },
  {
    id: "category-round",
    name: "Category Word Round",
    minPlayers: 2,
    maxPlayers: 8,
    category: "Word"
  }
] as const satisfies readonly {
  id: GameId;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  category: GameCategory;
}[];

export function getGameDefinition(gameId: string) {
  return GAME_CATALOG.find((game) => game.id === gameId);
}

export function supportsPlayerCount(gameId: string, playerCount: number): boolean {
  const game = getGameDefinition(gameId);
  return Boolean(game && playerCount >= game.minPlayers && playerCount <= game.maxPlayers);
}
