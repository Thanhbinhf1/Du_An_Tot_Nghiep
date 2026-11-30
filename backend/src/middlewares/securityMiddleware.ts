import type { CorsOptions } from "cors";
import type { NextFunction, Request, RequestHandler, Response } from "express";

function parseOriginList(...values: Array<string | undefined>): string[] {
  return values
    .flatMap((value) => (value ?? "").split(","))
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function isLocalOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

export function buildCorsOptions(): CorsOptions {
  const isProduction = process.env.NODE_ENV === "production";
  const allowedOrigins = new Set(
    parseOriginList(
      process.env.CORS_ORIGINS,
      process.env.CLIENT_URL,
      process.env.FRONTEND_URL,
    ),
  );

  return {
    origin(origin, callback) {
      // Allow non-browser requests (health checks, SePay webhooks, curl)
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.trim().replace(/\/+$/, "");
      if (allowedOrigins.has(normalized)) {
        callback(null, true);
        return;
      }
      if (!isProduction && isLocalOrigin(normalized)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin không được phép truy cập API: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    maxAge: 86400,
  };
}

export const securityHeaders: RequestHandler = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // Allow frontend domain to render /uploads/* product images
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
};

type RateLimitConfig = {
  windowMs: number;
  max: number;
  message: string;
  keyPrefix: string;
  skip?: (req: Request) => boolean;
};

type RateEntry = { count: number; resetAt: number };

function resolveClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

export function createRateLimiter(config: RateLimitConfig): RequestHandler {
  const store = new Map<string, RateEntry>();

  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (entry.resetAt <= now) {
        store.delete(key);
      }
    }
  }, Math.max(30_000, config.windowMs));
  cleanupInterval.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === "test" || config.skip?.(req)) {
      next();
      return;
    }

    const now = Date.now();
    const key = `${config.keyPrefix}:${resolveClientIp(req)}`;
    const existing = store.get(key);

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + config.windowMs });
      res.setHeader("X-RateLimit-Limit", String(config.max));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, config.max - 1)));
      next();
      return;
    }

    existing.count += 1;
    const remaining = Math.max(0, config.max - existing.count);
    res.setHeader("X-RateLimit-Limit", String(config.max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (existing.count > config.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        status: "error",
        message: config.message,
      });
      return;
    }

    next();
  };
}

export const authRateLimiter = createRateLimiter({
  keyPrefix: "auth",
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: "Bạn đã thử đăng nhập/đăng ký quá nhiều lần. Vui lòng thử lại sau 15 phút.",
});

export const passwordResetRateLimiter = createRateLimiter({
  keyPrefix: "pw-reset",
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Bạn đã gửi yêu cầu khôi phục mật khẩu quá nhiều lần. Vui lòng thử lại sau 15 phút.",
});

export const orderCreateRateLimiter = createRateLimiter({
  keyPrefix: "order-create",
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: "Bạn thao tác đặt hàng quá nhanh. Vui lòng chờ ít phút rồi thử lại.",
});

export const contactRateLimiter = createRateLimiter({
  keyPrefix: "contact",
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Bạn đã gửi liên hệ quá nhiều lần. Vui lòng thử lại sau ít phút.",
});

export const globalApiRateLimiter = createRateLimiter({
  keyPrefix: "api-global",
  windowMs: 60 * 1000,
  max: 300,
  message: "Hệ thống nhận quá nhiều yêu cầu từ địa chỉ của bạn. Vui lòng thử lại sau 1 phút.",
  skip: (req) => req.path.startsWith("/payments/sepay/webhook"),
});
