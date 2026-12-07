import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sequelize from "./db.js";
import { Category, Order, Product, User } from "./models/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mockPath = path.resolve(__dirname, "../src/data/mockData.json");
const variant = "variantA";

try {
  const mock = JSON.parse(await readFile(mockPath, "utf8"))[variant];
  await sequelize.authenticate();
  await sequelize.sync({ alter: true });

  const categories = new Map();
  for (const item of mock.categories) {
    const [category] = await Category.findOrCreate({ where: { name: item.name } });
    categories.set(item.id, category.id);
  }

  const users = new Map();
  for (const item of mock.users) {
    const [user] = await User.findOrCreate({
      where: { login: item.login },
      defaults: { fullName: item.full_name, role: item.role_code },
    });
    users.set(item.id, user.id);
  }

  const products = new Map();
  for (const item of mock.products) {
    const [product] = await Product.findOrCreate({
      where: { name: item.name },
      defaults: {
        description: item.description,
        price: item.base_price,
        stock: item.variants.reduce((total, variantItem) => total + variantItem.quantity, 0),
        image: item.image || null,
        manufacturerName: item.manufacturer_name,
        composition: item.composition,
        variants: item.variants,
        categoryId: categories.get(item.category_id),
      },
    });
    products.set(item.id, product.id);
  }

  for (const order of mock.orders) {
    for (const [index, item] of order.items.entries()) {
      const sourceItemKey = String(item.id ?? `${order.id}-${index}`);
      await Order.findOrCreate({
        where: { sourceItemKey },
        defaults: {
          sourceOrderId: order.id,
          sourceItemKey,
          userId: users.get(order.user_id),
          productId: products.get(item.product_id),
          quantity: item.quantity,
          totalPrice: Number((item.unit_price * item.quantity).toFixed(2)),
          status: "new",
          createdAt: new Date(`${order.order_date}T12:00:00.000Z`),
        },
      });
    }
  }

  console.log(`База заполнена данными ${variant}.`);
} catch (error) {
  console.error("Ошибка заполнения базы:", error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
