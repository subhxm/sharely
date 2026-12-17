import { Hono } from "hono";
import { cors } from "hono/cors";
import { GAME_ROOM_CODE_LENGTH, ROOM_TTL_SECONDS } from "../shared/constants";
import { supportsPlayerCount } from "../shared/games";
import type {
  CreateGameRoomResponse,
  CreateRoomResponse,
  GameRoomListing,
  RoomRecord,
  ValidateRoomResponse
} from "../shared/protocol";
import {
  generateRoomCode,
  isGameRoomCode,
  isRoomCode,
  makeToken,
  normalizeRoomCode
} from "../shared/room";
import { createGameRoomSchema } from "../shared/validation";
import { SignalRoom } from "./signal-room";
import type { Env } from "./types";

export { SignalRoom };

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", cors());

app.get("/api/health", (c) => c.json({ ok: true, service: "sharely", version: 1 }));

app.post("/api/rooms", async (c) => {
  const roomCode = await reserveRoomCode(c.env);
  const id = c.env.SIGNAL_ROOM.idFromName(roomCode);
  const token = makeToken();
  const now = Date.now();
  const record: RoomRecord = {
    roomCode,
    doName: id.toString(),
    tokenHash: await sha256(token),
    createdAt: now,
    expiresAt: now + ROOM_TTL_SECONDS * 1000
  };

  await c.env.ROOM_INDEX.put(roomCode, JSON.stringify(record), { expirationTtl: ROOM_TTL_SECONDS });

  const url = new URL(c.req.url);
  const response: CreateRoomResponse = {
    roomCode,
    roomToken: token,
    shareUrl: `${url.origin}/r/${roomCode}`,
    ttl: ROOM_TTL_SECONDS
  };
  return c.json(response, 201);
});

app.post("/api/games/rooms", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Malformed room request." }, 400);
  }

  const parsed = createGameRoomSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid game room settings." }, 400);

  if (!supportsPlayerCount(parsed.data.gameId, parsed.data.maxPlayers)) {
    return c.json({ error: "Player limit is not supported by this game." }, 400);
  }

  const roomCode = await reserveRoomCode(c.env, GAME_ROOM_CODE_LENGTH);
  const id = c.env.SIGNAL_ROOM.idFromName(roomCode);
  const token = makeToken();
  const now = Date.now();
  const expiresAt = now + ROOM_TTL_SECONDS * 1000;
  const record: RoomRecord = {
    roomCode,
    doName: id.toString(),
    tokenHash: await sha256(token),
    createdAt: now,
    expiresAt,
    roomType: "game",
    gameId: parsed.data.gameId,
    visibility: parsed.data.visibility,
    maxPlayers: parsed.data.maxPlayers
  };
  await c.env.ROOM_INDEX.put(roomCode, JSON.stringify(record), {
    expirationTtl: ROOM_TTL_SECONDS
  });

  if (record.visibility === "public") {
    await c.env.ROOM_INDEX.put(
      `public-game:${roomCode}`,
      JSON.stringify({
        roomCode,
        gameId: record.gameId,
        maxPlayers: record.maxPlayers,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt
      }),
      { expirationTtl: ROOM_TTL_SECONDS }
    );
  }

  const url = new URL(c.req.url);
  const response: CreateGameRoomResponse = {
    roomCode,
    roomToken: token,
    shareUrl: `${url.origin}/g/${roomCode}`,
    ttl: ROOM_TTL_SECONDS,
    gameId: parsed.data.gameId,
    visibility: parsed.data.visibility,
    maxPlayers: parsed.data.maxPlayers
  };
  return c.json(response, 201);
});

app.get("/api/games/public", async (c) => {
  const page = await c.env.ROOM_INDEX.list({ prefix: "public-game:", limit: 20 });
  const origin = new URL(c.req.url).origin;
  const rooms: GameRoomListing[] = [];

  for (const key of page.keys) {
    const roomCode = key.name.slice("public-game:".length);
    const record = await getRoom(c.env, roomCode);
    if (
      !record ||
      record.roomType !== "game" ||
      record.visibility !== "public" ||
      !record.gameId ||
      !record.maxPlayers
    ) {
      continue;
    }

    const peerCount = await getActivePeerCount(c.env, roomCode);
    rooms.push({
      roomCode,
      gameId: record.gameId,
      maxPlayers: record.maxPlayers,
      currentPlayers: peerCount,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      shareUrl: `${origin}/g/${roomCode}`
    });
  }

  rooms.sort((left, right) => right.createdAt - left.createdAt);
  return c.json({ rooms });
});

app.get("/api/games/rooms/:code", async (c) => {
  const roomCode = normalizeRoomCode(c.req.param("code"));
  if (!isGameRoomCode(roomCode)) return c.json({ error: "Invalid room code." }, 400);
  const record = await getRoom(c.env, roomCode);
  if (
    !record ||
    record.roomType !== "game" ||
    !record.gameId ||
    !record.visibility ||
    !record.maxPlayers
  ) {
    return c.json({ error: "Game room not found or expired." }, 404);
  }

  const peerCount = await getActivePeerCount(c.env, roomCode);
  return c.json({
    exists: true,
    roomCode,
    roomType: "game",
    gameId: record.gameId,
    visibility: record.visibility,
    maxPlayers: record.maxPlayers,
    currentPlayers: peerCount,
    ttl: Math.max(0, Math.ceil((record.expiresAt - Date.now()) / 1000))
  });
});

app.get("/api/rooms/:code", async (c) => {
  const roomCode = normalizeRoomCode(c.req.param("code"));
  if (!isRoomCode(roomCode)) {
    return c.json({ exists: false, peerCount: 0, ttl: 0 } satisfies ValidateRoomResponse, 400);
  }

  const record = await getRoom(c.env, roomCode);
  if (!record) {
    return c.json({ exists: false, peerCount: 0, ttl: 0 } satisfies ValidateRoomResponse);
  }

  const ttl = Math.max(0, Math.ceil((record.expiresAt - Date.now()) / 1000));
  const response: ValidateRoomResponse = {
    exists: true,
    peerCount: await getActivePeerCount(c.env, roomCode),
    ttl,
    roomType: record.roomType ?? "chat",
    gameId: record.gameId,
    visibility: record.visibility,
    maxPlayers: record.maxPlayers
  };
  return c.json(response);
});

app.delete("/api/rooms/:code", async (c) => {
  const roomCode = normalizeRoomCode(c.req.param("code"));
  const authorization = c.req.header("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  const record = await getRoom(c.env, roomCode);
  if (!record) return c.json({ ok: true });

  if ((await sha256(token)) !== record.tokenHash) {
    return c.json({ error: "Unauthorized room delete" }, 401);
  }

  await c.env.ROOM_INDEX.delete(roomCode);
  await c.env.ROOM_INDEX.delete(`public-game:${roomCode}`);
  return c.json({ ok: true });
});

app.get("/api/rooms/:code/socket", async (c) => {
  const roomCode = normalizeRoomCode(c.req.param("code"));
  const record = await getRoom(c.env, roomCode);
  if (!record) return c.text("Room not found", 404);

  const id = c.env.SIGNAL_ROOM.idFromName(roomCode);
  return c.env.SIGNAL_ROOM.get(id).fetch(c.req.raw);
});

app.get("*", async (c) => {
  if (c.env.ASSETS) return c.env.ASSETS.fetch(c.req.raw);
  return c.text("Sharely static assets are not bound. Check wrangler.jsonc assets.binding.", 500);
});

export default app;

async function reserveRoomCode(env: Env, length?: number): Promise<string> {
  for (let attempts = 0; attempts < 8; attempts += 1) {
    const code = generateRoomCode(undefined, length);
    if (!(await env.ROOM_INDEX.get(code))) return code;
  }
  throw new Error("Unable to reserve a room code");
}

async function getRoom(env: Env, roomCode: string): Promise<RoomRecord | null> {
  const raw = await env.ROOM_INDEX.get(roomCode);
  if (!raw) return null;
  const record = JSON.parse(raw) as RoomRecord;
  if (record.expiresAt <= Date.now()) {
    await env.ROOM_INDEX.delete(roomCode);
    await env.ROOM_INDEX.delete(`public-game:${roomCode}`);
    return null;
  }
  return record;
}

async function getActivePeerCount(env: Env, roomCode: string): Promise<number> {
  const id = env.SIGNAL_ROOM.idFromName(roomCode);
  const response = await env.SIGNAL_ROOM.get(id).fetch("https://signal-room/internal/state");
  if (!response.ok) throw new Error("Could not read the active game-room state.");
  const state = (await response.json()) as { peerCount: number };
  return state.peerCount;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
