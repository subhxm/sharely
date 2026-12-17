import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  ArrowRight,
  Boxes,
  Crown,
  Dices,
  Globe2,
  Grid3X3,
  Library,
  LockKeyhole,
  Plus,
  RefreshCw,
  ScanSearch,
  Shapes,
  TextCursorInput,
  Users
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  GAME_CATALOG,
  MAX_GAME_ROOM_PLAYERS,
  type GameCategory,
  type GameId,
  type RoomVisibility
} from "../shared/games";
import type { GameRoomListing } from "../shared/protocol";
import { createGameRoom, getGameRoom, listPublicGameRooms } from "./lib/api";

const categories: ("All" | GameCategory)[] = ["All", "Board", "Strategy", "Quick play", "Word"];

const gameIcons: Record<GameId, typeof Dices> = {
  ludo: Dices,
  "snakes-and-ladders": Dices,
  chess: Crown,
  "tic-tac-toe": Grid3X3,
  "connect-four": Shapes,
  checkers: Crown,
  "dots-and-boxes": Boxes,
  "word-chain": TextCursorInput,
  "secret-word": ScanSearch,
  "category-round": Library
};

const descriptions: Record<GameId, string> = {
  ludo: "A familiar race to the finish. Roll, move, and send rivals home.",
  "snakes-and-ladders": "A quick climb to 100, with a few unexpected slides.",
  chess: "Classic strategy for two. Legal moves, check, and checkmate.",
  "tic-tac-toe": "A tiny tactical classic. First to line up three wins.",
  "connect-four": "Drop a disc, block a line, and connect four.",
  checkers: "Capture, promote, and plan your next move.",
  "dots-and-boxes": "Claim the edges, close boxes, and keep your turn.",
  "word-chain": "Keep the chain going with a new word each turn.",
  "secret-word": "Take turns guessing the word your host chose.",
  "category-round": "Name one fresh answer in the category, then pass it on."
};

interface GamesHomeProps {
  onEnterRoom(code: string): void;
}

export function GamesHome({ onEnterRoom }: GamesHomeProps) {
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [selectedGame, setSelectedGame] = useState<GameId | null>(null);
  const [visibility, setVisibility] = useState<RoomVisibility>("private");
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [inviteCode, setInviteCode] = useState("");
  const [rooms, setRooms] = useState<GameRoomListing[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const visibleGames = useMemo(
    () => GAME_CATALOG.filter((game) => category === "All" || game.category === category),
    [category]
  );

  async function refreshRooms() {
    setLoadingRooms(true);
    try {
      setRooms(await listPublicGameRooms());
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load open rooms.");
    } finally {
      setLoadingRooms(false);
    }
  }

  useEffect(() => {
    void refreshRooms();
  }, []);

  async function createRoom() {
    if (!selectedGame) return;
    setCreating(true);
    setError("");
    try {
      const room = await createGameRoom({ gameId: selectedGame, visibility, maxPlayers });
      window.location.assign(`/g/${room.roomCode}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the room.");
      setCreating(false);
    }
  }

  async function joinInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const code = inviteCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    try {
      const room = await getGameRoom(code);
      if (!room.exists) throw new Error("That room is not available.");
      onEnterRoom(code);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not join that room.");
    }
  }

  function chooseGame(gameId: GameId) {
    const definition = GAME_CATALOG.find((item) => item.id === gameId);
    setSelectedGame(gameId);
    setMaxPlayers(definition?.minPlayers ?? 2);
    setError("");
  }

  return (
    <MotionConfig reducedMotion="user">
      <main className="games-home">
        <div className="games-heading">
          <div>
            <p className="section-eyebrow">PLAY TOGETHER</p>
            <h1>Pick a game. Invite your people.</h1>
            <p className="games-intro">
              Private rooms connect directly between browsers. No account or game server required.
            </p>
          </div>
          <a className="button button-secondary games-back" href="/">
            Back to Sharely
          </a>
        </div>

        <section className="game-catalog" aria-labelledby="game-catalog-title">
          <div className="section-heading games-section-heading">
            <div>
              <h2 id="game-catalog-title">Game library</h2>
              <p>Ten easy-to-start games, built for small groups.</p>
            </div>
            <div className="game-filter-list" role="group" aria-label="Filter games">
              {categories.map((item) => (
                <button
                  type="button"
                  className={`game-filter ${category === item ? "game-filter-active" : ""}`}
                  key={item}
                  onClick={() => setCategory(item)}
                  aria-pressed={category === item}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <motion.div layout className="game-card-grid">
            <AnimatePresence mode="popLayout">
              {visibleGames.map((game, index) => (
                <motion.button
                  key={game.id}
                  type="button"
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: index * 0.025 } }}
                  exit={{ opacity: 0, y: -4 }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.99 }}
                  className={`game-card ${selectedGame === game.id ? "game-card-selected" : ""}`}
                  onClick={() => chooseGame(game.id)}
                  aria-pressed={selectedGame === game.id}
                >
                  <span className={`game-card-topline game-card-tone-${index % 5}`}>
                    <span className="game-card-category">{game.category}</span>
                    {(() => {
                      const GameIcon = gameIcons[game.id];
                      return <GameIcon aria-hidden />;
                    })()}
                  </span>
                  <strong>{game.name}</strong>
                  <span className="game-card-description">{descriptions[game.id]}</span>
                  <span className="game-card-seats">
                    <Users aria-hidden />
                    {game.minPlayers}–{Math.min(game.maxPlayers, MAX_GAME_ROOM_PLAYERS)} players
                  </span>
                </motion.button>
              ))}
            </AnimatePresence>
          </motion.div>
        </section>

        <section className="game-lobby-grid">
          <div className="game-setup-panel">
            <div className="section-heading">
              <div>
                <p className="section-eyebrow">ROOM SETUP</p>
                <h2>
                  {selectedGame
                    ? `Create ${GAME_CATALOG.find((game) => game.id === selectedGame)?.name}`
                    : "Start a room"}
                </h2>
              </div>
            </div>
            {!selectedGame ? (
              <p className="game-setup-hint">Choose a game above to set up a room.</p>
            ) : (
              <div className="game-setup-controls">
                <fieldset className="game-setting">
                  <legend>Room visibility</legend>
                  <div className="visibility-options">
                    <button
                      type="button"
                      className={`visibility-option ${visibility === "private" ? "visibility-option-active" : ""}`}
                      onClick={() => setVisibility("private")}
                      aria-pressed={visibility === "private"}
                    >
                      <LockKeyhole aria-hidden />
                      <span>
                        <strong>Private</strong>
                        <small>Invite by link or code</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`visibility-option ${visibility === "public" ? "visibility-option-active" : ""}`}
                      onClick={() => setVisibility("public")}
                      aria-pressed={visibility === "public"}
                    >
                      <Globe2 aria-hidden />
                      <span>
                        <strong>Open</strong>
                        <small>Show in public rooms</small>
                      </span>
                    </button>
                  </div>
                </fieldset>
                <fieldset className="game-setting">
                  <legend>Player limit</legend>
                  <div className="seat-options">
                    {Array.from(
                      {
                        length:
                          Math.min(
                            GAME_CATALOG.find((game) => game.id === selectedGame)!.maxPlayers,
                            MAX_GAME_ROOM_PLAYERS
                          ) -
                          GAME_CATALOG.find((game) => game.id === selectedGame)!.minPlayers +
                          1
                      },
                      (_, index) =>
                        index + GAME_CATALOG.find((game) => game.id === selectedGame)!.minPlayers
                    ).map((count) => (
                      <button
                        key={count}
                        type="button"
                        className={`seat-option ${maxPlayers === count ? "seat-option-active" : ""}`}
                        onClick={() => setMaxPlayers(count)}
                        aria-pressed={maxPlayers === count}
                      >
                        {count}
                      </button>
                    ))}
                    <span>seats</span>
                  </div>
                </fieldset>
                <button
                  type="button"
                  className="button button-primary game-create-button"
                  onClick={() => void createRoom()}
                  disabled={creating}
                >
                  <Plus aria-hidden />
                  {creating ? "Creating room…" : "Create game room"}
                  <ArrowRight aria-hidden />
                </button>
              </div>
            )}
          </div>

          <div className="open-rooms-panel">
            <div className="section-heading">
              <div>
                <p className="section-eyebrow">OPEN ROOMS</p>
                <h2>Join a public game</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => void refreshRooms()}
                aria-label="Refresh public rooms"
                disabled={loadingRooms}
              >
                <RefreshCw aria-hidden className={loadingRooms ? "spin-icon" : ""} />
              </button>
            </div>
            {rooms.length === 0 ? (
              <p className="game-setup-hint">
                {loadingRooms
                  ? "Looking for open rooms…"
                  : "No public rooms yet. Start one and invite others to join."}
              </p>
            ) : (
              <div className="public-room-list">
                {rooms.map((room) => {
                  const game = GAME_CATALOG.find((item) => item.id === room.gameId);
                  return (
                    <article className="public-room-card" key={room.roomCode}>
                      <div>
                        <strong>{game?.name ?? room.gameId}</strong>
                        <span>
                          {room.currentPlayers}/{room.maxPlayers} players · {room.roomCode}
                        </span>
                      </div>
                      <button
                        className="button button-secondary"
                        type="button"
                        onClick={() => onEnterRoom(room.roomCode)}
                        disabled={room.currentPlayers >= room.maxPlayers}
                      >
                        Join <ArrowRight aria-hidden />
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
            <form className="game-invite-form" onSubmit={(event) => void joinInvite(event)}>
              <label htmlFor="game-room-code">Have a room code?</label>
              <div>
                <input
                  id="game-room-code"
                  value={inviteCode}
                  maxLength={10}
                  placeholder="10-character code"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) =>
                    setInviteCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
                  }
                />
                <button
                  className="button button-secondary"
                  type="submit"
                  disabled={inviteCode.length !== 10}
                >
                  Join <ArrowRight aria-hidden />
                </button>
              </div>
            </form>
          </div>
        </section>
        <AnimatePresence>
          {error && (
            <motion.p
              className="error-banner"
              role="alert"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
}
