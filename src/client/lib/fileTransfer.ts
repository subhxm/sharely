import { CHUNK_SIZE_BYTES } from "../../shared/constants";
import type { ChatMessage, ChatReactionUpdate, TransferControl } from "../../shared/protocol";
import { decryptChunk, encryptChunk, sha256Hex } from "./crypto";

export type TransferDirection = "sent" | "received";
export type TransferState =
  | "offered"
  | "transferring"
  | "paused"
  | "complete"
  | "failed"
  | "cancelled"
  | "rejected";

export interface TransferProgress {
  transferId: string;
  fileName: string;
  totalBytes: number;
  sentBytes: number;
  receivedBytes: number;
  speed: number;
  eta: number;
  state: TransferState;
  direction: TransferDirection;
  senderPeerId: string;
  receiverPeerId: string;
  chunkIndex: number;
  chunks: number;
}

export interface CompletedTransfer {
  transferId: string;
  direction: TransferDirection;
  fileName: string;
  fileSize: number;
  mimeType: string;
  hash: string;
}

export interface TransferRuntime {
  pause(transferId: string): void;
  resume(transferId: string): void;
  cancel(transferId: string): void;
  sendFiles(files: File[]): Promise<void>;
  sendChatMessage(body: string, kind?: ChatMessage["kind"], messageId?: string): ChatMessage;
  setChatReaction(messageId: string, emoji: string, active: boolean): void;
  handleMessage(data: string | ArrayBuffer): Promise<void>;
}

type ProgressHandler = (progress: TransferProgress) => void;
type DownloadHandler = (file: Blob, name: string, hash: string, transferId: string) => void;
type ChatHandler = (message: ChatMessage) => void;
type CompleteHandler = (transfer: CompletedTransfer) => void;

interface IncomingFile {
  meta: Extract<TransferControl, { type: "file-offer" }>;
  chunks: ArrayBuffer[];
  receivedBytes: number;
  startedAt: number;
}

interface OutgoingFile {
  transferId: string;
  file: File;
  hash: string;
  chunks: number;
  sentBytes: number;
  startedAt: number;
  state: TransferState;
  accepted?: () => void;
  rejected?: (reason: string) => void;
}

export function createTransferRuntime(
  channel: RTCDataChannel,
  aesKey: CryptoKey,
  localPeerId: string,
  remotePeerId: string,
  onProgress: ProgressHandler,
  onDownload: DownloadHandler,
  onChatMessage: ChatHandler,
  onChatReaction: (update: ChatReactionUpdate) => void,
  onComplete: CompleteHandler
): TransferRuntime {
  const incoming = new Map<string, IncomingFile>();
  const outgoing = new Map<string, OutgoingFile>();

  async function sendFiles(files: File[]): Promise<void> {
    for (const file of files) {
      const transferId = crypto.randomUUID();
      const hash = await sha256Hex(file);
      const chunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));
      const record: OutgoingFile = {
        transferId,
        file,
        hash,
        chunks,
        sentBytes: 0,
        startedAt: performance.now(),
        state: "offered"
      };
      outgoing.set(transferId, record);
      sendControl({
        type: "file-offer",
        transferId,
        name: file.name,
        size: file.size,
        mime: file.type,
        chunks,
        hash,
        senderPeerId: localPeerId,
        receiverPeerId: remotePeerId
      });
      emitOutgoing(record, 0, "offered");

      const accepted = await waitForAcceptance(record);
      if (!accepted || record.state === "cancelled") continue;

      sendControl({ type: "file-start", transferId });
      record.startedAt = performance.now();
      await sendFileChunks(record);
    }
  }

  async function sendFileChunks(record: OutgoingFile): Promise<void> {
    const { file, transferId, chunks } = record;
    for (let chunkIndex = 0; chunkIndex < chunks; chunkIndex += 1) {
      while (record.state === "paused") await sleep(150);
      if (record.state === "cancelled") {
        sendControl({ type: "file-cancel", transferId });
        return;
      }

      const start = chunkIndex * CHUNK_SIZE_BYTES;
      const chunk = await file.slice(start, start + CHUNK_SIZE_BYTES).arrayBuffer();
      const encrypted = await encryptChunk(aesKey, chunk, transferId, chunkIndex);
      sendControl({ type: "file-chunk", transferId, chunkIndex });
      channel.send(encodeDataMessage(transferId, chunkIndex, encrypted));
      record.sentBytes += chunk.byteLength;
      emitOutgoing(record, chunkIndex + 1, "transferring");
      await waitForBufferedAmount(channel);
    }

    sendControl({ type: "file-complete", transferId, hash: record.hash });
    emitOutgoing(record, chunks, "complete");
    onComplete({
      transferId,
      direction: "sent",
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type,
      hash: record.hash
    });
    outgoing.delete(transferId);
  }

  async function handleMessage(data: string | ArrayBuffer): Promise<void> {
    if (typeof data === "string") {
      await handleControl(JSON.parse(data) as TransferControl);
      return;
    }

    const packet = decodeDataMessage(data);
    const record = incoming.get(packet.transferId);
    if (!record) return;

    const decrypted = await decryptChunk(
      aesKey,
      packet.payload,
      packet.transferId,
      packet.chunkIndex
    );
    record.chunks[packet.chunkIndex] = decrypted;
    record.receivedBytes += decrypted.byteLength;
    emitIncoming(
      record,
      packet.chunkIndex + 1,
      record.receivedBytes >= record.meta.size ? "complete" : "transferring"
    );

    if (record.receivedBytes >= record.meta.size) {
      const blob = new Blob(record.chunks, {
        type: record.meta.mime || "application/octet-stream"
      });
      const hash = await sha256Hex(blob);
      if (hash !== record.meta.hash) {
        emitIncoming(record, packet.chunkIndex + 1, "failed");
        incoming.delete(packet.transferId);
        return;
      }
      onDownload(blob, record.meta.name, hash, packet.transferId);
      onComplete({
        transferId: packet.transferId,
        direction: "received",
        fileName: record.meta.name,
        fileSize: blob.size,
        mimeType: blob.type,
        hash
      });
      incoming.delete(packet.transferId);
    }
  }

  async function handleControl(message: TransferControl): Promise<void> {
    if (message.type === "chat-message") {
      onChatMessage({
        id: message.id,
        body: message.body,
        sentAt: message.sentAt,
        direction: "received",
        kind: message.kind ?? "text"
      });
      return;
    }

    if (message.type === "chat-reaction") {
      onChatReaction({
        messageId: message.messageId,
        reaction: { emoji: message.emoji, peerId: message.peerId },
        active: message.active
      });
      return;
    }

    if (message.type === "file-offer") {
      incoming.set(message.transferId, {
        meta: message,
        chunks: Array.from({ length: message.chunks }),
        receivedBytes: 0,
        startedAt: performance.now()
      });
      sendControl({ type: "file-accept", transferId: message.transferId });
      emitIncoming(incoming.get(message.transferId)!, 0, "offered");
      return;
    }

    if (message.type === "file-accept") {
      const record = outgoing.get(message.transferId);
      record?.accepted?.();
      return;
    }

    if (message.type === "file-reject") {
      const record = outgoing.get(message.transferId);
      if (!record) return;
      record.rejected?.(message.reason);
      emitOutgoing(record, 0, "rejected");
      outgoing.delete(message.transferId);
      return;
    }

    if (message.type === "file-start") {
      const record = incoming.get(message.transferId);
      if (record) emitIncoming(record, 0, "transferring");
      return;
    }

    if (message.type === "transfer-paused") {
      const record = incoming.get(message.transferId);
      if (record) emitIncoming(record, progressChunk(record), "paused");
      return;
    }

    if (message.type === "transfer-resumed") {
      const record = incoming.get(message.transferId);
      if (record) emitIncoming(record, progressChunk(record), "transferring");
      return;
    }

    if (message.type === "file-cancel") {
      const incomingRecord = incoming.get(message.transferId);
      if (incomingRecord) {
        emitIncoming(incomingRecord, 0, "cancelled");
        incoming.delete(message.transferId);
      }
      const outgoingRecord = outgoing.get(message.transferId);
      if (outgoingRecord) {
        emitOutgoing(outgoingRecord, 0, "cancelled");
        outgoing.delete(message.transferId);
      }
      return;
    }
  }

  return {
    pause(transferId) {
      const record = outgoing.get(transferId);
      if (!record) return;
      record.state = "paused";
      sendControl({ type: "transfer-paused", transferId });
      emitOutgoing(record, progressChunk(record), "paused");
    },
    resume(transferId) {
      const record = outgoing.get(transferId);
      if (!record) return;
      record.state = "transferring";
      sendControl({ type: "transfer-resumed", transferId });
      emitOutgoing(record, progressChunk(record), "transferring");
    },
    cancel(transferId) {
      const record = outgoing.get(transferId);
      if (record) {
        record.state = "cancelled";
        emitOutgoing(record, progressChunk(record), "cancelled");
        outgoing.delete(transferId);
      }
      const incomingRecord = incoming.get(transferId);
      if (incomingRecord) {
        emitIncoming(incomingRecord, progressChunk(incomingRecord), "cancelled");
        incoming.delete(transferId);
      }
      sendControl({ type: "file-cancel", transferId });
    },
    sendChatMessage(
      body: string,
      kind: ChatMessage["kind"] = "text",
      messageId = crypto.randomUUID()
    ) {
      const message: ChatMessage = {
        id: messageId,
        body,
        sentAt: Date.now(),
        direction: "sent",
        kind
      };
      sendControl({
        type: "chat-message",
        id: message.id,
        body: message.body,
        sentAt: message.sentAt,
        kind
      });
      return message;
    },
    setChatReaction(messageId: string, emoji: string, active: boolean) {
      sendControl({ type: "chat-reaction", messageId, emoji, peerId: localPeerId, active });
    },
    sendFiles,
    handleMessage
  };

  function sendControl(message: TransferControl): void {
    channel.send(JSON.stringify(message));
  }

  function waitForAcceptance(record: OutgoingFile): Promise<boolean> {
    return new Promise((resolve) => {
      record.accepted = () => resolve(true);
      record.rejected = () => resolve(false);
      window.setTimeout(() => resolve(false), 30_000);
    });
  }

  function emitIncoming(record: IncomingFile, chunkIndex: number, state: TransferState): void {
    const elapsed = Math.max(1, performance.now() - record.startedAt) / 1000;
    const speed = record.receivedBytes / elapsed;
    onProgress({
      transferId: record.meta.transferId,
      fileName: record.meta.name,
      totalBytes: record.meta.size,
      sentBytes: 0,
      receivedBytes: record.receivedBytes,
      speed,
      eta: (record.meta.size - record.receivedBytes) / Math.max(1, speed),
      state,
      direction: "received",
      senderPeerId: record.meta.senderPeerId,
      receiverPeerId: record.meta.receiverPeerId,
      chunkIndex,
      chunks: record.meta.chunks
    });
  }

  function emitOutgoing(record: OutgoingFile, chunkIndex: number, state: TransferState): void {
    record.state = state;
    const elapsed = Math.max(1, performance.now() - record.startedAt) / 1000;
    const speed = record.sentBytes / elapsed;
    onProgress({
      transferId: record.transferId,
      fileName: record.file.name,
      totalBytes: record.file.size,
      sentBytes: record.sentBytes,
      receivedBytes: 0,
      speed,
      eta: (record.file.size - record.sentBytes) / Math.max(1, speed),
      state,
      direction: "sent",
      senderPeerId: localPeerId,
      receiverPeerId: remotePeerId,
      chunkIndex,
      chunks: record.chunks
    });
  }
}

function encodeDataMessage(
  transferId: string,
  chunkIndex: number,
  encrypted: ArrayBuffer
): ArrayBuffer {
  const idBytes = new TextEncoder().encode(transferId);
  const payload = new Uint8Array(encrypted);
  const out = new Uint8Array(2 + idBytes.length + 4 + payload.byteLength);
  const view = new DataView(out.buffer);
  view.setUint16(0, idBytes.length);
  out.set(idBytes, 2);
  view.setUint32(2 + idBytes.length, chunkIndex);
  out.set(payload, 2 + idBytes.length + 4);
  return out.buffer;
}

function decodeDataMessage(buffer: ArrayBuffer): {
  transferId: string;
  chunkIndex: number;
  payload: ArrayBuffer;
} {
  const view = new DataView(buffer);
  const idLength = view.getUint16(0);
  const transferId = new TextDecoder().decode(new Uint8Array(buffer, 2, idLength));
  const chunkIndex = view.getUint32(2 + idLength);
  return { transferId, chunkIndex, payload: buffer.slice(2 + idLength + 4) };
}

function progressChunk(record: OutgoingFile | IncomingFile): number {
  if ("sentBytes" in record)
    return Math.min(record.chunks, Math.ceil(record.sentBytes / CHUNK_SIZE_BYTES));
  return record.chunks.filter(Boolean).length;
}

async function waitForBufferedAmount(channel: RTCDataChannel): Promise<void> {
  while (channel.bufferedAmount > CHUNK_SIZE_BYTES * 16) await sleep(25);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
