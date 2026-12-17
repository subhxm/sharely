import { describe, expect, it, vi } from "vitest";
import type { SignalClientMessage, SignalServerMessage } from "../src/shared/protocol";
import type { SignalingSession } from "../src/client/lib/signaling";
import type { PeerRuntime } from "../src/client/lib/webrtc";
import { handleSignal } from "../src/client/lib/webrtc";

describe("WebRTC signalling", () => {
  it("applies ICE candidates that arrive while the remote description is being set", async () => {
    let remoteDescriptionSet = false;
    let finishRemoteDescription: (() => void) | undefined;
    const addedCandidates: RTCIceCandidateInit[] = [];
    const runtime: Pick<PeerRuntime, "connection" | "pendingCandidates"> = {
      connection: {
        get remoteDescription() {
          return remoteDescriptionSet ? ({} as RTCSessionDescription) : null;
        },
        setRemoteDescription: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              finishRemoteDescription = () => {
                remoteDescriptionSet = true;
                resolve();
              };
            })
        ),
        createAnswer: vi.fn(async () => ({ type: "answer" as const, sdp: "answer-sdp" })),
        setLocalDescription: vi.fn(async () => undefined),
        addIceCandidate: vi.fn(async (candidate) => {
          expect(remoteDescriptionSet).toBe(true);
          if (candidate) addedCandidates.push(candidate);
        }),
        close: vi.fn()
      },
      pendingCandidates: []
    };
    const sentMessages: SignalClientMessage[] = [];
    const signaling: Pick<SignalingSession, "peerId" | "send"> = {
      peerId: "local-peer-123",
      send: (message) => sentMessages.push(message)
    };
    const offer: SignalServerMessage = {
      type: "offer",
      from: "remote-peer-123",
      sdp: { type: "offer", sdp: "offer-sdp" }
    };
    const candidate: SignalServerMessage = {
      type: "ice-candidate",
      from: "remote-peer-123",
      candidate: { candidate: "candidate:1", sdpMid: "0", sdpMLineIndex: 0 }
    };

    const offerHandling = handleSignal(offer, runtime, signaling, "remote-peer-123");
    await handleSignal(candidate, runtime, signaling, "remote-peer-123");
    expect(addedCandidates).toHaveLength(0);

    finishRemoteDescription?.();
    await offerHandling;

    expect(addedCandidates).toEqual([candidate.candidate]);
    expect(sentMessages).toEqual([
      {
        type: "answer",
        from: "local-peer-123",
        to: "remote-peer-123",
        sdp: { type: "answer", sdp: "answer-sdp" }
      }
    ]);
  });
});
