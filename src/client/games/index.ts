import { chess, type ChessAction, type ChessState } from "./chess";
import { checkers, dotsAndBoxes, type CheckersAction, type CheckersState, type DotsAction, type DotsState } from "./board";
import { ludo, snakesAndLadders, type LudoAction, type LudoState, type SnakesAction, type SnakesState } from "./race";
import { connectFour, ticTacToe, type ConnectAction, type ConnectState, type MarkAction, type MarkState } from "./simple";
import { categoryWordRound, secretWordGuessing, wordChain, type CategoryAction, type CategoryOptions, type CategoryState, type SecretAction, type SecretOptions, type SecretState, type WordAction, type WordChainState } from "./word";
import type { GameDefinition, PlayerId } from "./types";
import type { GameId as CatalogGameId } from "../../shared/games";

export * from "./types";
export * from "./chess";
export * from "./board";
export * from "./race";
export * from "./simple";
export * from "./word";

export type GameId = CatalogGameId;
export interface GameSpecs {
  ludo: { state: LudoState; action: LudoAction; options: undefined };
  "snakes-and-ladders": { state: SnakesState; action: SnakesAction; options: undefined };
  chess: { state: ChessState; action: ChessAction; options: undefined };
  "tic-tac-toe": { state: MarkState; action: MarkAction; options: undefined };
  "connect-four": { state: ConnectState; action: ConnectAction; options: undefined };
  checkers: { state: CheckersState; action: CheckersAction; options: undefined };
  "dots-and-boxes": { state: DotsState; action: DotsAction; options: undefined };
  "word-chain": { state: WordChainState; action: WordAction; options: undefined };
  "secret-word": { state: SecretState; action: SecretAction; options: SecretOptions };
  "category-round": { state: CategoryState; action: CategoryAction; options: CategoryOptions };
}
export type StateFor<K extends GameId> = GameSpecs[K]["state"];
export type ActionFor<K extends GameId> = GameSpecs[K]["action"];
export type OptionsFor<K extends GameId> = GameSpecs[K]["options"];

export const gameRegistry: { [K in GameId]: GameDefinition<StateFor<K>, ActionFor<K>, OptionsFor<K>> } = {
  ludo, "snakes-and-ladders": snakesAndLadders, chess, "tic-tac-toe": ticTacToe,
  "connect-four": connectFour, checkers, "dots-and-boxes": dotsAndBoxes,
  "word-chain": wordChain, "secret-word": secretWordGuessing, "category-round": categoryWordRound
};

export function createState<K extends GameId>(gameId: K, players: PlayerId[], options: OptionsFor<K> = undefined as OptionsFor<K>): StateFor<K> {
  const definition = gameRegistry[gameId] as GameDefinition<StateFor<K>, ActionFor<K>, OptionsFor<K>>;
  return definition.createState(players, options);
}

export function validateAction<K extends GameId>(gameId: K, state: StateFor<K>, action: ActionFor<K>): boolean {
  const definition = gameRegistry[gameId] as GameDefinition<StateFor<K>, ActionFor<K>, OptionsFor<K>>;
  return definition.validate(state, action);
}

export function applyAction<K extends GameId>(gameId: K, state: StateFor<K>, action: ActionFor<K>): StateFor<K> {
  const definition = gameRegistry[gameId] as GameDefinition<StateFor<K>, ActionFor<K>, OptionsFor<K>>;
  return definition.apply(state, action);
}
