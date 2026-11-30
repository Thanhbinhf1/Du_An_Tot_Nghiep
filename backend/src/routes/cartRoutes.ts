import { Router } from "express";
import { normalizeRequestBody } from "../middlewares/requestBodyMiddleware.js";
import { protect, requireCustomerOnly } from "../middlewares/authMiddleware.js";
import { CartController } from "../controllers/cartController.js";

const router = Router();
router.use(normalizeRequestBody);

router.use(protect);

// Xem giỏ hàng
router.get("/", CartController.getCart);

// Thêm sản phẩm (chỉ khách hàng)
router.post("/items", requireCustomerOnly, CartController.addItem);

// Cập nhật số lượng (chỉ khách hàng)
router.patch("/items/:itemId", requireCustomerOnly, CartController.updateItem);

// Xóa một sản phẩm
router.delete("/items/:itemId", CartController.deleteItem);

// Xóa toàn bộ giỏ hàng
router.delete("/", CartController.clearCart);

export default router;
