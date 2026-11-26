require("dotenv").config();

const parseOrigins = (raw) => {
  if (!raw || raw.trim() === "") {
    return ["https://emirhanaltin.com", "https://www.emirhanaltin.com"];
  }
  return raw.split(",").map((origin) => origin.trim()).filter(Boolean);
};

module.exports = {
  port: Number(process.env.PORT) || 3001,
  nodeEnv: process.env.NODE_ENV || "development",
  allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS),
  maxAvatarBytes: Number(process.env.MAX_AVATAR_BYTES) || 350000,
  eventRateLimitPerSec: Number(process.env.EVENT_RATE_LIMIT_PER_SEC) || 90,
  roomCodeLength: 6,
  roomIdleTimeoutMs: 1000 * 60 * 30,
  reconnectGraceMs: 1000 * 60 * 2,
  worldBounds: { minX: 20, maxX: 1260, minY: 20, maxY: 700 },
  maxSpeed: 420
};
