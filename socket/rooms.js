const crypto = require("crypto");
const config = require("../config/config");

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.socketToSession = new Map();
  }

  generateUniqueCode() {
    let code = "";
    let attempts = 0;
    do {
      code = "";
      const bytes = crypto.randomBytes(config.roomCodeLength);
      for (let i = 0; i < config.roomCodeLength; i += 1) {
        code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
      }
      attempts += 1;
    } while (this.rooms.has(code) && attempts < 100);
    return code;
  }

  sanitizeName(name, fallback) {
    if (typeof name !== "string") return fallback;
    const cleaned = name.replace(/[<>&"'`]/g, "").trim().slice(0, 18);
    return cleaned.length > 0 ? cleaned : fallback;
  }

  sanitizeAvatar(avatarData) {
    if (!avatarData || typeof avatarData !== "string") return null;
    const validPrefix = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
    if (!validPrefix.test(avatarData)) return null;
    const approxBytes = Math.floor((avatarData.length - avatarData.indexOf(",") - 1) * 0.75);
    if (approxBytes <= 0 || approxBytes > config.maxAvatarBytes) return null;
    return avatarData;
  }

  createRoom(socket, payload = {}) {
    const code = this.generateUniqueCode();
    const playerId = crypto.randomUUID();
    const preferredRole = payload.role === "water" ? "water" : "fire";
    const otherRole = preferredRole === "fire" ? "water" : "fire";
    const playerName = this.sanitizeName(payload.name, preferredRole === "fire" ? "Ates Oyuncusu" : "Su Oyuncusu");

    const room = {
      code,
      hostId: playerId,
      levelIndex: 0,
      started: false,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      collectedGems: [],
      doorsOpen: { fire: false, water: false },
      reachedExit: { fire: false, water: false },
      players: {
        [preferredRole]: {
          id: playerId,
          socketId: socket.id,
          role: preferredRole,
          name: playerName,
          ready: false,
          connected: true,
          disconnectedAt: null,
          avatar: this.sanitizeAvatar(payload.avatar),
          state: { x: preferredRole === "fire" ? 110 : 170, y: 560, vx: 0, vy: 0, facing: "right", anim: "idle", grounded: false }
        },
        [otherRole]: null
      }
    };

    this.rooms.set(code, room);
    this.socketToSession.set(socket.id, { code, role: preferredRole, playerId });
    socket.join(code);
    return { room, role: preferredRole, playerId };
  }

  joinRoom(socket, payload = {}) {
    const rawCode = typeof payload.code === "string" ? payload.code.trim().toUpperCase() : "";
    if (!/^[A-Z0-9]{6}$/.test(rawCode)) {
      return { error: "Gecersiz oda kodu. Oda kodu 6 karakter olmalidir." };
    }
    const room = this.rooms.get(rawCode);
    if (!room) {
      return { error: "Bu koda ait aktif bir oda bulunamadi." };
    }
    room.lastActivity = Date.now();

    let assignedRole = null;
    if (!room.players.fire) assignedRole = "fire";
    else if (!room.players.water) assignedRole = "water";
    else if (room.players.fire && !room.players.fire.connected) assignedRole = "fire";
    else if (room.players.water && !room.players.water.connected) assignedRole = "water";
    else return { error: "Bu oda su anda dolu (en fazla 2 oyuncu katilabilir)." };

    const playerId = room.players[assignedRole]?.id || crypto.randomUUID();
    const playerName = this.sanitizeName(payload.name, assignedRole === "fire" ? "Ates Oyuncusu" : "Su Oyuncusu");
    const avatar = this.sanitizeAvatar(payload.avatar) || room.players[assignedRole]?.avatar || null;

    room.players[assignedRole] = {
      id: playerId,
      socketId: socket.id,
      role: assignedRole,
      name: playerName,
      ready: false,
      connected: true,
      disconnectedAt: null,
      avatar,
      state: room.players[assignedRole]?.state || { x: assignedRole === "fire" ? 110 : 170, y: 560, vx: 0, vy: 0, facing: "right", anim: "idle", grounded: false }
    };

    if (!room.hostId || !room.players.fire) {
      room.hostId = room.players.fire ? room.players.fire.id : playerId;
    }

    this.socketToSession.set(socket.id, { code: rawCode, role: assignedRole, playerId });
    socket.join(rawCode);
    return { room, role: assignedRole, playerId };
  }

  getSession(socketId) {
    const meta = this.socketToSession.get(socketId);
    if (!meta) return null;
    const room = this.rooms.get(meta.code);
    if (!room) return null;
    const player = room.players[meta.role];
    if (!player || player.socketId !== socketId) return null;
    return { room, player, role: meta.role, playerId: meta.playerId };
  }

  serializeRoom(room) {
    const packPlayer = (p) => (!p ? null : {
      id: p.id, role: p.role, name: p.name, ready: p.ready, connected: p.connected, avatar: p.avatar, state: p.state, isHost: p.id === room.hostId
    });
    return {
      code: room.code, hostId: room.hostId, levelIndex: room.levelIndex, started: room.started,
      collectedGems: room.collectedGems, doorsOpen: room.doorsOpen, reachedExit: room.reachedExit,
      players: { fire: packPlayer(room.players.fire), water: packPlayer(room.players.water) }
    };
  }

  handleDisconnect(socketId) {
    const meta = this.socketToSession.get(socketId);
    this.socketToSession.delete(socketId);
    if (!meta) return null;
    const room = this.rooms.get(meta.code);
    if (!room) return null;
    const player = room.players[meta.role];
    if (player && player.socketId === socketId) {
      player.connected = false;
      player.ready = false;
      player.disconnectedAt = Date.now();
    }
    return { room, role: meta.role, player };
  }

  cleanupStaleRooms() {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.lastActivity > config.roomIdleTimeoutMs) this.rooms.delete(code);
    }
  }
}

module.exports = RoomManager;
