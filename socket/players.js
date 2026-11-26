const config = require("../config/config");

function clampNumber(value, min, max, fallback = 0) {
  if (typeof value !== "number" || Number.isNaN(value) || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function registerPlayerHandlers(io, socket, roomManager) {
  socket.on("player:move", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    const { room, player, role } = session;
    room.lastActivity = Date.now();

    const x = clampNumber(rawPayload.x, config.worldBounds.minX, config.worldBounds.maxX, player.state.x);
    const y = clampNumber(rawPayload.y, config.worldBounds.minY, config.worldBounds.maxY, player.state.y);
    const vx = clampNumber(rawPayload.vx, -config.maxSpeed, config.maxSpeed, 0);
    const vy = clampNumber(rawPayload.vy, -config.maxSpeed * 1.6, config.maxSpeed * 1.6, 0);
    const facing = rawPayload.facing === "left" ? "left" : "right";
    const allowedAnims = new Set(["idle", "run", "jump", "fall", "dead"]);
    const anim = allowedAnims.has(rawPayload.anim) ? rawPayload.anim : "idle";
    const grounded = Boolean(rawPayload.grounded);

    player.state = { x, y, vx, vy, facing, anim, grounded };
    socket.to(room.code).emit("player:moved", { role, state: player.state, timestamp: Date.now() });
  });

  socket.on("player:jump", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    session.room.lastActivity = Date.now();
    socket.to(session.room.code).emit("player:jumped", { role: session.role, variableHold: Boolean(rawPayload.variableHold), timestamp: Date.now() });
  });

  socket.on("player:avatar", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    const { room, player, role } = session;
    room.lastActivity = Date.now();
    const sanitizedAvatar = rawPayload.avatar === null ? null : roomManager.sanitizeAvatar(rawPayload.avatar);
    if (rawPayload.avatar !== null && !sanitizedAvatar) {
      socket.emit("error:action", { message: "Fotograf boyutu veya formati gecersiz." });
      return;
    }
    player.avatar = sanitizedAvatar;
    socket.to(room.code).emit("player:avatarUpdated", { role, avatar: player.avatar });
  });

  socket.on("player:ready", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    session.room.lastActivity = Date.now();
    session.player.ready = Boolean(rawPayload.ready);
    io.to(session.room.code).emit("room:updated", { room: roomManager.serializeRoom(session.room) });
  });
}

module.exports = { registerPlayerHandlers };
