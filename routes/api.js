import { Router } from "express";
import { Op } from "sequelize";
import { Category, Order, Product, User, sequelize } from "../models/index.js";

const router = Router();
const includeOrderDetails = [
  { model: Product, as: "product", include: [{ model: Category, as: "category" }] },
  { model: User, as: "user", attributes: ["id", "login", "fullName", "role"] },
];

function monthAgo() {
  const date = new Date();
  date.setMonth(date.getMonth() - 1);
  return date;
}

async function hasRecentOrder(productId, transaction) {
  return Boolean(await Order.findOne({
    where: {
      productId,
      status: { [Op.ne]: "cancelled" },
      createdAt: { [Op.gte]: monthAgo() },
    },
    transaction,
  }));
}

function productWithPrice(product, discountPercent) {
  const result = product.get({ plain: true });
  const price = Number(result.price);
  return {
    ...result,
    discountPercent,
    finalPrice: Number((price * (1 - discountPercent / 100)).toFixed(2)),
  };
}

async function requireUser(req, res, next) {
  try {
    const id = Number(req.get("x-user-id"));
    if (!Number.isInteger(id) || id < 1) {
      return res.status(401).json({ error: "Передайте корректный заголовок x-user-id." });
    }
    const user = await User.findByPk(id);
    if (!user) return res.status(401).json({ error: "Пользователь не найден." });
    req.user = user;
    return next();
  } catch (error) {
    return res.status(500).json({ error: "Не удалось проверить пользователя." });
  }
}

function canAccessOrder(user, order) {
  return user.role !== "client" || order.userId === user.id;
}

router.post("/auth/login", async (req, res) => {
  try {
    const login = typeof req.body?.login === "string" ? req.body.login.trim() : "";
    if (!login) return res.status(400).json({ error: "Укажите логин." });
    const user = await User.findOne({ where: { login }, attributes: ["id", "login", "fullName", "role"] });
    if (!user) return res.status(404).json({ error: "Пользователь не найден." });
    return res.json(user);
  } catch (error) {
    return res.status(500).json({ error: "Не удалось выполнить вход." });
  }
});

router.get("/categories", async (req, res) => {
  try {
    return res.json(await Category.findAll({ order: [["id", "ASC"]] }));
  } catch (error) {
    return res.status(500).json({ error: "Не удалось получить категории." });
  }
});

router.get("/products", async (req, res) => {
  try {
    const where = {};
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${search}%` } },
        { description: { [Op.iLike]: `%${search}%` } },
      ];
    }
    if (req.query.categoryId !== undefined) {
      const categoryId = Number(req.query.categoryId);
      if (!Number.isInteger(categoryId) || categoryId < 1) {
        return res.status(400).json({ error: "categoryId должен быть положительным числом." });
      }
      where.categoryId = categoryId;
    }
    const sort = { price_asc: "ASC", price_desc: "DESC" }[req.query.sort];
    if (req.query.sort && !sort) return res.status(400).json({ error: "Недопустимое значение sort." });
    const products = await Product.findAll({
      where,
      include: [{ model: Category, as: "category" }],
      order: sort ? [["price", sort]] : [["id", "ASC"]],
    });
    const result = await Promise.all(products.map(async (product) =>
      productWithPrice(product, await hasRecentOrder(product.id) ? 0 : 25),
    ));
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ error: "Не удалось получить товары." });
  }
});

router.get("/products/:id", async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id, { include: [{ model: Category, as: "category" }] });
    if (!product) return res.status(404).json({ error: "Товар не найден." });
    return res.json(productWithPrice(product, await hasRecentOrder(product.id) ? 0 : 25));
  } catch (error) {
    return res.status(500).json({ error: "Не удалось получить товар." });
  }
});

router.get("/orders", requireUser, async (req, res) => {
  try {
    const where = req.user.role === "client" ? { userId: req.user.id } : undefined;
    const orders = await Order.findAll({ where, include: includeOrderDetails, order: [["createdAt", "DESC"]] });
    return res.json(orders);
  } catch (error) {
    return res.status(500).json({ error: "Не удалось получить заказы." });
  }
});

router.post("/orders", requireUser, async (req, res) => {
  const quantity = Number(req.body?.quantity);
  const productId = Number(req.body?.productId);
  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ error: "quantity должен быть целым числом не меньше 1." });
  }
  if (!Number.isInteger(productId) || productId < 1) {
    return res.status(400).json({ error: "Укажите корректный productId." });
  }

  try {
    const order = await sequelize.transaction(async (transaction) => {
      const product = await Product.findByPk(productId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!product) {
        const error = new Error("Товар не найден.");
        error.status = 404;
        throw error;
      }
      if (product.stock < quantity) {
        const error = new Error("Недостаточно товара на складе.");
        error.status = 400;
        throw error;
      }
      const discounted = !(await hasRecentOrder(product.id, transaction));
      const discountPercent = discounted ? 25 : 0;
      const finalPrice = Number((Number(product.price) * (1 - discountPercent / 100)).toFixed(2));
      await product.update({ stock: product.stock - quantity }, { transaction });
      const created = await Order.create({
        userId: req.user.id,
        productId: product.id,
        quantity,
        totalPrice: Number((finalPrice * quantity).toFixed(2)),
        status: "new",
      }, { transaction });
      return { created, discountPercent, finalPrice };
    });
    const details = await Order.findByPk(order.created.id, { include: includeOrderDetails });
    return res.status(201).json({ ...details.get({ plain: true }), discountPercent: order.discountPercent, finalPrice: order.finalPrice });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.status ? error.message : "Не удалось создать заказ." });
  }
});

router.patch("/orders/:id", requireUser, async (req, res) => {
  const { status } = req.body ?? {};
  if (!["new", "completed", "cancelled"].includes(status)) {
    return res.status(400).json({ error: "status должен быть new, completed или cancelled." });
  }
  try {
    const result = await sequelize.transaction(async (transaction) => {
      const order = await Order.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!order) return { statusCode: 404, body: { error: "Заказ не найден." } };
      if (!canAccessOrder(req.user, order)) return { statusCode: 403, body: { error: "Нет доступа к этому заказу." } };
      if (order.status === "cancelled") return { statusCode: 400, body: { error: "Отменённый заказ нельзя изменить повторно." } };
      if (status === "cancelled") {
        const product = await Product.findByPk(order.productId, { transaction, lock: transaction.LOCK.UPDATE });
        if (product) await product.update({ stock: product.stock + order.quantity }, { transaction });
      }
      await order.update({ status }, { transaction });
      return { statusCode: 200, body: order };
    });
    if (result.statusCode !== 200) return res.status(result.statusCode).json(result.body);
    const updated = await Order.findByPk(result.body.id, { include: includeOrderDetails });
    return res.json(updated);
  } catch (error) {
    return res.status(500).json({ error: "Не удалось изменить заказ." });
  }
});

router.delete("/orders/:id", requireUser, async (req, res) => {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Удалять заказы может только администратор." });
  try {
    const result = await sequelize.transaction(async (transaction) => {
      const order = await Order.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!order) return false;
      if (order.status !== "cancelled") {
        const product = await Product.findByPk(order.productId, { transaction, lock: transaction.LOCK.UPDATE });
        if (product) await product.update({ stock: product.stock + order.quantity }, { transaction });
      }
      await order.destroy({ transaction });
      return true;
    });
    if (!result) return res.status(404).json({ error: "Заказ не найден." });
    return res.json({ message: "Заказ удалён." });
  } catch (error) {
    return res.status(500).json({ error: "Не удалось удалить заказ." });
  }
});

export default router;
