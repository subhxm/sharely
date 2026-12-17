import { z } from "zod";
import { GAME_ROOM_CODE_LENGTH, ROOM_CODE_LENGTH } from "./constants";
import { GAME_IDS, MAX_GAME_ROOM_PLAYERS } from "./games";

export const createGameRoomSchema = z.object({
  gameId: z.enum(GAME_IDS),
  visibility: z.enum(["public", "private"]),
  maxPlayers: z.number().int().min(2).max(MAX_GAME_ROOM_PLAYERS)
});

export const roomCodeSchema = z
  .string()
  .trim()
  .length(ROOM_CODE_LENGTH)
  .regex(/^[A-HJ-NP-Z2-9]+$/);

export const gameRoomCodeSchema = z
  .string()
  .trim()
  .length(GAME_ROOM_CODE_LENGTH)
  .regex(/^[A-HJ-NP-Z2-9]+$/);

export const peerRoleSchema = z.union([
  z.literal("peer"),
  z.literal("sender"),
  z.literal("receiver")
]);

export const signalClientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join"),
    roomCode: z.union([roomCodeSchema, gameRoomCodeSchema]),
    peerId: z.string().min(8).max(64),
    publicKey: z.string().min(16),
    role: peerRoleSchema.optional()
  }),
  z.object({
    type: z.literal("offer"),
    from: z.string(),
    to: z.string(),
    sdp: z.any()
  }),
  z.object({
    type: z.literal("answer"),
    from: z.string(),
    to: z.string(),
    sdp: z.any()
  }),
  z.object({
    type: z.literal("ice-candidate"),
    from: z.string(),
    to: z.string(),
    candidate: z.any()
  }),
  z.object({
    type: z.literal("ping"),
    at: z.number()
  })
]);
