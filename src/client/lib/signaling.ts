import type { SignalClientMessage, SignalServerMessage } from "../../shared/protocol";
import { makePeerId } from "../../shared/room";
import { socketUrl } from "./api";
import { createSessionKeys, type SessionKeys } from "./crypto";

export interface SignalingSession {
  peerId: string;
  keys: SessionKeys;
  socket: WebSocket;
  send(message: SignalClientMessage): void;
  close(): void;
}

export async function connectSignaling(
  roomCode: string,
  onMessage: (message: SignalServerMessage) => void | Promise<void>,
  onStatus: (status: string) => void,
  onError: (error: Error) => void
): Promise<SignalingSession> {
  const peerId = makePeerId();
  const keys = await createSessionKeys();
  const socket = new WebSocket(socketUrl(roomCode));

  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      socket.close();
      reject(new Error("Signalling timed out."));
    }, 10_000);
    socket.onopen = () => {
      window.clearTimeout(timeout);
      socket.send(JSON.stringify({ type: "join", roomCode, peerId, publicKey: keys.publicKey, role: "peer" }));
      onStatus("Signalling connected");
      resolve();
    };
    socket.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("Signalling failed."));
    };
  });

  socket.onerror = () => onError(new Error("Signalling connection failed."));
  socket.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data as string) as SignalServerMessage;
      void Promise.resolve(onMessage(message)).catch((reason: unknown) => {
        onError(reason instanceof Error ? reason : new Error("Could not process a signalling message."));
      });
    } catch {
      onError(new Error("Received a malformed signalling message."));
    }
  };
  socket.onclose = () => onStatus("Signalling closed");

  return {
    peerId,
    keys,
    socket,
    send(message) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    close() {
      socket.close();
    }
  };
}
