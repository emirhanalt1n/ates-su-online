const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const config = require("./config/config");
const RoomManager = require("./socket/rooms");
const { registerPlayerHandlers } = require("./socket/players");
const { registerGameEventHandlers } = require("./socket/game-events");

const app = express();
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("CORS engellendi."));
  },
  credentials: true
}));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error("WebSocket CORS engellendi."));
    },
    methods: ["GET", "POST"]
  },
  maxHttpBufferSize: 1e6
});

const roomManager = new RoomManager();
const rateBuckets = new Map();

io.on("connection", (socket) => {
  socket.use((_packet, next) => {
    const now = Date.now();
    const bucket = rateBuckets.get(socket.id) || { count: 0, resetAt: now + 1000 };
    if (now > bucket.resetAt) { bucket.count = 0; bucket.resetAt = now + 1000; }
    bucket.count += 1;
    rateBuckets.set(socket.id, bucket);
    if (bucket.count > config.eventRateLimitPerSec) return;
    next();
  });

  socket.on("room:create", (payload = {}) => {
    const res = roomManager.createRoom(socket, payload);
    socket.emit("room:created", { code: res.room.code, role: res.role, playerId: res.playerId, room: roomManager.serializeRoom(res.room) });
  });

  socket.on("room:join", (payload = {}) => {
    const res = roomManager.joinRoom(socket, payload);
    if (res.error) { socket.emit("room:error", { message: res.error }); return; }
    socket.emit("room:joined", { code: res.room.code, role: res.role, playerId: res.playerId, room: roomManager.serializeRoom(res.room) });
    io.to(res.room.code).emit("room:updated", { room: roomManager.serializeRoom(res.room) });
  });

  registerPlayerHandlers(io, socket, roomManager);
  registerGameEventHandlers(io, socket, roomManager);

  socket.on("disconnect", () => {
    rateBuckets.delete(socket.id);
    const info = roomManager.handleDisconnect(socket.id);
    if (info && info.room) {
      io.to(info.room.code).emit("player:disconnected", { role: info.role, name: info.player?.name || "Oyuncu", room: roomManager.serializeRoom(info.room) });
    }
  });
});

setInterval(() => roomManager.cleanupStaleRooms(), 60000);
server.listen(config.port, () => console.log(`Sunucu ${config.port} portunda aktif.`));
