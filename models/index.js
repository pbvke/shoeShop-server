import { DataTypes } from "sequelize";
import sequelize from "../db.js";

export const Category = sequelize.define("Category", {
  name: { type: DataTypes.STRING, allowNull: false, unique: true },
});

export const User = sequelize.define("User", {
  login: { type: DataTypes.STRING, allowNull: false, unique: true },
  fullName: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.ENUM("client", "manager", "admin"), allowNull: false },
});

export const Product = sequelize.define("Product", {
  name: { type: DataTypes.STRING, allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
  price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, validate: { min: 0 } },
  stock: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 0 } },
  image: { type: DataTypes.STRING, allowNull: true },
  manufacturerName: { type: DataTypes.STRING, allowNull: false, defaultValue: "" },
  composition: { type: DataTypes.TEXT, allowNull: false, defaultValue: "" },
  variants: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
});

export const Order = sequelize.define("Order", {
  quantity: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1 } },
  totalPrice: { type: DataTypes.DECIMAL(12, 2), allowNull: false, validate: { min: 0 } },
  status: { type: DataTypes.ENUM("new", "completed", "cancelled"), allowNull: false, defaultValue: "new" },
  sourceOrderId: { type: DataTypes.INTEGER, allowNull: true },
  sourceItemKey: { type: DataTypes.STRING, allowNull: true, unique: true },
});

Category.hasMany(Product, { as: "products", foreignKey: { name: "categoryId", allowNull: false } });
Product.belongsTo(Category, { as: "category", foreignKey: { name: "categoryId", allowNull: false } });
User.hasMany(Order, { as: "orders", foreignKey: { name: "userId", allowNull: false } });
Order.belongsTo(User, { as: "user", foreignKey: { name: "userId", allowNull: false } });
Product.hasMany(Order, { as: "orders", foreignKey: { name: "productId", allowNull: false } });
Order.belongsTo(Product, { as: "product", foreignKey: { name: "productId", allowNull: false } });

export { sequelize };
