import "dotenv/config";
import { Sequelize } from "sequelize";

const required = ["DB_NAME", "DB_USER", "DB_PASSWORD", "DB_HOST"];
const missing = required.filter((key) => !process.env[key]);

if (missing.length) {
  throw new Error(`Заполните переменные в .env: ${missing.join(", ")}`);
}

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    dialect: "postgres",
    logging: false,
  },
);

export default sequelize;
