import {
  Check,
  Copy,
  Download,
  FilePlus2,
  Link as LinkIcon,
  MessageCircle,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Send,
  Sparkles,
  Upload,
  X
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoom, deleteRoom, validateRoom } from "./lib/api";
import { formatBytes, formatEta, formatSpeed } from "./lib/format";
import { createTransferRuntime, type TransferProgress, type TransferRuntime } from "./lib/fileTransfer";
import { addTransfer, listTransfers } from "./lib/history";
import { connectSignaling, type SignalingSession } from "./lib/signaling";
import { createPeerRuntime, handleSignal, type PeerRuntime } from "./lib/webrtc";
import type { ChatMessage, LocalTransfer, SignalPeer, SignalServerMessage } from "../shared/protocol";
import { isRoomCode, normalizeRoomCode } from "../shared/room";

type AppMode = "home" | "room";

export function App() {
  const routeRoom = useMemo(() => {
    const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9]{6})/);
    return match ? normalizeRoomCode(match[1]) : "";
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
  const signalingRef = useRef<SignalingSession | null>(null);
  const peerRef = useRef<PeerRuntime | null>(null);
  const transferRef = useRef<TransferRuntime | null>(null);
  const remotePeerRef = useRef<SignalPeer | null>(null);
  const filesRef = useRef<File[]>([]);
  const routeStartedRef = useRef(false);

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
    const signaling = await connectSignaling(code, handleSignalMessage, setStatus);
    signalingRef.current = signaling;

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
        await handleSignal(message, runtime, signaling, remotePeerRef.current?.peerId ?? message.from);
      } else if (message.type === "peer-left") {
        setStatus("Peer disconnected");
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
            persistTransferRecord
          );
          transferRef.current = transfer;
          setChannelReady(true);
          channel.onmessage = (event) => void transfer.handleMessage(event.data as string | ArrayBuffer);
          if (filesRef.current.length > 0) void transfer.sendFiles(filesRef.current);
        },
        setStatus
      );
      peerRef.current = runtime;
      while (pendingSignals.length > 0) {
        const pending = pendingSignals.shift()!;
        await handleSignal(pending, runtime, signaling, remotePeerRef.current?.peerId ?? peer.peerId);
      }
    }
  }

  async function sendSelectedFiles(selected: FileList | null) {
    const nextFiles = selected ? Array.from(selected) : [];
    filesRef.current = nextFiles;
    setFiles(nextFiles);
    if (transferRef.current && nextFiles.length > 0) await transferRef.current.sendFiles(nextFiles);
  }

  function sendChatMessage() {
    const body = chatDraft.trim();
    if (!body || !transferRef.current) return;
    const message = transferRef.current.sendChatMessage(body);
    setMessages((current) => [...current, message]);
    setChatDraft("");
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

  return (
    <main className="min-h-screen bg-paper text-ink">
      <section className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8">
        <Header status={status} />
        {mode === "home" && (
          <div className="grid flex-1 gap-5 lg:grid-cols-[1.1fr_0.9fr]">
            <section className="brutal-panel flex flex-col justify-between gap-8 bg-acid p-6 sm:p-8">
              <div>
                <p className="label">Private file transfer</p>
                <h1 className="mt-4 max-w-3xl text-5xl font-black leading-none sm:text-7xl">
                  Share anything. Privately.
                </h1>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <button className="primary-action bg-coral" onClick={startSender}>
                  <Upload aria-hidden /> Start sharing
                </button>
                <label className="primary-action cursor-pointer bg-sky">
                  <FilePlus2 aria-hidden /> Pick files
                  <input
                    className="sr-only"
                    type="file"
                    multiple
                    onChange={(event) => {
                      void startSender().then(() => sendSelectedFiles(event.currentTarget.files));
                    }}
                  />
                </label>
              </div>
            </section>
            <section className="brutal-panel bg-white p-5 sm:p-6">
              <p className="label">Join a room</p>
              <div className="mt-5 flex flex-col gap-3">
                <input
                  className="room-input"
                  value={joinCode}
                  maxLength={6}
                  onChange={(event) => setJoinCode(normalizeRoomCode(event.target.value))}
                  placeholder="ABC123"
                  aria-label="Room code"
                />
                <button className="secondary-action bg-violet text-white" onClick={() => void startReceiver()}>
                  <LinkIcon aria-hidden /> Join room
                </button>
              </div>
              <HistoryList history={history} />
            </section>
          </div>
        )}

        {mode !== "home" && (
          <div className="grid flex-1 gap-5 lg:grid-cols-[0.9fr_1.1fr]">
            <section className="brutal-panel bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="label">Private room</p>
                  <div className="room-code mt-3">{roomCode}</div>
                </div>
                <button className="icon-button" onClick={reset} aria-label="Start over">
                  <RotateCcw aria-hidden />
                </button>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-[auto_1fr]">
                {shareUrl && <div className="qr-box">{qr ? <img src={qr} alt="Room QR code" /> : <QrCode />}</div>}
                <div className="flex flex-col gap-3">
                  {shareUrl && (
                    <button className="secondary-action bg-sky" onClick={copyShareLink}>
                      {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy link"}
                    </button>
                  )}
                  <label className="secondary-action cursor-pointer bg-acid">
                    <FilePlus2 aria-hidden /> Send File
                    <input
                      className="sr-only"
                      type="file"
                      multiple
                      disabled={!channelReady}
                      onChange={(event) => void sendSelectedFiles(event.currentTarget.files)}
                    />
                  </label>
                </div>
              </div>
              <div className="mt-5 rounded-none border-4 border-ink bg-paper p-4">
                <div className="flex items-center gap-2 font-black">
                  <ShieldCheck aria-hidden className="h-5 w-5" /> Secure channel
                </div>
                <p className="mt-2 text-sm font-bold">{fingerprint || "Fingerprint appears after peer link."}</p>
              </div>
            </section>

            <section className="brutal-panel bg-white p-5 sm:p-6">
              <TransferPanel
                transfers={transfers}
                files={files}
                channelReady={channelReady}
                onSelectFiles={sendSelectedFiles}
                onPause={(transferId) => transferRef.current?.pause(transferId)}
                onResume={(transferId) => transferRef.current?.resume(transferId)}
                onCancel={(transferId) => transferRef.current?.cancel(transferId)}
              />
              <ChatPanel
                messages={messages}
                draft={chatDraft}
                channelReady={channelReady}
                onDraftChange={setChatDraft}
                onSend={sendChatMessage}
                onSmartDraft={generateSmartDraft}
              />
              <HistoryList history={history} compact />
            </section>
          </div>
        )}

        {error && (
          <div className="border-4 border-ink bg-coral p-4 font-black" role="alert">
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

  const active = transfers.find((transfer) => transfer.state === "transferring" || transfer.state === "offered");
  if (active) {
    return `I am ${active.direction === "sent" ? "sending" : "receiving"} ${active.fileName}. Current status: ${active.state}.`;
  }

  return "I am connected in this private Sharely room. Send a note here while the file transfer is running.";
}

function Header({ status }: { status: string }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b-4 border-ink pb-4">
      <div className="text-3xl font-black tracking-normal">SHARELY</div>
      <div className="flex items-center gap-2 border-4 border-ink bg-white px-3 py-2 font-black shadow-brutalSm">
        <span className="h-3 w-3 bg-acid ring-2 ring-ink" aria-hidden />
        <span role="status">{status}</span>
      </div>
    </header>
  );
}

function TransferPanel({
  transfers,
  files,
  channelReady,
  onSelectFiles,
  onPause,
  onResume,
  onCancel
}: {
  transfers: TransferProgress[];
  files: File[];
  channelReady: boolean;
  onSelectFiles(files: FileList | null): void;
  onPause(transferId: string): void;
  onResume(transferId: string): void;
  onCancel(transferId: string): void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="label">Transfers</p>
        <label className="mini-action cursor-pointer bg-acid">
          <FilePlus2 aria-hidden /> Send File
          <input
            className="sr-only"
            type="file"
            multiple
            disabled={!channelReady}
            onChange={(event) => onSelectFiles(event.currentTarget.files)}
          />
        </label>
      </div>
      <div className="mt-4 grid gap-3">
        {transfers.length === 0 && (
          <div className="border-4 border-ink bg-paper p-4">
            <h2 className="text-2xl font-black">Ready for files</h2>
            <p className="mt-1 font-bold">{channelReady ? `${files.length} queued` : "Waiting for secure channel"}</p>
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
    </div>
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
    <div className="border-4 border-ink bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-black">{transfer.fileName}</h2>
          <p className="mt-1 font-bold">
            {transfer.direction} - {formatBytes(done)} of {formatBytes(transfer.totalBytes)}
          </p>
        </div>
        <span className="border-4 border-ink bg-acid px-3 py-1 font-black uppercase">{transfer.state}</span>
      </div>
      <div
        className="mt-5 h-8 border-4 border-ink bg-white"
        role="progressbar"
        aria-label={`${transfer.fileName} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="h-full bg-violet" style={{ width: `${Math.min(100, percent)}%` }} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Metric label="Speed" value={formatSpeed(transfer.speed)} />
        <Metric label="ETA" value={formatEta(transfer.eta)} />
        <Metric label="Done" value={`${percent || 0}%`} />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        {transfer.direction === "sent" && transfer.state !== "complete" && transfer.state !== "cancelled" && (
          <>
            <button className="mini-action" onClick={() => onPause(transfer.transferId)}>
            <Pause aria-hidden /> Pause
            </button>
            <button className="mini-action" onClick={() => onResume(transfer.transferId)}>
              <Play aria-hidden /> Resume
            </button>
          </>
        )}
        {transfer.state !== "complete" && transfer.state !== "cancelled" && (
          <button className="mini-action bg-coral" onClick={() => onCancel(transfer.transferId)}>
            <X aria-hidden /> Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function ChatPanel({
  messages,
  draft,
  channelReady,
  onDraftChange,
  onSend,
  onSmartDraft
}: {
  messages: ChatMessage[];
  draft: string;
  channelReady: boolean;
  onDraftChange(value: string): void;
  onSend(): void;
  onSmartDraft(): void;
}) {
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="label flex items-center gap-2">
          <MessageCircle className="h-4 w-4" aria-hidden /> P2P chat
        </p>
        <button className="mini-action bg-sky" onClick={onSmartDraft} type="button">
          <Sparkles aria-hidden /> Smart draft
        </button>
      </div>
      <div className="mt-3 flex h-64 flex-col border-4 border-ink bg-paper">
        <div className="flex-1 space-y-2 overflow-y-auto p-3" role="log" aria-live="polite">
          {messages.length === 0 && (
            <p className="border-4 border-ink bg-white p-3 text-sm font-bold">
              Chat starts once the secure channel is ready. Messages travel peer-to-peer and are not stored on the
              server.
            </p>
          )}
          {messages.map((message) => (
            <div
              key={message.id}
              className={
                message.direction === "sent"
                  ? "ml-auto max-w-[85%] border-4 border-ink bg-acid p-3 font-bold"
                  : "mr-auto max-w-[85%] border-4 border-ink bg-white p-3 font-bold"
              }
            >
              <p>{message.body}</p>
              <p className="mt-1 text-xs uppercase">
                {message.direction} - {new Date(message.sentAt).toLocaleTimeString()}
              </p>
            </div>
          ))}
        </div>
        <div className="grid gap-2 border-t-4 border-ink bg-white p-3 sm:grid-cols-[1fr_auto]">
          <input
            className="min-h-12 border-4 border-ink bg-paper px-3 font-bold"
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSend();
            }}
            placeholder={channelReady ? "Type a private message" : "Waiting for secure channel"}
            aria-label="Chat message"
            disabled={!channelReady}
          />
          <button className="secondary-action bg-violet text-white" onClick={onSend} disabled={!channelReady}>
            <Send aria-hidden /> Send
          </button>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-4 border-ink bg-white p-3">
      <div className="text-xs font-black uppercase">{label}</div>
      <div className="mt-1 text-xl font-black">{value}</div>
    </div>
  );
}

function HistoryList({ history, compact = false }: { history: LocalTransfer[]; compact?: boolean }) {
  return (
    <div className={compact ? "mt-5" : "mt-8"}>
      <p className="label">Local history</p>
      <div className="mt-3 grid gap-2">
        {history.length === 0 && <p className="font-bold">No transfers on this browser yet.</p>}
        {history.slice(0, compact ? 3 : 6).map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3 border-4 border-ink bg-paper p-3">
            <div className="min-w-0">
              <div className="truncate font-black">{item.fileName}</div>
              <div className="text-sm font-bold">
                {item.direction} - {formatBytes(item.fileSize)}
              </div>
            </div>
            <Download className="h-5 w-5 shrink-0" aria-hidden />
          </div>
        ))}
      </div>
    </div>
  );
}
