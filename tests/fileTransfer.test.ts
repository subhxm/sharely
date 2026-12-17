import { describe, expect, it, vi } from "vitest";
import type { ChatMessage, ChatReactionUpdate } from "../src/shared/protocol";
import { createTransferRuntime } from "../src/client/lib/fileTransfer";

function createRuntime() {
  const sent: (string | ArrayBuffer)[] = [];
  const channel = Object.assign(new EventTarget(), {
    bufferedAmount: 0,
    readyState: "open" as RTCDataChannelState,
    send(data: string | ArrayBuffer) {
      sent.push(data);
    }
  }) as RTCDataChannel;
  const onChatMessage = vi.fn<(message: ChatMessage) => void>();
  const onChatReaction = vi.fn<(update: ChatReactionUpdate) => void>();
  const runtime = createTransferRuntime(
    channel,
    {} as CryptoKey,
    "local-peer",
    "remote-peer",
    vi.fn(),
    vi.fn(),
    onChatMessage,
    onChatReaction,
    vi.fn()
  );

  return { runtime, sent, onChatMessage, onChatReaction };
}

describe("peer chat controls", () => {
  it("sends sticker messages and reaction updates over the data channel", () => {
    const { runtime, sent } = createRuntime();

    const sticker = runtime.sendChatMessage("🎉", "sticker");
    runtime.setChatReaction(sticker.id, "❤️", true);

    expect(sticker.kind).toBe("sticker");
    expect(JSON.parse(sent[0] as string)).toMatchObject({
      type: "chat-message",
      id: sticker.id,
      body: "🎉",
      kind: "sticker"
    });
    expect(JSON.parse(sent[1] as string)).toMatchObject({
      type: "chat-reaction",
      messageId: sticker.id,
      emoji: "❤️",
      peerId: "local-peer",
      active: true
    });
  });

  it("delivers incoming messages and reaction updates to the workspace", async () => {
    const { runtime, onChatMessage, onChatReaction } = createRuntime();

    await runtime.handleMessage(
      JSON.stringify({
        type: "chat-message",
        id: "message-1",
        body: "Hello",
        sentAt: 123,
        kind: "text"
      })
    );
    await runtime.handleMessage(
      JSON.stringify({
        type: "chat-reaction",
        messageId: "message-1",
        emoji: "👍",
        peerId: "remote-peer",
        active: true
      })
    );

    expect(onChatMessage).toHaveBeenCalledWith({
      id: "message-1",
      body: "Hello",
      sentAt: 123,
      direction: "received",
      kind: "text"
    });
    expect(onChatReaction).toHaveBeenCalledWith({
      messageId: "message-1",
      reaction: { emoji: "👍", peerId: "remote-peer" },
      active: true
    });
  });
});
