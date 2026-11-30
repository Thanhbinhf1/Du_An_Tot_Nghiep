const WEAK_SECRETS = new Set([
  "secret",
  "jwt_secret",
  "your_jwt_secret",
  "changeme",
  "123456",
  "12345678",
]);

export function validateRuntimeEnvironment(): void {
  const isProduction = process.env.NODE_ENV === "production";
  const errors: string[] = [];
  const warnings: string[] = [];

  const dbUri = (process.env.DATABASE || process.env.DATABASE_URL || "").trim();
  if (!dbUri) {
    errors.push("Thiếu biến môi trường DATABASE hoặc DATABASE_URL.");
  }

  const jwtSecret = (process.env.JWT_SECRET || "").trim();
  if (!jwtSecret) {
    errors.push("Thiếu biến môi trường JWT_SECRET.");
  } else if (isProduction && (jwtSecret.length < 32 || WEAK_SECRETS.has(jwtSecret.toLowerCase()))) {
    errors.push("JWT_SECRET trong môi trường production phải dài tối thiểu 32 ký tự và không dùng giá trị mặc định.");
  }

  const corsOrigins = [
    process.env.CORS_ORIGINS,
    process.env.CLIENT_URL,
    process.env.FRONTEND_URL,
  ]
    .filter((v) => typeof v === "string" && v.trim().length > 0)
    .join(",");

  if (isProduction && !corsOrigins) {
    errors.push("Thiếu CORS_ORIGINS hoặc CLIENT_URL trong môi trường production.");
  }

  if (isProduction && !process.env.SEPAY_WEBHOOK_SECRET?.trim()) {
    warnings.push("Chưa cấu hình SEPAY_WEBHOOK_SECRET — webhook tự động xác nhận chuyển khoản sẽ từ chối yêu cầu không ký xác thực.");
  }

  for (const warning of warnings) {
    console.warn(`[ENV WARNING] ${warning}`);
  }

  if (errors.length > 0) {
    if (isProduction) {
      throw new Error(`Cấu hình môi trường production không hợp lệ:\n- ${errors.join("\n- ")}`);
    }
    for (const err of errors) {
      console.warn(`[ENV CHECK] ${err}`);
    }
  }
}

