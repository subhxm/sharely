import { motion } from "motion/react";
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

function Dice({ value, rolling }: { value: number | null; rolling: boolean }) {
  const face = value ?? 1;
  const dots: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
  };
  return (
    <motion.div
      className={`physical-dice ${rolling ? "physical-dice-rolling" : ""}`}
      animate={rolling ? { rotateZ: [0, 180, 360], y: [0, -18, 0] } : { rotateZ: 0, y: 0 }}
      transition={{ duration: 0.55, ease: "easeOut" }}
      aria-label={value ? `Rolled ${value}` : "Dice not rolled"}
    >
      {Array.from({ length: 9 }, (_, index) => (
        <span key={index} className={dots[face].includes(index) ? "dice-dot" : ""} />
      ))}
    </motion.div>
  );
}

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
  const [rolling, setRolling] = useState(false);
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
          rolling={rolling}
          setRolling={setRolling}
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
          rolling={rolling}
          setRolling={setRolling}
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
        <motion.button
          key={index}
          type="button"
          className={`ttt-cell ${cell ? "ttt-cell-filled" : ""}`}
          onClick={() => onAction({ playerId, cell: index })}
          disabled={disabled || cell !== null || state.status !== "playing"}
          aria-label={`Cell ${index + 1}${cell ? `, Player ${state.players.indexOf(cell) + 1}` : ""}`}
          initial={cell ? { scale: 0.2, rotate: -12 } : false}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 500, damping: 24 }}
        >
          {cell ? (state.players.indexOf(cell) === 0 ? "×" : "○") : ""}
        </motion.button>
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
            <motion.span
              initial={cell ? { y: -180, opacity: 0 } : false}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 24, delay: rowIndex * 0.015 }}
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
  rolling,
  setRolling,
  disabled
}: {
  state: SnakesState;
  playerId: string;
  onAction(action: unknown): void;
  die: number | null;
  setDie(value: number | null): void;
  rolling: boolean;
  setRolling(value: boolean): void;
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
        <svg
          className="snakes-overlay"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          {[
            [16, 6],
            [47, 26],
            [49, 11],
            [56, 53],
            [62, 19],
            [64, 60],
            [87, 24],
            [93, 73],
            [95, 75],
            [98, 78]
          ].map(([from, to]) => {
            const point = (n: number) => {
              const row = Math.floor((n - 1) / 10);
              const col = (n - 1) % 10;
              const visualRow = 9 - row;
              const visualCol = visualRow % 2 === 0 ? col : 9 - col;
              return [visualCol * 10 + 5, visualRow * 10 + 5] as [number, number];
            };
            const [x1, y1] = point(from);
            const [x2, y2] = point(to);
            return (
              <path
                key={`snake-${from}`}
                d={`M ${x1} ${y1} C ${x1 + 8} ${y1 - 12}, ${x2 - 8} ${y2 + 12}, ${x2} ${y2}`}
              />
            );
          })}
          {[
            [1, 38],
            [4, 14],
            [9, 31],
            [21, 42],
            [28, 84],
            [36, 44],
            [51, 67],
            [71, 91],
            [80, 100]
          ].map(([from, to]) => {
            const point = (n: number) => {
              const row = Math.floor((n - 1) / 10);
              const col = (n - 1) % 10;
              const visualRow = 9 - row;
              const visualCol = visualRow % 2 === 0 ? col : 9 - col;
              return [visualCol * 10 + 5, visualRow * 10 + 5] as [number, number];
            };
            const [x1, y1] = point(from);
            const [x2, y2] = point(to);
            return (
              <g key={`ladder-${from}`}>
                <line x1={x1 - 1.5} y1={y1} x2={x2 - 1.5} y2={y2} />
                <line x1={x1 + 1.5} y1={y1} x2={x2 + 1.5} y2={y2} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="dice-controls">
        <Dice value={die} rolling={rolling} />
        <span>Your piece is on {state.positions[playerId] || "Start"}</span>
        <button
          type="button"
          className="button button-primary"
          disabled={disabled || Boolean(die) || rolling || state.status !== "playing"}
          onClick={() => {
            setRolling(true);
            window.setTimeout(() => {
              setDie(Math.floor(Math.random() * 6) + 1);
              setRolling(false);
            }, 560);
          }}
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
  rolling,
  setRolling,
  disabled
}: {
  state: LudoState;
  playerId: string;
  onAction(action: unknown): void;
  die: number | null;
  setDie(value: number | null): void;
  rolling: boolean;
  setRolling(value: boolean): void;
  disabled: boolean;
}) {
  const pieces = state.pieces[playerId] ?? [];
  const canMove =
    die !== null &&
    pieces.some((progress) =>
      progress === -1 ? die === 6 : progress >= 0 && progress + die <= 57
    );
  const track: [number, number][] = [
    [6, 1],
    [6, 2],
    [6, 3],
    [6, 4],
    [6, 5],
    [5, 6],
    [4, 6],
    [3, 6],
    [2, 6],
    [1, 6],
    [0, 6],
    [0, 7],
    [0, 8],
    [1, 8],
    [2, 8],
    [3, 8],
    [4, 8],
    [5, 8],
    [6, 9],
    [6, 10],
    [6, 11],
    [6, 12],
    [6, 13],
    [6, 14],
    [7, 14],
    [8, 14],
    [8, 13],
    [8, 12],
    [8, 11],
    [8, 10],
    [8, 9],
    [9, 8],
    [10, 8],
    [11, 8],
    [12, 8],
    [13, 8],
    [14, 8],
    [14, 7],
    [14, 6],
    [13, 6],
    [12, 6],
    [11, 6],
    [10, 6],
    [9, 6],
    [8, 5],
    [8, 4],
    [8, 3],
    [8, 2],
    [8, 1],
    [8, 0],
    [7, 0],
    [6, 0]
  ];
  const homeLanes: [number, number][][] = [
    [
      [7, 1],
      [7, 2],
      [7, 3],
      [7, 4],
      [7, 5],
      [7, 6]
    ],
    [
      [1, 7],
      [2, 7],
      [3, 7],
      [4, 7],
      [5, 7],
      [6, 7]
    ],
    [
      [7, 13],
      [7, 12],
      [7, 11],
      [7, 10],
      [7, 9],
      [7, 8]
    ],
    [
      [13, 7],
      [12, 7],
      [11, 7],
      [10, 7],
      [9, 7],
      [8, 7]
    ]
  ];
  const homeColors = ["blue", "coral", "gold", "mint"];
  const playerIndex = state.players.indexOf(playerId);

  return (
    <div className="ludo-board">
      <div className="ludo-physical-board" role="grid" aria-label="Ludo board">
        {Array.from({ length: 225 }, (_, index) => {
          const row = Math.floor(index / 15);
          const col = index % 15;
          const inTrack = track.some(([r, c]) => r === row && c === col);
          const homeIndex =
            row < 6 && col < 6
              ? 0
              : row < 6 && col > 8
                ? 1
                : row > 8 && col > 8
                  ? 2
                  : row > 8 && col < 6
                    ? 3
                    : -1;
          const laneIndex = homeLanes.findIndex((lane) =>
            lane.some(([r, c]) => r === row && c === col)
          );
          const center = row >= 6 && row <= 8 && col >= 6 && col <= 8;
          const pieceMarkers = state.players.flatMap((id, ownerIndex) =>
            (state.pieces[id] ?? []).flatMap((progress, pieceIndex) => {
              if (progress < 0) return [];
              const localProgress = progress;
              let position: [number, number] | null = null;
              if (localProgress < 52) {
                const offset = state.startOffsets[ownerIndex] ?? ownerIndex * 13;
                position = track[(offset + localProgress) % 52];
              } else if (localProgress < 57) {
                position = homeLanes[ownerIndex][localProgress - 52] ?? null;
              }
              return position?.[0] === row && position?.[1] === col
                ? [{ id, ownerIndex, pieceIndex }]
                : [];
            })
          );
          const homePieces = progressHomePieces(state, homeIndex, row, col);
          return (
            <div
              key={`${row}-${col}`}
              className={`ludo-square ${inTrack ? "ludo-track" : ""} ${homeIndex >= 0 ? `ludo-home ludo-home-${homeColors[homeIndex]}` : ""} ${laneIndex >= 0 ? `ludo-lane ludo-lane-${laneIndex}` : ""} ${center ? "ludo-center" : ""}`}
              role="gridcell"
            >
              {homeIndex >= 0 && row >= 2 && row <= 3 && col >= 2 && col <= 3 && (
                <span className="ludo-home-grid" />
              )}
              {homePieces.map(({ ownerIndex, pieceIndex }) => (
                <button
                  key={`${ownerIndex}-${pieceIndex}`}
                  type="button"
                  className={`ludo-piece ludo-piece-${ownerIndex}`}
                  disabled={ownerIndex !== playerIndex || !die || disabled || die !== 6}
                  onClick={() => onAction({ playerId, die, piece: pieceIndex })}
                  aria-label={`Player ${ownerIndex + 1} piece ${pieceIndex + 1}`}
                />
              ))}
              {pieceMarkers.map(({ ownerIndex, pieceIndex }) => (
                <button
                  key={`track-${ownerIndex}-${pieceIndex}`}
                  type="button"
                  className={`ludo-piece ludo-piece-${ownerIndex}`}
                  disabled={ownerIndex !== playerIndex || !die || disabled}
                  onClick={() => onAction({ playerId, die, piece: pieceIndex })}
                  aria-label={`Move player ${ownerIndex + 1} piece ${pieceIndex + 1}`}
                />
              ))}
            </div>
          );
        })}
      </div>
      <div className="dice-controls">
        <Dice value={die} rolling={rolling} />
        <span>
          {die ? `You rolled ${die}. Choose a piece.` : "Roll a six to bring a piece out."}
        </span>
        <button
          type="button"
          className="button button-primary"
          disabled={disabled || Boolean(die) || rolling || state.status !== "playing"}
          onClick={() => {
            setRolling(true);
            window.setTimeout(() => {
              setDie(Math.floor(Math.random() * 6) + 1);
              setRolling(false);
            }, 560);
          }}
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
    </div>
  );
}

function progressHomePieces(state: LudoState, homeIndex: number, row: number, col: number) {
  if (homeIndex < 0) return [];
  const ownerId = state.players[homeIndex];
  if (!ownerId) return [];
  const bases = [
    [
      [2, 2],
      [2, 3],
      [3, 2],
      [3, 3]
    ],
    [
      [2, 11],
      [2, 12],
      [3, 11],
      [3, 12]
    ],
    [
      [11, 11],
      [11, 12],
      [12, 11],
      [12, 12]
    ],
    [
      [11, 2],
      [11, 3],
      [12, 2],
      [12, 3]
    ]
  ];
  const positionIndex = bases[homeIndex].findIndex(([r, c]) => r === row && c === col);
  if (positionIndex < 0) return [];
  return state.pieces[ownerId]?.[positionIndex] === -1
    ? [{ ownerIndex: homeIndex, pieceIndex: positionIndex }]
    : [];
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
