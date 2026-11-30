import assert from "node:assert/strict";
import test from "node:test";
import { buildCorsOptions, createRateLimiter } from "../src/middlewares/securityMiddleware.js";
import { validateRuntimeEnvironment } from "../src/config/envCheck.js";

test("CORS production chi cho phep dung domain duoc khai bao", () => {
  const prevEnv = process.env.NODE_ENV;
  const prevCors = process.env.CORS_ORIGINS;
  const prevClient = process.env.CLIENT_URL;
  try {
    process.env.NODE_ENV = "production";
    process.env.CORS_ORIGINS = "https://shopcuaban.com, https://www.shopcuaban.com";
    process.env.CLIENT_URL = "";

    const opts = buildCorsOptions();
    const originFn = opts.origin as (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => void;

    originFn("https://shopcuaban.com", (err, allow) => {
      assert.equal(err, null);
      assert.equal(allow, true);
    });
    originFn("https://evil.example.com", (err) => {
      assert.ok(err instanceof Error);
    });
    originFn(undefined, (err, allow) => {
      assert.equal(err, null);
      assert.equal(allow, true);
    });
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.CORS_ORIGINS = prevCors;
    process.env.CLIENT_URL = prevClient;
  }
});

test("Rate limiter chan khi vuot qua nguong trong cua so thoi gian", () => {
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    const limiter = createRateLimiter({
      keyPrefix: "unit-test",
      windowMs: 60_000,
      max: 2,
      message: "Quá giới hạn",
    });

    const headers: Record<string, string> = {};
    let lastStatus = 200;
    let lastBody: unknown = null;
    let nextCount = 0;

    const fakeReq = { headers: {}, ip: "203.0.113.10", socket: {} } as any;
    const fakeRes = {
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
      status(code: number) {
        lastStatus = code;
        return this;
      },
      json(body: unknown) {
        lastBody = body;
        return this;
      },
    } as any;

    limiter(fakeReq, fakeRes, () => { nextCount += 1; });
    limiter(fakeReq, fakeRes, () => { nextCount += 1; });
    limiter(fakeReq, fakeRes, () => { nextCount += 1; });

    assert.equal(nextCount, 2);
    assert.equal(lastStatus, 429);
    assert.deepEqual(lastBody, { status: "error", message: "Quá giới hạn" });
    assert.ok(headers["Retry-After"]);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

test("validateRuntimeEnvironment chan production khi thieu JWT_SECRET manh hoac CORS_ORIGINS", () => {
  const prevEnv = process.env.NODE_ENV;
  const prevJwt = process.env.JWT_SECRET;
  const prevCors = process.env.CORS_ORIGINS;
  const prevClient = process.env.CLIENT_URL;
  const prevDb = process.env.DATABASE;
  try {
    process.env.NODE_ENV = "production";
    process.env.DATABASE = "mongodb+srv://user:pass@cluster.mongodb.net/db";
    process.env.JWT_SECRET = "123456";
    process.env.CORS_ORIGINS = "";
    process.env.CLIENT_URL = "";

    assert.throws(() => validateRuntimeEnvironment(), /JWT_SECRET/);

    process.env.JWT_SECRET = "a".repeat(40);
    process.env.CORS_ORIGINS = "https://shopcuaban.com";
    assert.doesNotThrow(() => validateRuntimeEnvironment());
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.JWT_SECRET = prevJwt;
    process.env.CORS_ORIGINS = prevCors;
    process.env.CLIENT_URL = prevClient;
    process.env.DATABASE = prevDb;
  }
});

