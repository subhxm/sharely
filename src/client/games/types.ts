export type PlayerId = string;
export type PlayerCount<N extends number = number> = readonly [PlayerId, ...PlayerId[]] & { readonly length: N };

export interface BaseState {
  players: PlayerId[];
  turn: number;
  winner: PlayerId | null;
  status: "playing" | "finished";
}

export interface GameDefinition<S extends BaseState, A, O = undefined> {
  createState(players: PlayerId[], options?: O): S;
  validate(state: S, action: A): boolean;
  apply(state: S, action: A): S;
}

export function validPlayers(players: PlayerId[], min: number, max: number): boolean {
  return players.length >= min && players.length <= max &&
    players.every((player) => typeof player === "string" && player.trim().length > 0) &&
    new Set(players).size === players.length;
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export function nextTurn(state: BaseState): number {
  return (state.turn + 1) % state.players.length;
}

export function playing(state: BaseState, playerId: PlayerId): boolean {
  return state.status === "playing" && state.winner === null && state.players[state.turn] === playerId;
}

export function finish(state: BaseState, winner: PlayerId): void {
  state.winner = winner;
  state.status = "finished";
}
