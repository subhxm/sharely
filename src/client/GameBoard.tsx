import { useState } from "react";
import type { GameId } from "../shared/games";
import type {
  ChessState,
  CheckersState,
  ConnectState,
  DotsState,
  LudoState,
  MarkState,
  SnakesState,
  WordChainState
} from "./games";
import type { RoomGameState } from "./games/runtime";

const chessGlyph: Record<string, string> = {
  "white-king": "♔",
  "white-queen": "♕",
  "white-rook": "♖",
  "white-bishop": "♗",
  "white-knight": "♘",
  "white-pawn": "♙",
  "black-king": "♚",
  "black-queen": "♛",
  "black-rook": "♜",
  "black-bishop": "♝",
  "black-knight": "♞",
  "black-pawn": "♟"
};

export function GameBoard({
  gameId,
  state,
  playerId,
  onAction
}: {
  gameId: GameId;
  state: RoomGameState;
  playerId: string;
  onAction(action: unknown): void;
}) {
  const [word, setWord] = useState("");
  const [die, setDie] = useState<number | null>(null);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const isMyTurn = state.players[state.turn] === playerId;
  const playerNumber = state.players.indexOf(playerId) + 1;
  const title =
    state.status === "finished"
      ? state.winner
        ? state.winner === playerId
          ? "You won"
          : `Player ${state.players.indexOf(state.winner) + 1} won`
        : "Round finished"
      : isMyTurn
        ? "Your turn"
        : `Player ${state.turn + 1}'s turn`;

  function submitWord(field: "word" | "guess") {
    const value = word.trim();
    if (!value || !isMyTurn) return;
    onAction({ playerId, [field]: value });
    setWord("");
  }

  return (
    <section className="game-play-panel" aria-label="Game board">
      <header className="game-play-heading">
        <div>
          <p className="section-eyebrow">PLAYER {playerNumber || "—"}</p>
          <h2>{title}</h2>
        </div>
        <span className="game-turn-indicator" aria-live="polite">
          {state.status === "playing" ? `${state.turn + 1} / ${state.players.length}` : "Complete"}
        </span>
      </header>
      {gameId === "tic-tac-toe" && (
        <TicTacToe
          state={state as MarkState}
          playerId={playerId}
          onAction={onAction}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "connect-four" && (
        <ConnectFour
          state={state as ConnectState}
          playerId={playerId}
          onAction={onAction}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "snakes-and-ladders" && (
        <SnakesAndLadders
          state={state as SnakesState}
          playerId={playerId}
          onAction={onAction}
          die={die}
          setDie={setDie}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "ludo" && (
        <Ludo
          state={state as LudoState}
          playerId={playerId}
          onAction={onAction}
          die={die}
          setDie={setDie}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "chess" && (
        <Chess
          state={state as ChessState}
          playerId={playerId}
          selected={selected}
          setSelected={setSelected}
          onAction={onAction}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "checkers" && (
        <Checkers
          state={state as CheckersState}
          playerId={playerId}
          selected={selected}
          setSelected={setSelected}
          onAction={onAction}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "dots-and-boxes" && (
        <DotsAndBoxes
          state={state as DotsState}
          playerId={playerId}
          onAction={onAction}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "word-chain" && (
        <WordChain
          state={state as WordChainState}
          word={word}
          setWord={setWord}
          submit={() => submitWord("word")}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "secret-word" && (
        <WordRound
          prompt="Guess the secret word"
          entries={(state as { guesses: { playerId: string; word: string }[] }).guesses}
          word={word}
          setWord={setWord}
          submit={() => submitWord("guess")}
          disabled={!isMyTurn}
        />
      )}
      {gameId === "category-round" && (
        <WordRound
          prompt={`Category: ${(state as { category: string }).category}`}
          entries={(state as { entries: { playerId: string; word: string }[] }).entries}
          word={word}
          setWord={setWord}
          submit={() => submitWord("word")}
          disabled={!isMyTurn}
        />
      )}
    </section>
  );
}

function TicTacToe({
  state,
  playerId,
  onAction,
  disabled
}: {
  state: MarkState;
  playerId: string;
  onAction(action: unknown): void;
  disabled: boolean;
}) {
  return (
    <div className="ttt-board">
      {state.board.map((cell, index) => (
        <button
          key={index}
          type="button"
          className={`ttt-cell ${cell ? "ttt-cell-filled" : ""}`}
          onClick={() => onAction({ playerId, cell: index })}
          disabled={disabled || cell !== null || state.status !== "playing"}
          aria-label={`Cell ${index + 1}${cell ? `, Player ${state.players.indexOf(cell) + 1}` : ""}`}
        >
          {cell ? (state.players.indexOf(cell) === 0 ? "×" : "○") : ""}
        </button>
      ))}
    </div>
  );
}

function ConnectFour({
  state,
  playerId,
  onAction,
  disabled
}: {
  state: ConnectState;
  playerId: string;
  onAction(action: unknown): void;
  disabled: boolean;
}) {
  return (
    <div className="connect-board-wrap">
      <div className="connect-column-actions">
        {Array.from({ length: state.columns }, (_, column) => (
          <button
            key={column}
            type="button"
            onClick={() => onAction({ playerId, column })}
            disabled={disabled || state.board[0][column] !== null}
            aria-label={`Drop in column ${column + 1}`}
          >
            ↓
          </button>
        ))}
      </div>
      <div className="connect-board">
        {state.board.flatMap((row, rowIndex) =>
          row.map((cell, columnIndex) => (
            <span
              className={`connect-cell ${cell ? (state.players.indexOf(cell) === 0 ? "connect-cell-one" : "connect-cell-two") : ""}`}
              key={`${rowIndex}-${columnIndex}`}
            />
          ))
        )}
      </div>
    </div>
  );
}

function SnakesAndLadders({
  state,
  playerId,
  onAction,
  die,
  setDie,
  disabled
}: {
  state: SnakesState;
  playerId: string;
  onAction(action: unknown): void;
  die: number | null;
  setDie(value: number | null): void;
  disabled: boolean;
}) {
  return (
    <div className="race-game">
      <div className="snakes-board">
        {Array.from({ length: 100 }, (_, index) => {
          const rowFromBottom = 9 - Math.floor(index / 10);
          const column = index % 10;
          const number =
            rowFromBottom % 2 === 0
              ? rowFromBottom * 10 + column + 1
              : rowFromBottom * 10 + 10 - column;
          const markers = Object.entries(state.positions)
            .filter(([, value]) => value === number)
            .map(([id]) => id);
          const snakeEnds: Record<number, number> = {
            16: 6,
            47: 26,
            49: 11,
            56: 53,
            62: 19,
            64: 60,
            87: 24,
            93: 73,
            95: 75,
            98: 78
          };
          const ladderEnds: Record<number, number> = {
            1: 38,
            4: 14,
            9: 31,
            21: 42,
            28: 84,
            36: 44,
            51: 67,
            71: 91,
            80: 100
          };
          return (
            <div className="snakes-cell" key={number}>
              <span>{number}</span>
              {snakeEnds[number] && <b className="snakes-special">S↓{snakeEnds[number]}</b>}
              {ladderEnds[number] && <b className="snakes-special">L↑{ladderEnds[number]}</b>}
              <div>
                {markers.map((id) => (
                  <i
                    className={`player-token player-token-${state.players.indexOf(id) % 4}`}
                    key={id}
                    title={`Player ${state.players.indexOf(id) + 1}`}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="dice-controls">
        {die && (
          <span className="dice-face" aria-label={`Rolled ${die}`}>
            {die}
          </span>
        )}
        <span>Your piece is on {state.positions[playerId] || "Start"}</span>
        <button
          type="button"
          className="button button-primary"
          disabled={disabled || Boolean(die) || state.status !== "playing"}
          onClick={() => setDie(Math.floor(Math.random() * 6) + 1)}
        >
          Roll die
        </button>
        {die && (
          <button
            type="button"
            className="button button-secondary"
            disabled={disabled}
            onClick={() => {
              onAction({ playerId, die });
              setDie(null);
            }}
          >
            Move
          </button>
        )}
      </div>
    </div>
  );
}

function Ludo({
  state,
  playerId,
  onAction,
  die,
  setDie,
  disabled
}: {
  state: LudoState;
  playerId: string;
  onAction(action: unknown): void;
  die: number | null;
  setDie(value: number | null): void;
  disabled: boolean;
}) {
  const pieces = state.pieces[playerId] ?? [];
  const canMove =
    die !== null &&
    pieces.some((progress) =>
      progress === -1 ? die === 6 : progress >= 0 && progress + die <= 57
    );
  return (
    <div className="ludo-board">
      <div className="ludo-token-grid">
        {state.players.map((id, playerIndex) => (
          <div className={`ludo-player ludo-player-${playerIndex}`} key={id}>
            <strong>Player {playerIndex + 1}</strong>
            <div>
              {(state.pieces[id] ?? []).map((progress, index) => (
                <button
                  type="button"
                  key={index}
                  className={`ludo-piece ${progress === -1 ? "ludo-piece-home" : ""}`}
                  title={progress === -1 ? "At home" : `Position ${progress}`}
                  disabled={
                    id !== playerId ||
                    !die ||
                    (progress === -1 && die !== 6) ||
                    disabled ||
                    progress >= 57
                  }
                  onClick={() => {
                    if (die) {
                      onAction({ playerId, die, piece: index });
                      setDie(null);
                    }
                  }}
                >
                  {progress === -1 ? "•" : progress >= 57 ? "✓" : progress}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="dice-controls">
        {die && (
          <span className="dice-face" aria-label={`Rolled ${die}`}>
            {die}
          </span>
        )}
        <span>
          {die ? `You rolled ${die}. Choose a piece.` : "Roll a six to bring a piece out."}
        </span>
        <button
          type="button"
          className="button button-primary"
          disabled={disabled || Boolean(die) || state.status !== "playing"}
          onClick={() => setDie(Math.floor(Math.random() * 6) + 1)}
        >
          Roll die
        </button>
        {die !== null && !canMove && (
          <button
            type="button"
            className="button button-secondary"
            disabled={disabled}
            onClick={() => {
              onAction({ playerId, die, piece: null });
              setDie(null);
            }}
          >
            Pass
          </button>
        )}
      </div>
      {pieces.length === 0 && <p className="game-note">Waiting for the room to start.</p>}
    </div>
  );
}

function Chess({
  state,
  playerId,
  selected,
  setSelected,
  onAction,
  disabled
}: {
  state: ChessState;
  playerId: string;
  selected: [number, number] | null;
  setSelected(value: [number, number] | null): void;
  onAction(action: unknown): void;
  disabled: boolean;
}) {
  const color = state.colors[playerId];
  return (
    <div className="chess-board" role="grid" aria-label="Chess board">
      {state.board.flatMap((row, rowIndex) =>
        row.map((piece, columnIndex) => {
          const selectedHere = selected?.[0] === rowIndex && selected[1] === columnIndex;
          return (
            <button
              type="button"
              role="gridcell"
              key={`${rowIndex}-${columnIndex}`}
              className={`chess-square ${(rowIndex + columnIndex) % 2 ? "chess-square-dark" : ""} ${selectedHere ? "chess-square-selected" : ""}`}
              onClick={() => {
                if (selected) {
                  if (piece?.color === color) setSelected([rowIndex, columnIndex]);
                  else {
                    onAction({ playerId, from: selected, to: [rowIndex, columnIndex] });
                    setSelected(null);
                  }
                } else if (piece?.color === color) setSelected([rowIndex, columnIndex]);
              }}
              disabled={disabled || state.status !== "playing"}
              aria-label={`${String.fromCharCode(97 + columnIndex)}${8 - rowIndex}${piece ? ` ${piece.color} ${piece.kind}` : ""}`}
            >
              {piece ? (
                <span className="chess-piece">{chessGlyph[`${piece.color}-${piece.kind}`]}</span>
              ) : null}
              {columnIndex === 7 && <span className="chess-coord">{8 - rowIndex}</span>}
              {rowIndex === 7 && (
                <span className="chess-coord chess-coord-file">
                  {String.fromCharCode(97 + columnIndex)}
                </span>
              )}
            </button>
          );
        })
      )}
    </div>
  );
}

function Checkers({
  state,
  playerId,
  selected,
  setSelected,
  onAction,
  disabled
}: {
  state: CheckersState;
  playerId: string;
  selected: [number, number] | null;
  setSelected(value: [number, number] | null): void;
  onAction(action: unknown): void;
  disabled: boolean;
}) {
  return (
    <div className="checkers-board" role="grid" aria-label="Checkers board">
      {state.board.flatMap((row, rowIndex) =>
        row.map((piece, columnIndex) => (
          <button
            type="button"
            role="gridcell"
            key={`${rowIndex}-${columnIndex}`}
            className={`checkers-square ${(rowIndex + columnIndex) % 2 ? "checkers-square-dark" : ""} ${selected?.[0] === rowIndex && selected[1] === columnIndex ? "chess-square-selected" : ""}`}
            onClick={() => {
              if (!selected) {
                if (piece?.playerId === playerId) setSelected([rowIndex, columnIndex]);
              } else if (piece?.playerId === playerId) setSelected([rowIndex, columnIndex]);
              else {
                onAction({ playerId, from: selected, to: [rowIndex, columnIndex] });
                setSelected(null);
              }
            }}
            disabled={disabled || state.status !== "playing"}
            aria-label={`Row ${rowIndex + 1}, column ${columnIndex + 1}`}
          >
            {piece && (
              <i
                className={`checkers-piece ${state.players.indexOf(piece.playerId) === 0 ? "checkers-piece-one" : "checkers-piece-two"}`}
              >
                {piece.king ? "K" : ""}
              </i>
            )}
          </button>
        ))
      )}
    </div>
  );
}

function DotsAndBoxes({
  state,
  playerId,
  onAction,
  disabled
}: {
  state: DotsState;
  playerId: string;
  onAction(action: unknown): void;
  disabled: boolean;
}) {
  const edgeKey = (from: [number, number], to: [number, number]) =>
    [from, to]
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .map(([r, c]) => `${r},${c}`)
      .join("|");
  return (
    <div className="dots-game">
      <div className="dots-board" role="grid" aria-label="Dots and Boxes board">
        {Array.from({ length: 49 }, (_, index) => {
          const row = Math.floor(index / 7);
          const column = index % 7;
          if (row % 2 === 0 && column % 2 === 0) return <span className="dots-dot" key={index} />;
          if (row % 2 === 1 && column % 2 === 1) {
            const owner = state.boxes[`${Math.floor(row / 2)},${Math.floor(column / 2)}`];
            return (
              <span
                className={`dots-box ${owner ? `dots-box-${state.players.indexOf(owner) % 4}` : ""}`}
                key={index}
              />
            );
          }
          const from: [number, number] = [Math.floor(row / 2), Math.floor(column / 2)];
          const to: [number, number] =
            row % 2 === 0 ? [from[0], from[1] + 1] : [from[0] + 1, from[1]];
          const key = edgeKey(from, to);
          const axis = row % 2 === 0 ? "horizontal" : "vertical";
          return (
            <button
              type="button"
              className={`dots-edge dots-edge-${axis} ${state.edges.includes(key) ? "dots-edge-used" : ""}`}
              key={index}
              disabled={disabled || state.edges.includes(key)}
              onClick={() => onAction({ playerId, from, to })}
              aria-label={`Draw ${axis} edge at row ${from[0] + 1}, column ${from[1] + 1}`}
            />
          );
        })}
      </div>
      <div className="dots-scoreline">
        {state.players.map((id, index) => (
          <span key={id}>
            P{index + 1}: {state.scores[id]}
          </span>
        ))}
      </div>
      <p className="game-note">Choose an edge in the grid to claim a box.</p>
    </div>
  );
}

function WordChain({
  state,
  word,
  setWord,
  submit,
  disabled
}: {
  state: WordChainState;
  word: string;
  setWord(value: string): void;
  submit(): void;
  disabled: boolean;
}) {
  return (
    <WordRound
      prompt={
        state.lastLetter
          ? `Next word starts with “${state.lastLetter.toUpperCase()}”`
          : "Start with any word"
      }
      entries={state.words.map((value, index) => ({
        playerId: state.players[index % state.players.length],
        word: value
      }))}
      word={word}
      setWord={setWord}
      submit={submit}
      disabled={disabled}
    />
  );
}

function WordRound({
  prompt,
  entries,
  word,
  setWord,
  submit,
  disabled
}: {
  prompt: string;
  entries: { playerId: string; word: string }[];
  word: string;
  setWord(value: string): void;
  submit(): void;
  disabled: boolean;
}) {
  return (
    <div className="word-game">
      <p className="word-prompt">{prompt}</p>
      <div className="word-entry-list" aria-live="polite">
        {entries.length === 0 ? (
          <p className="game-note">The first word is yours.</p>
        ) : (
          entries
            .slice(-8)
            .map((entry, index) => <span key={`${entry.playerId}-${index}`}>{entry.word}</span>)
        )}
      </div>
      <form
        className="word-entry-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label className="sr-only" htmlFor="game-word-entry">
          Your word
        </label>
        <input
          id="game-word-entry"
          value={word}
          onChange={(event) => setWord(event.target.value)}
          maxLength={40}
          placeholder="Type a word"
          autoComplete="off"
          disabled={disabled}
        />
        <button className="button button-primary" type="submit" disabled={disabled || !word.trim()}>
          Submit
        </button>
      </form>
    </div>
  );
}
