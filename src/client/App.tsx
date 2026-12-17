import {
  Check,
  Copy,
  Download,
  FilePlus2,
  Gamepad2,
  Link as LinkIcon,
  MessageCircle,
  Moon,
  Pause,
  Play,
  QrCode,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Sun,
  X
} from "lucide-react";
import QRCode from "qrcode";
import { AnimatePresence, motion } from "motion/react";
import { PanelRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoom, deleteRoom, validateRoom } from "./lib/api";
import { formatBytes, formatEta, formatSpeed } from "./lib/format";
import {
  createTransferRuntime,
  type TransferProgress,
  type TransferRuntime
} from "./lib/fileTransfer";
import { addTransfer, listTransfers } from "./lib/history";
import { connectSignaling, type SignalingSession } from "./lib/signaling";
import { createPeerRuntime, handleSignal, type PeerRuntime } from "./lib/webrtc";
import { CHAT_REACTIONS, CHAT_STICKERS } from "./chatOptions";
import { GameRoom } from "./GameRoom";
import { GamesHome } from "./GamesHome";
import type {
  ChatMessage,
  LocalTransfer,
  SignalPeer,
  SignalServerMessage
} from "../shared/protocol";
import { isRoomCode, normalizeRoomCode } from "../shared/room";

type AppMode = "home" | "room";
type Theme = "light" | "dark";

export function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const routeRoom = useMemo(() => {
    const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9]{6})/);
    return match ? normalizeRoomCode(match[1]) : "";
  }, []);
  const gameRoute = useMemo(() => {
    if (window.location.pathname === "/games") return { page: "home" as const, roomCode: "" };
    const match = window.location.pathname.match(/^\/g\/([^/]+)\/?$/);
    return match ? { page: "room" as const, roomCode: normalizeRoomCode(match[1]) } : null;
  }, []);
  const [mode, setMode] = useState<AppMode>(routeRoom ? "room" : "home");
  const [roomCode, setRoomCode] = useState(routeRoom);
  const [roomToken, setRoomToken] = useState("");
  const [shareUrl, setShareUrl] = useState(routeRoom ? window.location.href : "");
  const [joinCode, setJoinCode] = useState(routeRoom);
  const [qr, setQr] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");
  const [transfers, setTransfers] = useState<TransferProgress[]>([]);
  const [fingerprint, setFingerprint] = useState("");
  const [history, setHistory] = useState<LocalTransfer[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [channelReady, setChannelReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [transfersOpen, setTransfersOpen] = useState(() =>
    window.matchMedia("(min-width: 768px)").matches
  );
  const [localPeerId, setLocalPeerId] = useState("");
  const signalingRef = useRef<SignalingSession | null>(null);
  const peerRef = useRef<PeerRuntime | null>(null);
  const transferRef = useRef<TransferRuntime | null>(null);
  const remotePeerRef = useRef<SignalPeer | null>(null);
  const filesRef = useRef<File[]>([]);
  const routeStartedRef = useRef(false);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    window.localStorage.setItem("sharely-theme", nextTheme);
    document.documentElement.dataset.mode = nextTheme;
    document.documentElement.classList.toggle("dark", nextTheme === "dark");
    setTheme(nextTheme);
  }

  useEffect(() => {
    document.documentElement.dataset.mode = theme;
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    void listTransfers().then(setHistory);
  }, []);

  useEffect(() => {
    if (shareUrl) void QRCode.toDataURL(shareUrl, { margin: 1, width: 220 }).then(setQr);
  }, [shareUrl]);

  useEffect(() => {
    if (routeRoom && !routeStartedRef.current) {
      routeStartedRef.current = true;
      void startReceiver(routeRoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeRoom]);

  async function startSender() {
    try {
      setError("");
      setStatus("Creating private room");
      const room = await createRoom();
      setRoomCode(room.roomCode);
      setRoomToken(room.roomToken);
      setShareUrl(room.shareUrl);
      setMode("room");
      await connect(room.roomCode);
      window.history.replaceState({}, "", `/r/${room.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Room creation failed.");
    }
  }

  async function startReceiver(code = joinCode) {
    try {
      setError("");
      const normalized = normalizeRoomCode(code);
      if (!isRoomCode(normalized)) throw new Error("Enter a valid 6-character room code.");
      setStatus("Checking room");
      const room = await validateRoom(normalized);
      if (!room.exists) throw new Error("Room not found or expired.");
      setRoomCode(normalized);
      setShareUrl(`${window.location.origin}/r/${normalized}`);
      setMode("room");
      await connect(normalized);
      window.history.replaceState({}, "", `/r/${normalized}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join the room.");
    }
  }

  async function connect(code: string) {
    let runtime: PeerRuntime | undefined;
    const pendingSignals: SignalServerMessage[] = [];
    const signaling = await connectSignaling(code, handleSignalMessage, setStatus, (err) =>
      setError(err.message)
    );
    signalingRef.current = signaling;
    setLocalPeerId(signaling.peerId);

    async function handleSignalMessage(message: SignalServerMessage) {
      if (message.type === "joined") {
        setStatus(message.peers.length ? "Peer found" : "Waiting for peer");
        const target = message.peers[0];
        if (target) await startPeer(target, false);
      } else if (message.type === "peer-joined") {
        await startPeer(message.peer, true);
      } else if (
        message.type === "offer" ||
        message.type === "answer" ||
        message.type === "ice-candidate"
      ) {
        if (!runtime) {
          pendingSignals.push(message);
          return;
        }
        await handleSignal(
          message,
          runtime,
          signaling,
          remotePeerRef.current?.peerId ?? message.from
        );
      } else if (message.type === "peer-left") {
        setStatus("Peer disconnected");
        setChannelReady(false);
      } else if (message.type === "error") {
        setError(message.message);
      }
    }

    async function startPeer(peer: SignalPeer, shouldCreateOffer: boolean) {
      if (runtime) return;
      remotePeerRef.current = peer;
      setStatus("Building encrypted peer link");
      runtime = await createPeerRuntime(
        shouldCreateOffer,
        signaling.keys,
        signaling,
        peer,
        (channel, session) => {
          setFingerprint(session.fingerprint);
          setStatus("Secure channel ready");
          const transfer = createTransferRuntime(
            channel,
            session.aesKey,
            signaling.peerId,
            peer.peerId,
            updateTransfer,
            saveDownload,
            (message) => {
              setMessages((current) => [...current, message]);
            },
            (update) => {
              setMessages((current) =>
                applyChatReaction(current, update.messageId, update.reaction, update.active)
              );
            },
            persistTransferRecord
          );
          transferRef.current = transfer;
          setChannelReady(true);
          channel.onmessage = (event) =>
            void transfer.handleMessage(event.data as string | ArrayBuffer);
          channel.onclose = () => {
            if (signalingRef.current !== signaling) return;
            setChannelReady(false);
            setStatus("Peer disconnected");
          };
          if (filesRef.current.length > 0) {
            void transfer.sendFiles(filesRef.current).catch((err: unknown) => {
              setError(err instanceof Error ? err.message : "Could not send the queued files.");
            });
          }
        },
        setStatus
      );
      peerRef.current = runtime;
      while (pendingSignals.length > 0) {
        const pending = pendingSignals.shift()!;
        await handleSignal(
          pending,
          runtime,
          signaling,
          remotePeerRef.current?.peerId ?? peer.peerId
        );
      }
    }
  }

  async function sendSelectedFiles(selected: FileList | File[] | null) {
    const nextFiles = selected ? Array.from(selected) : [];
    filesRef.current = nextFiles;
    setFiles(nextFiles);
    if (channelReady && transferRef.current && nextFiles.length > 0) {
      try {
        await transferRef.current.sendFiles(nextFiles);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not send the selected files.");
      }
    }
  }

  function sendChatMessage(body = chatDraft, kind: ChatMessage["kind"] = "text") {
    const normalizedBody = body.trim();
    if (!normalizedBody || !transferRef.current) return;
    try {
      const message = transferRef.current.sendChatMessage(normalizedBody, kind);
      setMessages((current) => [...current, message]);
      if (body === chatDraft) setChatDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the message.");
    }
  }

  function toggleChatReaction(messageId: string, emoji: string) {
    const message = messages.find((item) => item.id === messageId);
    const peerId = signalingRef.current?.peerId;
    if (!message || !peerId || !transferRef.current) return;

    const active = !message.reactions?.some(
      (reaction) => reaction.emoji === emoji && reaction.peerId === peerId
    );
    try {
      transferRef.current.setChatReaction(messageId, emoji, active);
      setMessages((current) => applyChatReaction(current, messageId, { emoji, peerId }, active));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the reaction.");
    }
  }

  function generateSmartDraft() {
    const draft = buildSmartDraft(filesRef.current, transfers);
    setChatDraft(draft);
  }

  function updateTransfer(next: TransferProgress) {
    setTransfers((current) => {
      const index = current.findIndex((item) => item.transferId === next.transferId);
      if (index === -1) return [next, ...current];
      const updated = [...current];
      updated[index] = next;
      return updated;
    });
  }

  function saveDownload(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function persistTransferRecord(transfer: {
    direction: "sent" | "received";
    fileName: string;
    fileSize: number;
    mimeType: string;
    hash: string;
  }) {
    await addTransfer({
      id: crypto.randomUUID(),
      direction: transfer.direction,
      fileName: transfer.fileName,
      fileSize: transfer.fileSize,
      mimeType: transfer.mimeType,
      hash: transfer.hash,
      roomCode,
      timestamp: Date.now(),
      status: "completed"
    });
    setHistory(await listTransfers());
  }

  function reset() {
    if (roomCode && roomToken) void deleteRoom(roomCode, roomToken);
    signalingRef.current?.close();
    peerRef.current?.connection.close();
    signalingRef.current = null;
    peerRef.current = null;
    transferRef.current = null;
    remotePeerRef.current = null;
    setMode("home");
    setRoomCode("");
    setRoomToken("");
    setShareUrl("");
    setQr("");
    filesRef.current = [];
    setFiles([]);
    setTransfers([]);
    setMessages([]);
    setChatDraft("");
    setChannelReady(false);
    setLocalPeerId("");
    setFingerprint("");
    setStatus("Ready");
    setError("");
    window.history.replaceState({}, "", "/");
  }

  async function copyShareLink() {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }

  if (gameRoute) {
    return (
      <main className="app-shell">
        <section className="app-frame">
          <Header status={status} theme={theme} onToggleTheme={toggleTheme} />
          {gameRoute.page === "home" ? (
            <GamesHome onEnterRoom={(code) => window.location.assign(`/g/${code}`)} />
          ) : (
            <GameRoom
              roomCode={gameRoute.roomCode}
              onBack={() => window.location.assign("/games")}
              theme={theme}
              onToggleTheme={toggleTheme}
            />
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <section className="app-frame">
        <Header
          status={status}
          theme={theme}
          onToggleTheme={toggleTheme}
          roomCode={mode === "room" ? roomCode : ""}
          transfersOpen={transfersOpen}
          onToggleTransfers={() => setTransfersOpen((open) => !open)}
        />
        {mode === "home" && (
          <div className="home-page">
            <section className="home-hero">
              <div className="hero-copy">
                <p className="eyebrow">
                  <span className="eyebrow-dot" />
                  PRIVATE BY DESIGN
                </p>
                <h1>A private room for the things you share.</h1>
                <p className="hero-description">
                  Talk one-to-one and send files directly between browsers. No account, no upload,
                  no feed to keep up with.
                </p>
                <div className="hero-actions">
                  <button className="button button-primary" onClick={startSender}>
                    <MessageCircle aria-hidden /> Create a room
                  </button>
                  <a className="button button-secondary" href="/games">
                    <Gamepad2 aria-hidden /> Play together
                  </a>
                  <label className="button button-secondary">
                    <FilePlus2 aria-hidden /> Start with a file
                    <input
                      className="sr-only"
                      type="file"
                      multiple
                      onChange={(event) => {
                        const selected = Array.from(event.currentTarget.files ?? []);
                        event.currentTarget.value = "";
                        void startSender().then(() => sendSelectedFiles(selected));
                      }}
                    />
                  </label>
                </div>
                <div className="hero-assurances">
                  <span>
                    <ShieldCheck aria-hidden /> Direct peer connection
                  </span>
                  <span>
                    <MessageCircle aria-hidden /> Messages are session-only
                  </span>
                </div>
              </div>
              <div className="peer-illustration" aria-label="A direct connection between two peers">
                <div className="illustration-topline">
                  <span>
                    SHARELY <span className="illustration-separator">/</span> PRIVATE ROOM
                  </span>
                  <span className="illustration-status">
                    <span /> READY
                  </span>
                </div>
                <div className="peer-connection">
                  <div className="peer-node">
                    <span className="peer-avatar">Y</span>
                    <span className="peer-caption">You</span>
                  </div>
                  <div className="connection-line">
                    <span className="connection-label">DIRECT · ENCRYPTED</span>
                    <span className="connection-line-inner">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                  <div className="peer-node">
                    <span className="peer-avatar peer-avatar-guest">
                      <MessageCircle aria-hidden />
                    </span>
                    <span className="peer-caption">Your peer</span>
                  </div>
                </div>
                <div className="illustration-note">
                  <span className="illustration-file-icon">
                    <FilePlus2 aria-hidden />
                  </span>
                  <span>
                    <strong>Files stay between you</strong>
                    <small>Shared directly, never stored here</small>
                  </span>
                  <ShieldCheck className="illustration-shield" aria-hidden />
                </div>
              </div>
            </section>
            <div className="home-secondary">
              <section className="join-panel">
                <div className="section-eyebrow">HAVE AN INVITE?</div>
                <h2>Join a room</h2>
                <p>Enter the 6-character code shared with you.</p>
                <form
                  className="join-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void startReceiver();
                  }}
                >
                  <label className="sr-only" htmlFor="join-room-code">
                    Room code
                  </label>
                  <input
                    id="join-room-code"
                    className="room-code-input"
                    value={joinCode}
                    maxLength={6}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => setJoinCode(normalizeRoomCode(event.target.value))}
                    placeholder="ABC123"
                  />
                  <button className="button button-primary join-button" type="submit">
                    Join room <LinkIcon aria-hidden />
                  </button>
                </form>
              </section>
              <section className="recent-panel">
                <div className="recent-heading">
                  <div>
                    <div className="section-eyebrow">ON THIS DEVICE</div>
                    <h2>Recent transfers</h2>
                  </div>
                  <span className="local-only-badge">Stored locally</span>
                </div>
                <HistoryList history={history} />
              </section>
            </div>
            <p className="home-footnote">
              <ShieldCheck aria-hidden /> Room links expire automatically. Messages are not saved.
            </p>
          </div>
        )}

        {mode !== "home" && (
          <div className={`room-layout ${transfersOpen ? "room-layout-with-transfers" : ""}`}>
            <AnimatePresence>
              {transfersOpen && (
                <motion.aside
                  className="room-sidebar"
                  initial={{ opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 18 }}
                  transition={{ duration: 0.18 }}
                >
                  <div className="room-sidebar-heading">
                    <div>
                      <p className="section-eyebrow">PRIVATE ROOM</p>
                      <h2>Room details</h2>
                    </div>
                    <button className="icon-button" onClick={reset} aria-label="Leave room">
                      <X aria-hidden />
                    </button>
                  </div>
                  <div className="room-invite-card">
                    <div className="room-code-label">ROOM CODE</div>
                    <div className="room-code">{roomCode}</div>
                    {shareUrl && (
                      <div className="invite-details">
                        <div className="qr-box">
                          {qr ? (
                            <img src={qr} alt="QR code to join this room" />
                          ) : (
                            <QrCode aria-hidden />
                          )}
                        </div>
                        <div className="invite-copy">
                          <p>Share this link or scan the code to invite your peer.</p>
                          <button
                            className="button button-secondary copy-button"
                            onClick={copyShareLink}
                          >
                            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                            {copied ? "Link copied" : "Copy invite link"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="privacy-note">
                    <ShieldCheck aria-hidden />
                    <div>
                      <strong>
                        {channelReady ? "Peer connection is ready" : "Waiting for your peer"}
                      </strong>
                      <p>{fingerprint || "Messages and files travel directly between browsers."}</p>
                    </div>
                  </div>
                  <TransferPanel
                    transfers={transfers}
                    files={files}
                    channelReady={channelReady}
                    onPause={(transferId) => transferRef.current?.pause(transferId)}
                    onResume={(transferId) => transferRef.current?.resume(transferId)}
                    onCancel={(transferId) => transferRef.current?.cancel(transferId)}
                  />
                  <HistoryList history={history} compact />
                </motion.aside>
              )}
            </AnimatePresence>

            <section className="conversation-panel">
              <ChatPanel
                messages={messages}
                draft={chatDraft}
                channelReady={channelReady}
                localPeerId={localPeerId}
                onDraftChange={setChatDraft}
                onSend={sendChatMessage}
                onSmartDraft={generateSmartDraft}
                onToggleReaction={toggleChatReaction}
                onSelectFiles={sendSelectedFiles}
              />
            </section>
          </div>
        )}

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
      </section>
    </main>
  );
}

function buildSmartDraft(files: File[], transfers: TransferProgress[]): string {
  if (files.length > 0) {
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    const names = files
      .slice(0, 3)
      .map((file) => file.name)
      .join(", ");
    const more = files.length > 3 ? ` and ${files.length - 3} more` : "";
    return `Sharing ${files.length} file${files.length === 1 ? "" : "s"} (${formatBytes(totalBytes)}): ${names}${more}. Please confirm once the download finishes.`;
  }

  const active = transfers.find(
    (transfer) => transfer.state === "transferring" || transfer.state === "offered"
  );
  if (active) {
    return `I am ${active.direction === "sent" ? "sending" : "receiving"} ${active.fileName}. Current status: ${active.state}.`;
  }

  return "I am connected in this private Sharely room. Send a note here while the file transfer is running.";
}

function Header({
  status,
  theme,
  onToggleTheme,
  roomCode = "",
  transfersOpen = false,
  onToggleTransfers
}: {
  status: string;
  theme: Theme;
  onToggleTheme(): void;
  roomCode?: string;
  transfersOpen?: boolean;
  onToggleTransfers?: () => void;
}) {
  const statusText = status.toLowerCase();
  const statusTone = statusText.includes("disconnected")
    ? "status-offline"
    : statusText.includes("ready") || statusText.includes("secure")
      ? "status-ready"
      : "status-pending";

  return (
    <header className="app-header">
      <a className="brand" href="/" aria-label="Sharely home">
        <span className="brand-mark" aria-hidden="true">
          s
        </span>
        <span>sharely</span>
      </a>
      <div className="header-controls">
        {roomCode && (
          <>
            <button
              className="room-header-code"
              type="button"
              aria-label={`Copy room code ${roomCode}`}
              onClick={() =>
                void navigator.clipboard?.writeText(`${window.location.origin}/r/${roomCode}`)
              }
            >
              /r/{roomCode}
            </button>
            {onToggleTransfers && (
              <button
                className="workspace-toggle"
                type="button"
                onClick={onToggleTransfers}
                aria-pressed={transfersOpen}
                aria-label="Transfers"
              >
                <PanelRight aria-hidden />
                <span>Transfers</span>
              </button>
            )}
          </>
        )}
        <div className="connection-status">
          <span className={`status-indicator ${statusTone}`} aria-hidden="true" />
          <span role="status">{status}</span>
        </div>
        <button
          className="theme-toggle"
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          aria-pressed={theme === "dark"}
        >
          {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
          <span>{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
      </div>
    </header>
  );
}

function getInitialTheme(): Theme {
  const savedTheme =
    document.documentElement.dataset.mode ?? window.localStorage.getItem("sharely-theme");
  if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function TransferPanel({
  transfers,
  files,
  channelReady,
  onPause,
  onResume,
  onCancel
}: {
  transfers: TransferProgress[];
  files: File[];
  channelReady: boolean;
  onPause(transferId: string): void;
  onResume(transferId: string): void;
  onCancel(transferId: string): void;
}) {
  return (
    <section className="transfer-panel">
      <div className="section-heading">
        <h2>Files in this room</h2>
        {transfers.length > 0 && <span className="item-count">{transfers.length}</span>}
      </div>
      <div className="transfer-list">
        {transfers.length === 0 && (
          <div className="empty-files">
            <span className="empty-files-icon">
              <FilePlus2 aria-hidden />
            </span>
            <p>
              {files.length > 0
                ? `${files.length} file${files.length === 1 ? "" : "s"} queued for the peer.`
                : channelReady
                  ? "Files shared in this workspace will appear here."
                  : "Attach files in the conversation while your peer connects."}
            </p>
          </div>
        )}
        {transfers.map((transfer) => (
          <TransferCard
            key={transfer.transferId}
            transfer={transfer}
            onPause={onPause}
            onResume={onResume}
            onCancel={onCancel}
          />
        ))}
      </div>
    </section>
  );
}

function TransferCard({
  transfer,
  onPause,
  onResume,
  onCancel
}: {
  transfer: TransferProgress;
  onPause(transferId: string): void;
  onResume(transferId: string): void;
  onCancel(transferId: string): void;
}) {
  const done = Math.max(transfer.sentBytes, transfer.receivedBytes);
  const percent = transfer.totalBytes > 0 ? Math.round((done / transfer.totalBytes) * 100) : 100;
  return (
    <article className="transfer-card">
      <div className="transfer-card-heading">
        <div className="transfer-file-icon">
          <FilePlus2 aria-hidden />
        </div>
        <div className="transfer-file-meta">
          <h3 title={transfer.fileName}>{transfer.fileName}</h3>
          <p>
            {formatBytes(done)} of {formatBytes(transfer.totalBytes)} · {transfer.direction}
          </p>
        </div>
        <span className="transfer-state">{transfer.state}</span>
      </div>
      <div
        className="transfer-progress-track"
        role="progressbar"
        aria-label={`${transfer.fileName} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="transfer-progress-fill" style={{ width: `${Math.min(100, percent)}%` }} />
      </div>
      <div className="transfer-metrics">
        <Metric label="Speed" value={formatSpeed(transfer.speed)} />
        <Metric label="ETA" value={formatEta(transfer.eta)} />
        <Metric label="Done" value={`${percent || 0}%`} />
      </div>
      <div className="transfer-actions">
        {transfer.direction === "sent" &&
          transfer.state !== "complete" &&
          transfer.state !== "cancelled" && (
            <>
              <button className="subtle-button" onClick={() => onPause(transfer.transferId)}>
                <Pause aria-hidden /> Pause
              </button>
              <button className="subtle-button" onClick={() => onResume(transfer.transferId)}>
                <Play aria-hidden /> Resume
              </button>
            </>
          )}
        {transfer.state !== "complete" && transfer.state !== "cancelled" && (
          <button
            className="subtle-button danger-button"
            onClick={() => onCancel(transfer.transferId)}
          >
            <X aria-hidden /> Cancel
          </button>
        )}
      </div>
    </article>
  );
}

function ChatPanel({
  messages,
  draft,
  channelReady,
  localPeerId,
  onDraftChange,
  onSend,
  onSmartDraft,
  onToggleReaction,
  onSelectFiles
}: {
  messages: ChatMessage[];
  draft: string;
  channelReady: boolean;
  localPeerId: string;
  onDraftChange(value: string): void;
  onSend(body?: string, kind?: ChatMessage["kind"]): void;
  onSmartDraft(): void;
  onToggleReaction(messageId: string, emoji: string): void;
  onSelectFiles(files: File[] | null): void;
}) {
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages]);

  return (
    <div className="chat-panel">
      <div className="chat-header">
        <div>
          <div className="chat-title-row">
            <span className="chat-title-icon">
              <MessageCircle aria-hidden />
            </span>
            <h2>Conversation</h2>
            {channelReady && <span className="connected-badge">Connected</span>}
          </div>
          <p className="chat-subtitle" role="status">
            {channelReady
              ? "Your messages travel directly between browsers."
              : "This room is ready when your peer joins."}
          </p>
        </div>
        <button
          className="smart-draft-button"
          onClick={onSmartDraft}
          type="button"
          disabled={!channelReady}
        >
          <Sparkles aria-hidden /> Suggest a note
        </button>
      </div>
      <div className="chat-surface">
        <div
          ref={logRef}
          className="message-log"
          role="log"
          aria-label="Chat messages"
          aria-live="polite"
        >
          {messages.length === 0 && (
            <div className="chat-empty-state">
              <span className="empty-chat-icon">
                <MessageCircle aria-hidden />
              </span>
              <h3>{channelReady ? "You’re connected." : "Your room is ready."}</h3>
              <p>
                {channelReady
                  ? "Say hello, share a sticker, or send a file to get started."
                  : "Messages and files will move directly between you and your peer."}
              </p>
            </div>
          )}
          {messages.map((message) => (
            <div
              key={message.id}
              className={
                message.direction === "sent"
                  ? "message-row message-row-sent"
                  : "message-row message-row-received"
              }
            >
              <p
                className={
                  message.kind === "sticker" ? "message-body sticker-body" : "message-body"
                }
              >
                {message.body}
              </p>
              <p className="message-time">
                {message.direction === "sent" ? "You" : "Peer"} ·{" "}
                {new Date(message.sentAt).toLocaleTimeString()}
              </p>
              <div className="reaction-list">
                {CHAT_REACTIONS.map((reaction) => {
                  const emoji = reaction.emoji;
                  const reactions = message.reactions?.filter((item) => item.emoji === emoji) ?? [];
                  const active = reactions.some((item) => item.peerId === localPeerId);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      className={`reaction-button ${active ? "reaction-active" : ""}`}
                      aria-label={`React ${reaction.name} to a ${message.direction === "sent" ? "message you sent" : "peer message"}`}
                      aria-pressed={active}
                      onClick={() => onToggleReaction(message.id, emoji)}
                      disabled={!channelReady}
                    >
                      {reaction.emoji} {reactions.length > 0 && reactions.length}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="composer">
          <div className="composer-tools">
            <label className="attach-button">
              <FilePlus2 aria-hidden /> <span>Attach files</span>
              <input
                className="sr-only"
                type="file"
                multiple
                onChange={(event) => {
                  const selected = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = "";
                  onSelectFiles(selected);
                }}
              />
            </label>
            <span className="sticker-label">
              <Smile aria-hidden /> Stickers
            </span>
            {CHAT_STICKERS.map(({ name, emoji: sticker }) => (
              <button
                key={name}
                type="button"
                className="sticker-button"
                aria-label={`Send ${name} sticker`}
                onClick={() => onSend(sticker, "sticker")}
                disabled={!channelReady}
              >
                {sticker}
              </button>
            ))}
          </div>
          <div className="composer-row">
            <label className="sr-only" htmlFor="chat-draft">
              Message
            </label>
            <textarea
              id="chat-draft"
              className="message-input"
              value={draft}
              maxLength={2000}
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  onSend();
                }
              }}
              placeholder="Write a message…"
              aria-label="Chat message"
              disabled={!channelReady}
            />
            <button
              className="send-button"
              onClick={() => onSend()}
              disabled={!channelReady || !draft.trim()}
            >
              <span>Send</span>
              <Send aria-hidden />
            </button>
          </div>
          <p className="composer-hint">
            Enter to send <span>·</span> Shift + Enter for a new line
          </p>
        </div>
      </div>
    </div>
  );
}

function applyChatReaction(
  messages: ChatMessage[],
  messageId: string,
  reaction: { emoji: string; peerId: string },
  active: boolean
): ChatMessage[] {
  return messages.map((message) => {
    if (message.id !== messageId) return message;
    const remaining = (message.reactions ?? []).filter(
      (item) => item.emoji !== reaction.emoji || item.peerId !== reaction.peerId
    );
    return {
      ...message,
      reactions: active ? [...remaining, reaction] : remaining
    };
  });
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="transfer-metric">
      <div>{label}</div>
      <strong>{value}</strong>
    </div>
  );
}

function HistoryList({
  history,
  compact = false
}: {
  history: LocalTransfer[];
  compact?: boolean;
}) {
  return (
    <section className={compact ? "history-list history-list-compact" : "history-list"}>
      {compact && <h2>Recent transfers</h2>}
      <div className="history-items">
        {history.length === 0 && (
          <p className="history-empty">
            {compact ? "Completed transfers will appear here." : "No transfers on this device yet."}
          </p>
        )}
        {history.slice(0, compact ? 3 : 6).map((item) => (
          <div key={item.id} className="history-item">
            <span className="history-file-icon">
              <Download aria-hidden />
            </span>
            <div className="history-item-copy">
              <div className="history-filename" title={item.fileName}>
                {item.fileName}
              </div>
              <div>
                {item.direction} · {formatBytes(item.fileSize)}
              </div>
            </div>
            <span className="history-complete">
              <Check aria-hidden />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
