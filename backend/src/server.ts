import { uploadDirectory } from "./config/uploadStorage.js";
import "dotenv/config";
import express, {
  type Application,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import mongoose from "mongoose";
import connectDB from "./config/db.js";
import { validateRuntimeEnvironment } from "./config/envCheck.js";
import {
  buildCorsOptions,
  contactRateLimiter,
  globalApiRateLimiter,
  securityHeaders,
} from "./middlewares/securityMiddleware.js";

import "./models/categoryModel.js";
import "./models/brandModel.js";
import Order from "./models/orderModel.js";
import { ensurePaymentIndexes } from "./models/paymentModel.js";

import productRoutes from "./routes/productRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import catalogRoutes from "./routes/catalogRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import { StorefrontContentController } from "./controllers/storefrontContentController.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import productCommentRoutes from "./routes/productCommentRoutes.js";
import couponRoutes from "./routes/couponRoutes.js";
import brandRoutes from "./routes/brandRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import addressRoutes from "./routes/addressRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import wishlistRoutes from "./routes/wishlistRoutes.js";
import { ContactController } from "./controllers/contactController.js";

import { notFound, errorHandler } from "./middlewares/errorMiddleware.js";

const app: Application = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Middlewares bảo mật & CORS
app.use(securityHeaders);
app.use(cors(buildCorsOptions()));
app.use("/api/chat", chatRoutes);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use("/api", globalApiRateLimiter);
app.use(
  "/uploads",
  express.static(uploadDirectory, {
    maxAge: process.env.NODE_ENV === "production" ? "7d" : 0,
  }),
);

// Health check routes (dùng cho VPS / Docker / Uptime monitor)
app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "success",
    message: "API Backend VSC_BAPD đang hoạt động.",
  });
});
app.get("/api/health", (_req: Request, res: Response) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? "success" : "error",
    data: {
      ok: dbReady,
      database: dbReady ? "connected" : "disconnected",
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

// Routes nghiệp vụ
app.use("/api/auth", authRoutes);
app.use("/api/catalog", catalogRoutes);
app.use("/api/admin", adminRoutes);
app.get("/api/storefront-content/home", StorefrontContentController.publicHero);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/reviews", productCommentRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/brands", brandRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.post("/api/contact", contactRateLimiter, ContactController.create);
// Error handling middlewares (phải nằm cuối)
app.use(notFound);
app.use(errorHandler);

// Khởi động server
const PORT = Number(process.env.PORT) || 5000;

const startServer = async (): Promise<void> => {
  validateRuntimeEnvironment();
  await connectDB();
  await Promise.all([Order.init(), ensurePaymentIndexes()]);
  const server = app.listen(PORT, process.env.HOST || "0.0.0.0", () => {
    console.log(`Server đang chạy tại http://localhost:${PORT} (${process.env.NODE_ENV || "development"})`);
  });

  const shutdown = (signal: string) => {
    console.log(`Nhận tín hiệu ${signal}, đang đóng kết nối an toàn...`);
    server.close(async () => {
      await mongoose.disconnect().catch(() => undefined);
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

startServer().catch((error: unknown) => {
  console.error("Không thể khởi động server:", error);
  process.exitCode = 1;
});
