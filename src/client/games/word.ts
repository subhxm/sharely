import { clone, finish, nextTurn, playing, validPlayers, type BaseState, type GameDefinition, type PlayerId } from "./types";

const wordForm = (word: unknown): word is string => typeof word === "string" && /^[a-z]+$/i.test(word.trim());
const normalized = (word: string) => word.trim().toLocaleLowerCase("en-US");

export interface WordChainState extends BaseState { words: string[]; lastLetter: string | null }
export interface WordAction { playerId: PlayerId; word: string }
export const wordChain: GameDefinition<WordChainState, WordAction> = {
  createState(players) {
    if (!validPlayers(players, 2, 8)) throw new Error("Word Chain requires 2-8 distinct players");
    return { players: [...players], turn: 0, winner: null, status: "playing", words: [], lastLetter: null };
  },
  validate(s, a) {
    if (!a || !playing(s, a.playerId) || !wordForm(a.word)) return false;
    const word = normalized(a.word);
    return word.length > 0 && !s.words.includes(word) && (s.lastLetter === null || word[0] === s.lastLetter);
  },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid Word Chain word");
    const s = clone(state), word = normalized(action.word);
    s.words.push(word); s.lastLetter = word[word.length - 1]; s.turn = nextTurn(s);
    return s;
  }
};

export interface SecretOptions { secretWord: string }
export interface SecretState extends BaseState { secretWord: string; guesses: { playerId: PlayerId; word: string }[] }
export interface SecretAction { playerId: PlayerId; guess: string }
export const secretWordGuessing: GameDefinition<SecretState, SecretAction, SecretOptions> = {
  createState(players, options) {
    if (!validPlayers(players, 2, 8)) throw new Error("Secret-word Guessing requires 2-8 distinct players");
    if (!options || !wordForm(options.secretWord)) throw new Error("Provide an alphabetic secretWord");
    return { players: [...players], turn: 0, winner: null, status: "playing", secretWord: normalized(options.secretWord), guesses: [] };
  },
  validate(s, a) { return !!a && playing(s, a.playerId) && wordForm(a.guess); },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid secret-word guess");
    const s = clone(state), word = normalized(action.guess);
    s.guesses.push({ playerId: action.playerId, word });
    if (word === s.secretWord) finish(s, action.playerId);
    else s.turn = nextTurn(s);
    return s;
  }
};

export interface CategoryOptions { category: string }
export interface CategoryState extends BaseState { category: string; entries: { playerId: PlayerId; word: string }[] }
export interface CategoryAction { playerId: PlayerId; word: string }
export const categoryWordRound: GameDefinition<CategoryState, CategoryAction, CategoryOptions> = {
  createState(players, options) {
    if (!validPlayers(players, 2, 8)) throw new Error("Category Word Round requires 2-8 distinct players");
    const category = options?.category?.trim();
    if (!category) throw new Error("Provide a category");
    return { players: [...players], turn: 0, winner: null, status: "playing", category, entries: [] };
  },
  validate(s, a) { return !!a && playing(s, a.playerId) && wordForm(a.word) && !s.entries.some((e) => normalized(e.word) === normalized(a.word)); },
  apply(state, action) {
    if (!this.validate(state, action)) throw new Error("Invalid Category Word Round entry");
    const s = clone(state);
    s.entries.push({ playerId: action.playerId, word: normalized(action.word) });
    if (s.entries.length === s.players.length) s.status = "finished";
    else s.turn = nextTurn(s);
    return s;
  }
};
