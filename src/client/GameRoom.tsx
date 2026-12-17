import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  ArrowLeft,
  Check,
  Moon,
  PanelLeft,
  PanelRight,
  Copy,
  FileUp,
  Gamepad2,
  MessageCircle,
  Send,
  ShieldCheck,
  Sun,
  Users
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GAME_IDS, type GameId } from "../shared/games";
import type {
  ChatMessage,
  ChatReactionUpdate,
  SignalPeer,
  SignalServerMessage
} from "../shared/protocol";
import { GAME_CATALOG } from "../shared/games";
import { normalizeRoomCode } from "../shared/room";
import { CHAT_STICKERS } from "./chatOptions";
import { GameBoard } from "./GameBoard";
import {
  applyRoomGameAction,
  createRoomGameState,
  isRoomGameState,
  isRoomGameStateFor,
  makePublicGameState,
  type RoomGameState
} from "./games/runtime";
import { getGameRoom } from "./lib/api";
import {
  createTransferRuntime,
  type TransferProgress,
  type TransferRuntime
} from "./lib/fileTransfer";
import { formatBytes } from "./lib/format";
import { connectSignaling, type SignalingSession } from "./lib/signaling";
import { createPeerRuntime, handleSignal, type PeerRuntime } from "./lib/webrtc";

type RoomMessage =
  | { type: "start"; roundId: string; gameId: GameId; players: string[]; state: RoomGameState }
  | { type: "action"; roundId: string; action: unknown }
  | { type: "state"; roundId: string; state: RoomGameState }
  | { type: "request-state" };

interface PeerConnection {
  peer: SignalPeer;
  runtime: PeerRuntime;
  transfer?: TransferRuntime;
}

interface RoomChatLine extends ChatMessage {
  peerId: string;
}

function isRoomMessage(value: unknown): value is RoomMessage {
  if (typeof value !== "object" || value === null || !("type" in value)) return false;
  const message = value as Record<string, unknown>;
  if (message.type === "request-state") return true;
  if (message.type === "action") return typeof message.roundId === "string" && "action" in message;
  if (message.type === "state")
    return typeof message.roundId === "string" && isRoomGameState(message.state);
  const gameId =
    typeof message.gameId === "string"
      ? GAME_IDS.find((candidate) => candidate === message.gameId)
      : undefined;
  return (
    message.type === "start" &&
    typeof message.roundId === "string" &&
    Array.isArray(message.players) &&
    message.players.every((player) => typeof player === "string") &&
    gameId !== undefined &&
    isRoomGameStateFor(gameId, message.state)
  );
}

function createRoomDataMessage(message: RoomMessage): string {
  return JSON.stringify({ type: "sharely-game", payload: message });
}

export function GameRoom({
  roomCode,
  onBack,
  theme = "light",
  onToggleTheme
}: {
  roomCode: string;
  onBack(): void;
  theme?: "light" | "dark";
  onToggleTheme?: () => void;
}) {
  const normalizedCode = normalizeRoomCode(roomCode);
  const [gameId, setGameId] = useState<GameId | null>(null);
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [currentPlayers, setCurrentPlayers] = useState(1);
  const [localPeerId, setLocalPeerId] = useState("");
  const [isHost, setIsHost] = useState(false);
  const [players, setPlayers] = useState<SignalPeer[]>([]);
  const [connectedIds, setConnectedIds] = useState<string[]>([]);
  const [status, setStatus] = useState("Loading room");
  const [error, setError] = useState("");
  const [hostDisconnected, setHostDisconnected] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(280);
  const [rightWidth, setRightWidth] = useState(340);
  const [copied, setCopied] = useState(false);
  const [gameState, setGameState] = useState<RoomGameState | null>(null);
  const [roundId, setRoundId] = useState("");
  const [messages, setMessages] = useState<RoomChatLine[]>([]);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [transfers, setTransfers] = useState<TransferProgress[]>([]);
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [secretWord, setSecretWord] = useState("");
  const [category, setCategory] = useState("Everyday things");
  const chatLogRef = useRef<HTMLDivElement>(null);
  const signalingRef = useRef<SignalingSession | null>(null);
  const signalHandlerRef = useRef<(message: SignalServerMessage) => void>(async () => undefined);
  const gameIdRef = useRef<GameId | null>(null);
  const startPeerRef = useRef<(peer: SignalPeer, createOffer: boolean) => Promise<void>>(
    async () => undefined
  );
  const peersRef = useRef(new Map<string, PeerConnection>());
  const signalingPeersRef = useRef(new Map<string, SignalPeer>());
  const pendingRef = useRef(new Map<string, SignalServerMessage[]>());
  const stateRef = useRef<RoomGameState | null>(null);
  const roundRef = useRef("");
  const localPeerIdRef = useRef("");
  const localJoinedAtRef = useRef(0);
  const hostPeerIdRef = useRef("");
  const isHostRef = useRef(false);
  const shareUrl = `${window.location.origin}/g/${normalizedCode}`;
  const gameDefinition = GAME_CATALOG.find((game) => game.id === gameId);

  const updatePeerRoster = useCallback((localId = localPeerIdRef.current) => {
    const next = Array.from(signalingPeersRef.current.values()).sort(
      (left, right) => left.joinedAt - right.joinedAt || left.peerId.localeCompare(right.peerId)
    );
    if (localId) {
      const localPeer: SignalPeer = {
        peerId: localId,
        publicKey: "",
        joinedAt: localJoinedAtRef.current
      };
      next.push(localPeer);
      next.sort(
        (left, right) => left.joinedAt - right.joinedAt || left.peerId.localeCompare(right.peerId)
      );
    }
    setPlayers(next);
    setCurrentPlayers(next.length);
  }, []);

  const applyReaction = useCallback((update: ChatReactionUpdate) => {
    setMessages((current) =>
      current.map((message) => {
        if (message.id !== update.messageId) return message;
        const remaining = (message.reactions ?? []).filter(
          (reaction) =>
            reaction.emoji !== update.reaction.emoji || reaction.peerId !== update.reaction.peerId
        );
        return {
          ...message,
          reactions: update.active ? [...remaining, update.reaction] : remaining
        };
      })
    );
  }, []);

  const handleRoomMessage = useCallback((from: string, message: RoomMessage) => {
    const activeGameId = gameIdRef.current;
    if (message.type === "request-state") {
      if (isHostRef.current && activeGameId && stateRef.current && roundRef.current) {
        const connection = peersRef.current.get(from);
        connection?.runtime.channel.send(
          createRoomDataMessage({
            type: "start",
            roundId: roundRef.current,
            gameId: activeGameId,
            players: stateRef.current.players,
            state: makePublicGameState(activeGameId, stateRef.current)
          })
        );
      }
      return;
    }

    if (message.type === "start") {
      if (message.gameId !== activeGameId) return;
      if (from !== hostPeerIdRef.current) return;
      hostPeerIdRef.current = from;
      roundRef.current = message.roundId;
      stateRef.current = message.state;
      setRoundId(message.roundId);
      setGameState(message.state);
      return;
    }

    if (message.type === "state") {
      if (from !== hostPeerIdRef.current || message.roundId !== roundRef.current) return;
      if (!activeGameId || !isRoomGameStateFor(activeGameId, message.state)) {
        setError("The host sent an invalid game-state update.");
        return;
      }
      stateRef.current = message.state;
      setGameState(message.state);
      return;
    }

    if (
      message.type === "action" &&
      isHostRef.current &&
      activeGameId &&
      stateRef.current &&
      message.roundId === roundRef.current
    ) {
      const action = message.action;
      if (
        typeof action !== "object" ||
        action === null ||
        !("playerId" in action) ||
        action.playerId !== from
      )
        return;
      let nextState: RoomGameState | null;
      try {
        nextState = applyRoomGameAction(activeGameId, stateRef.current, action);
      } catch (reason) {
        setError(
          reason instanceof Error ? reason.message : "The game action could not be applied."
        );
        return;
      }
      if (!nextState) return;
      stateRef.current = nextState;
      setGameState(nextState);
      const stateMessage: RoomMessage = {
        type: "state",
        roundId: roundRef.current,
        state: makePublicGameState(activeGameId, nextState)
      };
      for (const [peerId, connection] of peersRef.current) {
        if (peerId !== localPeerIdRef.current && connection.runtime.channel.readyState === "open") {
          connection.runtime.channel.send(createRoomDataMessage(stateMessage));
        }
      }
    }
  }, []);

  const sendPeerMessage = useCallback((peerId: string, message: RoomMessage) => {
    const connection = peersRef.current.get(peerId);
    if (connection?.runtime.channel.readyState === "open") {
      connection.runtime.channel.send(createRoomDataMessage(message));
    }
  }, []);

  const handleSignalMessage = useCallback(
    async (message: SignalServerMessage) => {
      const signaling = signalingRef.current;
      if (!signaling) return;
      if (message.type === "joined") {
        localJoinedAtRef.current = message.joinedAt;
        const hostId = chooseHostId(signaling.peerId, message.joinedAt, message.peers);
        hostPeerIdRef.current = hostId;
        isHostRef.current = hostId === signaling.peerId;
        setIsHost(isHostRef.current);
        setStatus(message.peers.length ? "Connecting to room" : "Waiting for players");
        for (const peer of message.peers) {
          signalingPeersRef.current.set(peer.peerId, peer);
          await startPeerRef.current(peer, false);
        }
        updatePeerRoster(signaling.peerId);
      } else if (message.type === "peer-joined") {
        signalingPeersRef.current.set(message.peer.peerId, message.peer);
        const hostId = chooseHostId(
          signaling.peerId,
          localJoinedAtRef.current,
          Array.from(signalingPeersRef.current.values())
        );
        hostPeerIdRef.current = hostId;
        isHostRef.current = hostId === signaling.peerId;
        setIsHost(isHostRef.current);
        updatePeerRoster(signaling.peerId);
        await startPeerRef.current(message.peer, true);
      } else if (
        message.type === "offer" ||
        message.type === "answer" ||
        message.type === "ice-candidate"
      ) {
        const connection = peersRef.current.get(message.from);
        if (!connection) {
          const pending = pendingRef.current.get(message.from) ?? [];
          pending.push(message);
          pendingRef.current.set(message.from, pending);
          return;
        }
        await handleSignal(message, connection.runtime, signaling, message.from);
      } else if (message.type === "peer-left") {
        const connection = peersRef.current.get(message.peerId);
        connection?.runtime.connection.close();
        peersRef.current.delete(message.peerId);
        signalingPeersRef.current.delete(message.peerId);
        const hostLeft =
          message.peerId === hostPeerIdRef.current && message.peerId !== signaling.peerId;
        if (hostLeft) {
          setHostDisconnected(true);
          setStatus("The room host disconnected");
          setError("The host left. This round is paused; create a new room to continue.");
        }
        setConnectedIds((current) => current.filter((id) => id !== message.peerId));
        updatePeerRoster(signaling.peerId);
        if (!hostLeft) setStatus("A player left the room");
      } else if (message.type === "error") {
        setError(message.message);
      }
    },
    [updatePeerRoster]
  );

  async function startPeer(peer: SignalPeer, createOffer: boolean) {
    if (peersRef.current.has(peer.peerId)) return;
    const signaling = signalingRef.current;
    if (!signaling) return;
    setStatus("Building direct peer links");
    let peerTransfer: TransferRuntime | undefined;
    const runtime = await createPeerRuntime(
      createOffer,
      signaling.keys,
      signaling,
      peer,
      (channel, session) => {
        const transfer = createTransferRuntime(
          channel,
          session.aesKey,
          signaling.peerId,
          peer.peerId,
          (progress) =>
            setTransfers((current) => [
              progress,
              ...current.filter((item) => item.transferId !== progress.transferId)
            ]),
          (blob, name) => downloadFile(blob, name),
          (message: ChatMessage) =>
            setMessages((current) => [...current, { ...message, peerId: peer.peerId }]),
          (update) => applyReaction(update),
          () => undefined
        );
        peerTransfer = transfer;
        const current = peersRef.current.get(peer.peerId);
        if (current) current.transfer = transfer;
        channel.onmessage = (event) => {
          if (typeof event.data === "string") {
            const wrapper = parseRoomMessageWrapper(event.data);
            if (wrapper) {
              handleRoomMessage(peer.peerId, wrapper);
              return;
            }
          }
          void transfer.handleMessage(event.data as string | ArrayBuffer).catch(() => {
            setError("A peer message could not be read.");
          });
        };
        setConnectedIds((currentIds) =>
          currentIds.includes(peer.peerId) ? currentIds : [...currentIds, peer.peerId]
        );
        setStatus("Direct links ready");
        const activeGameId = gameIdRef.current;
        if (isHostRef.current && stateRef.current && activeGameId && roundRef.current) {
          sendPeerMessage(peer.peerId, {
            type: "start",
            roundId: roundRef.current,
            gameId: activeGameId,
            players: stateRef.current.players,
            state: makePublicGameState(activeGameId, stateRef.current)
          });
        } else if (!isHostRef.current && !stateRef.current) {
          sendPeerMessage(peer.peerId, { type: "request-state" });
        }
        channel.onclose = () => {
          setConnectedIds((currentIds) => currentIds.filter((id) => id !== peer.peerId));
        };
      },
      setStatus
    );
    peersRef.current.set(peer.peerId, { peer, runtime, transfer: peerTransfer });
    const queuedSignals = pendingRef.current.get(peer.peerId) ?? [];
    pendingRef.current.delete(peer.peerId);
    for (const queued of queuedSignals) {
      await handleSignal(queued, runtime, signaling, peer.peerId);
    }
  }

  startPeerRef.current = startPeer;

  useEffect(() => {
    let active = true;
    const peerConnections = peersRef.current;
    void getGameRoom(normalizedCode)
      .then(async (room) => {
        if (!room.exists || room.roomType !== "game" || !room.gameId || !room.maxPlayers) {
          throw new Error("This game room is no longer available.");
        }
        if (!active) return;
        gameIdRef.current = room.gameId;
        setGameId(room.gameId);
        setMaxPlayers(room.maxPlayers);
        setCurrentPlayers(room.currentPlayers ?? room.peerCount ?? 1);
        const signaling = await connectSignaling(
          normalizedCode,
          (message) => signalHandlerRef.current(message),
          setStatus,
          (reason) => setError(reason.message)
        );
        if (!active) {
          signaling.close();
          return;
        }
        signalingRef.current = signaling;
        localPeerIdRef.current = signaling.peerId;
        setLocalPeerId(signaling.peerId);
        updatePeerRoster(signaling.peerId);
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Could not open this game room.");
      });

    return () => {
      active = false;
      signalingRef.current?.close();
      for (const connection of peerConnections.values()) connection.runtime.connection.close();
      peerConnections.clear();
    };
  }, [normalizedCode, updatePeerRoster]);

  signalHandlerRef.current = (message) => {
    void handleSignalMessage(message).catch((reason: unknown) => {
      setError(
        reason instanceof Error ? reason.message : "The peer connection could not be updated."
      );
    });
  };

  useEffect(() => {
    if (players.length > maxPlayers) {
      setError("This room has reached its player limit.");
    }
  }, [maxPlayers, players.length]);

  function startGame() {
    if (!isHostRef.current || !gameId) return;
    const activePlayers = [localPeerId, ...connectedIds].slice(0, maxPlayers);
    const definition = GAME_CATALOG.find((game) => game.id === gameId);
    if (activePlayers.length < (definition?.minPlayers ?? 2)) {
      setError(`Invite at least ${definition?.minPlayers ?? 2} players to start.`);
      return;
    }
    try {
      const state = createRoomGameState(gameId, activePlayers, secretWord, category);
      const nextRound = crypto.randomUUID();
      stateRef.current = state;
      roundRef.current = nextRound;
      setRoundId(nextRound);
      setGameState(state);
      hostPeerIdRef.current = localPeerId;
      setHostDisconnected(false);
      setError("");
      const message: RoomMessage = {
        type: "start",
        roundId: nextRound,
        gameId,
        players: activePlayers,
        state: makePublicGameState(gameId, state)
      };
      for (const peerId of connectedIds) sendPeerMessage(peerId, message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start the game.");
    }
  }

  function submitGameAction(action: unknown) {
    if (!gameId || !roundId || !gameState) return;
    if (hostDisconnected) return;
    if (isHostRef.current) {
      const nextState = applyRoomGameAction(gameId, gameState, action);
      if (!nextState) {
        setError("That move is not valid.");
        return;
      }
      stateRef.current = nextState;
      setGameState(nextState);
      const message: RoomMessage = {
        type: "state",
        roundId,
        state: makePublicGameState(gameId, nextState)
      };
      for (const peerId of connectedIds) sendPeerMessage(peerId, message);
      return;
    }
    if (hostPeerIdRef.current) {
      sendPeerMessage(hostPeerIdRef.current, { type: "action", roundId, action });
    } else {
      setError("Waiting for the room host to start the game.");
    }
  }

  function sendMessage(body = draft, kind: ChatMessage["kind"] = "text") {
    const clean = body.trim();
    if (!clean) return;
    try {
      const transfers = connectedIds
        .map((peerId) => peersRef.current.get(peerId)?.transfer)
        .filter((transfer): transfer is TransferRuntime => Boolean(transfer));
      if (!transfers.length) {
        setError("Connect to another player before sending a message.");
        return;
      }
      const id = crypto.randomUUID();
      const localMessage = transfers[0].sendChatMessage(clean, kind, id);
      for (const transfer of transfers.slice(1)) transfer.sendChatMessage(clean, kind, id);
      setMessages((current) => [...current, { ...localMessage, peerId: localPeerId }]);
      if (body === draft) setDraft("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send the room message.");
    }
  }

  async function sendFiles(selectedFiles: FileList | null) {
    const nextFiles = selectedFiles ? Array.from(selectedFiles) : [];
    setFiles(nextFiles);
    if (!nextFiles.length) return;
    const recipients = selectedRecipients;
    const senders = recipients
      .map((peerId) => peersRef.current.get(peerId)?.transfer)
      .filter((transfer): transfer is TransferRuntime => Boolean(transfer));
    if (!senders.length) {
      setError("Select at least one connected player to receive the files.");
      return;
    }
    try {
      await Promise.all(senders.map((transfer) => transfer.sendFiles(nextFiles)));
      setFiles([]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send the selected files.");
    }
  }

  function toggleReaction(message: RoomChatLine, emoji: string) {
    const active = !message.reactions?.some(
      (reaction) => reaction.peerId === localPeerId && reaction.emoji === emoji
    );
    for (const peerId of connectedIds) {
      peersRef.current.get(peerId)?.transfer?.setChatReaction(message.id, emoji, active);
    }
    setMessages((current) =>
      current.map((item) => {
        if (item.id !== message.id) return item;
        const reactions = (item.reactions ?? []).filter(
          (reaction) => reaction.peerId !== localPeerId || reaction.emoji !== emoji
        );
        return {
          ...item,
          reactions: active ? [...reactions, { peerId: localPeerId, emoji }] : reactions
        };
      })
    );
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not copy the invite link.");
    }
  }

  const gameName = gameDefinition?.name ?? "Game room";

  useEffect(() => {
    setSelectedRecipients((current) => Array.from(new Set([...current, ...connectedIds])));
  }, [connectedIds]);

  useEffect(() => {
    if (chatLogRef.current) chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
  }, [messages]);

  function beginResize(side: "left" | "right", event: React.PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startLeft = leftWidth;
    const startRight = rightWidth;
    const move = (pointerEvent: PointerEvent) => {
      if (side === "left") {
        setLeftWidth(Math.min(360, Math.max(220, startLeft + pointerEvent.clientX - startX)));
      } else {
        setRightWidth(Math.min(420, Math.max(280, startRight - (pointerEvent.clientX - startX))));
      }
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  }

  return (
    <MotionConfig reducedMotion="user">
      <motion.main
        className="game-room-page"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="game-room-topbar">
          <button type="button" className="text-button" onClick={onBack}>
            <ArrowLeft aria-hidden /> Games
          </button>
          <span className="game-room-status" role="status">
            {status}
          </span>
          <div className="game-room-tools">
            <button
              type="button"
              className="workspace-toggle"
              onClick={() => setLeftOpen((open) => !open)}
              aria-pressed={leftOpen}
            >
              <PanelLeft aria-hidden />
              <span>Peers</span>
            </button>
            <button
              type="button"
              className="workspace-toggle"
              onClick={() => setRightOpen((open) => !open)}
              aria-pressed={rightOpen}
            >
              <PanelRight aria-hidden />
              <span>Chat</span>
            </button>
            {onToggleTheme && (
              <button
                type="button"
                className="workspace-toggle"
                onClick={onToggleTheme}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              >
                {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
              </button>
            )}
          </div>
        </div>
        <div
          className={`game-room-layout ${leftOpen ? "" : "game-room-left-collapsed"} ${rightOpen ? "" : "game-room-right-collapsed"}`}
          style={
            {
              "--game-left-width": `${leftWidth}px`,
              "--game-right-width": `${rightWidth}px`
            } as React.CSSProperties
          }
        >
          {leftOpen && (
            <aside className="game-room-sidebar">
              <div className="game-room-title">
                <span className="game-room-icon">
                  <Gamepad2 aria-hidden />
                </span>
                <div>
                  <p className="section-eyebrow">GAME ROOM</p>
                  <h1>{gameName}</h1>
                </div>
              </div>
              <div className="game-room-code">
                <span>INVITE CODE</span>
                <strong>{normalizedCode}</strong>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => void copyInvite()}
                >
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                  {copied ? "Copied" : "Copy invite"}
                </button>
              </div>
              <div className="game-room-privacy">
                <ShieldCheck aria-hidden />
                <span>
                  Direct peer links when networks allow; no TURN relay is configured. The creator
                  hosts game state.
                </span>
              </div>
              <section className="game-player-list">
                <div className="section-heading">
                  <h2>
                    <Users aria-hidden /> Players
                  </h2>
                  <span>
                    {currentPlayers}/{maxPlayers}
                  </span>
                </div>
                <div className="game-player-items">
                  {players.map((player, index) => (
                    <div className="game-player" key={player.peerId}>
                      <span className={`player-token player-token-${index % 4}`} />
                      <span>{player.peerId === localPeerId ? "You" : `Player ${index + 1}`}</span>
                      <span className="player-presence">
                        {player.peerId === localPeerId || connectedIds.includes(player.peerId)
                          ? "Connected"
                          : "Linking"}
                      </span>
                    </div>
                  ))}
                  {Array.from({ length: Math.max(0, maxPlayers - currentPlayers) }, (_, index) => (
                    <div className="game-player game-player-empty" key={`empty-${index}`}>
                      Waiting for player
                    </div>
                  ))}
                </div>
              </section>
              {!gameState && isHost && (
                <div className="game-start-panel">
                  {gameId === "secret-word" && (
                    <label>
                      Secret word
                      <input
                        value={secretWord}
                        onChange={(event) => setSecretWord(event.target.value)}
                        maxLength={24}
                        placeholder="Choose a word"
                        autoComplete="off"
                      />
                    </label>
                  )}
                  {gameId === "category-round" && (
                    <label>
                      Category
                      <input
                        value={category}
                        onChange={(event) => setCategory(event.target.value)}
                        maxLength={48}
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    className="button button-primary game-create-button"
                    onClick={startGame}
                    disabled={
                      currentPlayers < (gameDefinition?.minPlayers ?? 2) ||
                      (gameId === "secret-word" && !secretWord.trim())
                    }
                  >
                    Start {gameName}
                  </button>
                </div>
              )}
              {!gameState && !isHost && (
                <p className="game-start-hint">
                  The room host will start the game when everyone is ready.
                </p>
              )}
            </aside>
          )}
          {leftOpen && (
            <button
              type="button"
              className="workspace-resizer workspace-resizer-left"
              aria-label="Resize peer panel"
              onPointerDown={(event) => beginResize("left", event)}
            />
          )}

          <section className="game-room-main">
            <div className="game-play-area">
              {gameState && gameId ? (
                <>
                  {hostDisconnected && (
                    <p className="game-host-disconnected" role="status">
                      This round is paused because the host left. Start a new room to play again.
                    </p>
                  )}
                  <GameBoard
                    gameId={gameId}
                    state={gameState}
                    playerId={localPeerId}
                    onAction={submitGameAction}
                  />
                </>
              ) : (
                <div className="game-wait-state">
                  <Gamepad2 aria-hidden />
                  <h2>Waiting for the room to fill</h2>
                  <p>Share the invite code. The game starts once enough players are connected.</p>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => void copyInvite()}
                  >
                    {copied ? <Check aria-hidden /> : <Copy aria-hidden />} Copy invite code
                  </button>
                </div>
              )}
            </div>
          </section>
          {rightOpen && (
            <button
              type="button"
              className="workspace-resizer workspace-resizer-right"
              aria-label="Resize chat panel"
              onPointerDown={(event) => beginResize("right", event)}
            />
          )}
          {rightOpen && (
            <aside className="game-room-right">
              <div className="game-room-lower">
                <section className="game-room-chat">
                  <div className="section-heading">
                    <h2>
                      <MessageCircle aria-hidden /> Room chat
                    </h2>
                    <span>{connectedIds.length + (localPeerId ? 1 : 0)} here</span>
                  </div>
                  <div
                    className="game-chat-log"
                    role="log"
                    aria-label="Room chat"
                    aria-live="polite"
                    ref={chatLogRef}
                  >
                    {messages.length === 0 && (
                      <p className="game-chat-empty">Say hello while players join.</p>
                    )}
                    {messages.map((message) => (
                      <div
                        className={`game-chat-message ${message.peerId === localPeerId ? "game-chat-message-own" : ""}`}
                        key={message.id}
                      >
                        <span className="game-chat-author">
                          {message.peerId === localPeerId ? "You" : "Player"}
                        </span>
                        <p className={message.kind === "sticker" ? "game-chat-sticker" : ""}>
                          {message.body}
                        </p>
                        <div className="game-chat-reactions">
                          {["👍", "❤️", "😂"].map((emoji) => {
                            const reactions =
                              message.reactions?.filter((item) => item.emoji === emoji) ?? [];
                            const active = reactions.some((item) => item.peerId === localPeerId);
                            return (
                              <button
                                type="button"
                                key={emoji}
                                aria-pressed={active}
                                onClick={() => toggleReaction(message, emoji)}
                                disabled={!connectedIds.length}
                              >
                                {emoji}
                                {reactions.length > 0 ? ` ${reactions.length}` : ""}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="game-chat-composer">
                    <div className="game-chat-stickers">
                      {CHAT_STICKERS.slice(0, 4).map(({ name, emoji }) => (
                        <button
                          type="button"
                          key={name}
                          onClick={() => sendMessage(emoji, "sticker")}
                          aria-label={`Send ${name} sticker`}
                          disabled={!connectedIds.length}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        sendMessage();
                      }}
                    >
                      <label className="sr-only" htmlFor="game-chat-draft">
                        Message the room
                      </label>
                      <input
                        id="game-chat-draft"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        maxLength={2000}
                        placeholder="Message everyone…"
                        disabled={!connectedIds.length}
                      />
                      <button
                        className="button button-primary"
                        type="submit"
                        disabled={!draft.trim() || !connectedIds.length}
                      >
                        <Send aria-hidden />
                        <span>Send</span>
                      </button>
                    </form>
                  </div>
                </section>
                <section className="game-room-files">
                  <div className="section-heading">
                    <h2>
                      <FileUp aria-hidden /> Share files
                    </h2>
                    <span>Peer-to-peer</span>
                  </div>
                  <div className="file-recipients">
                    {connectedIds.map((peerId, index) => (
                      <label key={peerId}>
                        <input
                          type="checkbox"
                          checked={selectedRecipients.includes(peerId)}
                          onChange={(event) =>
                            setSelectedRecipients((current) =>
                              event.target.checked
                                ? [...new Set([...current, peerId])]
                                : current.filter((id) => id !== peerId)
                            )
                          }
                        />
                        Player {index + 1}
                      </label>
                    ))}
                  </div>
                  <label className="button button-secondary game-file-pick">
                    <FileUp aria-hidden /> Choose files
                    <input
                      className="sr-only"
                      type="file"
                      multiple
                      onChange={(event) => {
                        void sendFiles(event.currentTarget.files);
                        event.currentTarget.value = "";
                      }}
                      disabled={!connectedIds.length}
                    />
                  </label>
                  {files.length > 0 && (
                    <p className="game-file-queued">
                      {files.length} files selected ·{" "}
                      {formatBytes(files.reduce((sum, file) => sum + file.size, 0))}
                    </p>
                  )}
                  <div className="game-transfer-list">
                    {transfers.slice(0, 3).map((transfer) => (
                      <div key={transfer.transferId}>
                        <span>{transfer.fileName}</span>
                        <small>{transfer.state}</small>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </aside>
          )}
        </div>
        <AnimatePresence>
          {error && (
            <motion.p
              className="error-banner"
              role="alert"
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>
      </motion.main>
    </MotionConfig>
  );
}

function parseRoomMessageWrapper(data: string): RoomMessage | null {
  try {
    const value: unknown = JSON.parse(data);
    if (
      typeof value !== "object" ||
      value === null ||
      !("type" in value) ||
      value.type !== "sharely-game" ||
      !("payload" in value)
    ) {
      return null;
    }
    return isRoomMessage(value.payload) ? value.payload : null;
  } catch {
    return null;
  }
}

function chooseHostId(localPeerId: string, localJoinedAt: number, peers: SignalPeer[]): string {
  const candidates = [
    ...peers,
    {
      peerId: localPeerId,
      publicKey: "",
      joinedAt: localJoinedAt
    }
  ];
  candidates.sort(
    (left, right) => left.joinedAt - right.joinedAt || left.peerId.localeCompare(right.peerId)
  );
  return candidates[0].peerId;
}

function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
