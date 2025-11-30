// server.js
import { Command } from "commander";
import http from "http";
import express from "express";
import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------- Налаштування Commander (CLI параметри) ----------
const program = new Command();

program
    .requiredOption("-h, --host <host>", "адреса сервера (host)")
    .requiredOption("-p, --port <port>", "порт сервера", (v) => parseInt(v, 10))
    .requiredOption("-c, --cache <dir>", "шлях до директорії кешу");

program.parse(process.argv);

const { host, port, cache } = program.opts();

// ---------- Перевірка/створення директорії кешу ----------
async function ensureCacheDir(dir) {
    try {
        await fs.mkdir(dir, { recursive: true });
        console.log(`Cache directory ready: ${dir}`);
    } catch (err) {
        console.error("Cannot create cache directory:", err);
        process.exit(1);
    }
}

// ---------- Створюємо Express-додаток і HTTP-сервер ----------
const app = express();

// Поки що просто базовий маршрут для перевірки
app.get("/", (req, res) => {
    res.status(200).send("Inventory service is running");
});

async function startServer() {
    await ensureCacheDir(cache);

    const server = http.createServer(app);

    server.listen(port, host, () => {
        console.log(`Server is listening at http://${host}:${port}`);
    });
}

startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
});
