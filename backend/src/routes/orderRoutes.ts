import { getAfterSales, previewAfterSale, createAfterSale } from "../controllers/afterSaleController.js";
import { Router } from "express";
import { protect, requireCustomerOnly } from "../middlewares/authMiddleware.js";
import { OrderController } from "../controllers/orderController.js";
import { LegacyOrderController } from "../controllers/legacyOrderController.js";
import { orderCreateRateLimiter } from "../middlewares/securityMiddleware.js";

const router = Router();

router.use(protect);

// Khách hàng
router.get("/my", OrderController.getMyOrders);
router.get("/mine", LegacyOrderController.getMine);
router.post("/quote", requireCustomerOnly, OrderController.quoteCheckout);
router.post("/", requireCustomerOnly, orderCreateRateLimiter, (req, res, next) => {
  if (req.body?.address_id === undefined && req.body?.items !== undefined) {
    return LegacyOrderController.create(req, res, next);
  }
  return OrderController.createOrder(req, res, next);
});
router.patch("/:id/cancel", OrderController.cancelOrder);

// Admin
router.get("/admin", OrderController.getAdminOrders);

// Admin / Staff
router.patch("/:id/status", OrderController.updateOrderStatus);

// Chi tiết đơn của khách
router.get("/:id/after-sales", getAfterSales);
router.post("/:id/after-sales/quote", previewAfterSale);
router.post("/:id/after-sales", createAfterSale);
router.get("/:id", OrderController.getOrderById);

export default router;
