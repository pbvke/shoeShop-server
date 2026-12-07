import "dotenv/config";
import cors from "cors";
import express from "express";
import api from "./routes/api.js";
import sequelize from "./db.js";

const app = express();
const port = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json());
app.use("/api", api);
app.use((req, res) => res.status(404).json({ error: "Маршрут не найден." }));
app.use((error, req, res, next) => {
  res.status(error.status || 500).json({ error: error.message || "Внутренняя ошибка сервера." });
});

try {
  await sequelize.authenticate();
  app.listen(port, () => console.log(`API работает на http://localhost:${port}`));
} catch (error) {
  console.error("Не удалось подключиться к PostgreSQL:", error.message);
  process.exitCode = 1;
}
