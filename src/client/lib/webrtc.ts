import { DATA_CHANNEL_LABEL, ICE_SERVERS } from "../../shared/constants";
import type { SignalPeer, SignalServerMessage } from "../../shared/protocol";
import { deriveSession, type DerivedSession, type SessionKeys } from "./crypto";
import type { SignalingSession } from "./signaling";

export interface PeerRuntime {
  connection: PeerConnection;
  channel: RTCDataChannel;
  session: DerivedSession;
  pendingCandidates: RTCIceCandidateInit[];
}

interface PeerConnection {
  remoteDescription: RTCSessionDescription | null;
  setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void>;
  createAnswer(): Promise<RTCSessionDescriptionInit>;
  setLocalDescription(description?: RTCSessionDescriptionInit): Promise<void>;
  addIceCandidate(candidate?: RTCIceCandidateInit | RTCIceCandidate | null): Promise<void>;
  close(): void;
}

export async function createPeerRuntime(
  shouldCreateOffer: boolean,
  localKeys: SessionKeys,
  signaling: SignalingSession,
  remotePeer: SignalPeer,
  onChannel: (channel: RTCDataChannel, session: DerivedSession) => void,
  onStatus: (status: string) => void
): Promise<PeerRuntime> {
  const connection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const session = await deriveSession(localKeys.privateKey, remotePeer.publicKey);
  const channel = connection.createDataChannel(DATA_CHANNEL_LABEL, {
    ordered: true,
    negotiated: true,
    id: 0
  });

  connection.onicecandidate = (event) => {
    if (event.candidate) {
      signaling.send({
        type: "ice-candidate",
        from: signaling.peerId,
        to: remotePeer.peerId,
        candidate: event.candidate.toJSON()
      });
    }
  };
  connection.onconnectionstatechange = () => onStatus(`Peer ${connection.connectionState}`);

  channel.binaryType = "arraybuffer";
  channel.onopen = () => onChannel(channel, session);
  channel.onclose = () => onStatus("Data channel closed");

  if (shouldCreateOffer) {
    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    signaling.send({ type: "offer", from: signaling.peerId, to: remotePeer.peerId, sdp: offer });
  }

  return { connection, channel, session, pendingCandidates: [] };
}

export async function handleSignal(
  message: SignalServerMessage,
  runtime: Pick<PeerRuntime, "connection" | "pendingCandidates"> | undefined,
  signaling: Pick<SignalingSession, "peerId" | "send">,
  remotePeerId: string
): Promise<void> {
  if (!runtime) return;
  if (message.type === "offer") {
    await runtime.connection.setRemoteDescription(message.sdp);
    await addPendingCandidates(runtime);
    const answer = await runtime.connection.createAnswer();
    await runtime.connection.setLocalDescription(answer);
    signaling.send({ type: "answer", from: signaling.peerId, to: remotePeerId, sdp: answer });
  }
  if (message.type === "answer") {
    await runtime.connection.setRemoteDescription(message.sdp);
    await addPendingCandidates(runtime);
  }
  if (message.type === "ice-candidate") {
    if (runtime.connection.remoteDescription) {
      await runtime.connection.addIceCandidate(message.candidate);
    } else {
      runtime.pendingCandidates.push(message.candidate);
    }
  }
}

async function addPendingCandidates(
  runtime: Pick<PeerRuntime, "connection" | "pendingCandidates">
): Promise<void> {
  for (const candidate of runtime.pendingCandidates.splice(0)) {
    await runtime.connection.addIceCandidate(candidate);
  }
}
