import { Router } from "express";
import { normalizeRequestBody } from "../middlewares/requestBodyMiddleware.js";
import { AuthController } from "../controllers/authController.js";
import { AuthService } from "../services/authService.js";
import { protect } from "../middlewares/authMiddleware.js";
import { authRateLimiter, passwordResetRateLimiter } from "../middlewares/securityMiddleware.js";

const router = Router();
router.use(normalizeRequestBody);

router.post("/register", authRateLimiter, AuthController.register);
router.post("/login", authRateLimiter, AuthController.login);
router.post("/forgot-password", passwordResetRateLimiter, AuthController.forgotPassword);
router.post("/reset-password", passwordResetRateLimiter, AuthController.resetPassword);
router.get("/google", (_req, res) => {
  res.json({ status: "success", data: { clientId: process.env.GOOGLE_CLIENT_ID?.trim() || null } });
});
router.post("/google", authRateLimiter, async (req, res) => {
  const result = await AuthService.loginGoogle(req.body?.credential);
  res.json({ status: "success", data: result });
});
router.get("/me", protect, AuthController.getMe);
router.patch("/me", protect, AuthController.updateMe);
router.patch("/password", protect, AuthController.changePassword);

export default router;
