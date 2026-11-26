function registerGameEventHandlers(io, socket, roomManager) {
  socket.on("game:start", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    const { room, playerId } = session;
    if (room.hostId !== playerId) {
      socket.emit("error:action", { message: "Oyunu yalnizca oda kurucusu baslatabilir." });
      return;
    }
    const f = room.players.fire;
    const w = room.players.water;
    if (!f || !w || !f.connected || !w.connected || !f.ready || !w.ready) {
      socket.emit("error:action", { message: "Iki oyuncu da odada ve Hazir olmalidir." });
      return;
    }
    room.levelIndex = Number.isInteger(rawPayload.levelIndex) && rawPayload.levelIndex >= 0 && rawPayload.levelIndex < 5 ? rawPayload.levelIndex : room.levelIndex;
    room.started = true;
    room.collectedGems = [];
    room.reachedExit = { fire: false, water: false };
    room.lastActivity = Date.now();
    io.to(room.code).emit("game:started", { levelIndex: room.levelIndex, room: roomManager.serializeRoom(room) });
  });

  socket.on("game:gemCollected", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    const gemId = typeof rawPayload.gemId === "string" ? rawPayload.gemId.slice(0, 40) : "";
    if (gemId && !session.room.collectedGems.includes(gemId)) {
      session.room.collectedGems.push(gemId);
      io.to(session.room.code).emit("game:gemSync", { gemId, collectedBy: session.role, collectedGems: session.room.collectedGems });
    }
  });

  socket.on("game:switchState", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    const switchId = typeof rawPayload.switchId === "string" ? rawPayload.switchId.slice(0, 40) : "";
    if (switchId) {
      socket.to(session.room.code).emit("game:switchSync", { switchId, active: Boolean(rawPayload.active), byRole: session.role });
    }
  });

  socket.on("game:playerDied", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    io.to(session.room.code).emit("game:playerDiedSync", { role: session.role, hazardType: rawPayload.hazardType || "hazard" });
  });

  socket.on("game:restartLevel", () => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    session.room.collectedGems = [];
    session.room.reachedExit = { fire: false, water: false };
    io.to(session.room.code).emit("game:levelRestarted", { levelIndex: session.room.levelIndex, room: roomManager.serializeRoom(session.room) });
  });

  socket.on("game:exitStatus", (rawPayload = {}) => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    session.room.reachedExit[session.role] = Boolean(rawPayload.atExit);
    io.to(session.room.code).emit("game:exitSync", {
      reachedExit: session.room.reachedExit,
      bothAtExit: Boolean(session.room.reachedExit.fire && session.room.reachedExit.water)
    });
  });

  socket.on("game:nextLevel", () => {
    const session = roomManager.getSession(socket.id);
    if (!session) return;
    if (!session.room.reachedExit.fire || !session.room.reachedExit.water) return;
    session.room.levelIndex = (session.room.levelIndex + 1) % 5;
    session.room.collectedGems = [];
    session.room.reachedExit = { fire: false, water: false };
    io.to(session.room.code).emit("game:levelChanged", { levelIndex: session.room.levelIndex, room: roomManager.serializeRoom(session.room) });
  });
}

module.exports = { registerGameEventHandlers };
