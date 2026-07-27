export type PeerRole = "peer" | "sender" | "receiver";

export interface RoomRecord {
  roomCode: string;
  doName: string;
  tokenHash: string;
  createdAt: number;
  expiresAt: number;
}

export interface CreateRoomResponse {
  roomCode: string;
  roomToken: string;
  shareUrl: string;
  ttl: number;
}

export interface ValidateRoomResponse {
  exists: boolean;
  peerCount: number;
  ttl: number;
}

export interface SerializableSessionDescription {
  type: "answer" | "offer" | "pranswer" | "rollback";
  sdp?: string;
}

export interface SerializableIceCandidate {
  candidate?: string;
  sdpMLineIndex?: number | null;
  sdpMid?: string | null;
  usernameFragment?: string | null;
}

export type SignalClientMessage =
  | { type: "join"; roomCode: string; peerId: string; publicKey: string; role?: PeerRole }
  | { type: "offer"; from: string; to: string; sdp: SerializableSessionDescription }
  | { type: "answer"; from: string; to: string; sdp: SerializableSessionDescription }
  | { type: "ice-candidate"; from: string; to: string; candidate: SerializableIceCandidate }
  | { type: "ping"; at: number };

export type SignalServerMessage =
  | { type: "joined"; roomCode: string; peerId: string; peers: SignalPeer[] }
  | { type: "peer-joined"; peer: SignalPeer }
  | { type: "peer-left"; peerId: string }
  | { type: "offer"; from: string; sdp: SerializableSessionDescription }
  | { type: "answer"; from: string; sdp: SerializableSessionDescription }
  | { type: "ice-candidate"; from: string; candidate: SerializableIceCandidate }
  | { type: "pong"; at: number }
  | { type: "error"; code: string; message: string };

export interface SignalPeer {
  peerId: string;
  publicKey: string;
  role?: PeerRole;
  joinedAt: number;
}

export type TransferControl =
  | {
      type: "file-offer";
      transferId: string;
      name: string;
      size: number;
      mime: string;
      chunks: number;
      hash: string;
      senderPeerId: string;
      receiverPeerId: string;
    }
  | { type: "file-accept"; transferId: string }
  | { type: "file-reject"; transferId: string; reason: string }
  | { type: "file-start"; transferId: string }
  | { type: "file-chunk"; transferId: string; chunkIndex: number }
  | { type: "file-complete"; transferId: string; hash: string }
  | { type: "file-cancel"; transferId: string }
  | { type: "ack"; transferId: string; chunkIndex: number }
  | { type: "transfer-paused"; transferId: string }
  | { type: "transfer-resumed"; transferId: string }
  | { type: "chat-message"; id: string; body: string; sentAt: number };

export interface ChatMessage {
  id: string;
  body: string;
  sentAt: number;
  direction: "sent" | "received" | "system";
}

export interface LocalTransfer {
  id: string;
  direction: "sent" | "received";
  fileName: string;
  fileSize: number;
  mimeType: string;
  hash: string;
  roomCode: string;
  timestamp: number;
  status: "completed" | "failed" | "cancelled";
}
