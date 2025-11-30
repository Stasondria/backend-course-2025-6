// server.js
import { Command } from "commander";
import http from "http";
import express from "express";
import multer from "multer";
import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import swaggerUi from "swagger-ui-express";
import swaggerJsdoc from "swagger-jsdoc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------- Commander: CLI параметри ----------
const program = new Command();

program
    .requiredOption("-h, --host <host>", "адреса сервера (host)")
    .requiredOption("-p, --port <port>", "порт сервера", (v) => parseInt(v, 10))
    .requiredOption("-c, --cache <dir>", "шлях до директорії кешу");

program.parse(process.argv);
const { host, port, cache } = program.opts();

// ---------- Підготовка кеш-директорії ----------
async function ensureDir(dir) {
    await fs.mkdir(dir, { recursive: true });
    console.log(`Directory ready: ${dir}`);
}

// ---------- Зберігання даних інвентаря в пам'яті ----------
let nextId = 1;
const inventory = []; // { id, name, description, photoFilename }

// ---------- Налаштування Express ----------
const app = express();

// Парсинг JSON та x-www-form-urlencoded
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Статика для форм
app.use(express.static(path.join(__dirname, "public")));

// ---------- Налаштування multer для фото ----------
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, cache);
    },
    filename: (req, file, cb) => {
        // тимчасова назва, реальне ім'я прив'яжемо до ID
        const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    },
});
const upload = multer({ storage });

// ---------- Swagger конфіг ----------
const swaggerOptions = {
    definition: {
        openapi: "3.0.0",
        info: {
            title: "Inventory Service",
            version: "1.0.0",
            description: "Simple inventory WebAPI for lab #6",
        },
        servers: [{ url: `http://${host}:${port}` }],
    },
    apis: [__filename], // беремо JSDoc з цього файлу
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

/**
 * @swagger
 * components:
 *   schemas:
 *     InventoryItem:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         inventory_name:
 *           type: string
 *         description:
 *           type: string
 *         photoUrl:
 *           type: string
 */

// ---------- Маршрути WebAPI ----------

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Реєстрація нового пристрою
 *     consumes:
 *       - multipart/form-data
 *     parameters:
 *       - in: formData
 *         name: inventory_name
 *         type: string
 *         required: true
 *       - in: formData
 *         name: description
 *         type: string
 *       - in: formData
 *         name: photo
 *         type: file
 *     responses:
 *       201:
 *         description: Created
 *       400:
 *         description: Bad Request
 */
app.post("/register", upload.single("photo"), (req, res) => {
    const { inventory_name, description } = req.body;

    if (!inventory_name) {
        return res.status(400).json({ error: "inventory_name is required" });
    }

    const id = nextId++;
    let photoFilename = null;

    if (req.file) {
        // перейменуємо файл, щоб містив ID
        const newName = `inventory_${id}${path.extname(req.file.filename)}`;
        const oldPath = path.join(cache, req.file.filename);
        const newPath = path.join(cache, newName);

        fs.rename(oldPath, newPath).catch((err) => {
            console.error("Failed to rename file:", err);
        });
        photoFilename = newName;
    }

    const item = {
        id,
        inventory_name,
        description: description || "",
        photoFilename,
    };

    inventory.push(item);

    res.status(201).json({
        message: "Item created",
        item: {
            ...item,
            photoUrl: item.photoFilename
                ? `/inventory/${item.id}/photo`
                : null,
        },
    });
});

// 405 для /register інших методів
app.all("/register", (req, res, next) => {
    if (req.method !== "POST") {
        return res.sendStatus(405);
    }
    next();
});

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Отримання списку всіх інвентаризованих речей
 *     responses:
 *       200:
 *         description: OK
 */
app.get("/inventory", (req, res) => {
    const list = inventory.map((item) => ({
        id: item.id,
        inventory_name: item.inventory_name,
        description: item.description,
        photoUrl: item.photoFilename
            ? `/inventory/${item.id}/photo`
            : null,
    }));
    res.status(200).json(list);
});

app.all("/inventory", (req, res, next) => {
    if (req.method !== "GET") {
        return res.sendStatus(405);
    }
    next();
});

/**
 * @swagger
 * /inventory/{id}:
 *   get:
 *     summary: Отримання інформації про конкретну річ
 *   put:
 *     summary: Оновлення імені або опису речі
 *   delete:
 *     summary: Видалення речі
 */

// GET /inventory/:id
app.get("/inventory/:id", (req, res) => {
    const id = Number(req.params.id);
    const item = inventory.find((x) => x.id === id);
    if (!item) {
        return res.sendStatus(404);
    }

    res.status(200).json({
        id: item.id,
        inventory_name: item.inventory_name,
        description: item.description,
        photoUrl: item.photoFilename
            ? `/inventory/${item.id}/photo`
            : null,
    });
});

// PUT /inventory/:id  (оновити name/description)
app.put("/inventory/:id", (req, res) => {
    const id = Number(req.params.id);
    const item = inventory.find((x) => x.id === id);
    if (!item) {
        return res.sendStatus(404);
    }

    const { inventory_name, description } = req.body;

    if (inventory_name !== undefined) {
        item.inventory_name = inventory_name;
    }
    if (description !== undefined) {
        item.description = description;
    }

    res.status(200).json({
        message: "Item updated",
        item: {
            id: item.id,
            inventory_name: item.inventory_name,
            description: item.description,
            photoUrl: item.photoFilename
                ? `/inventory/${item.id}/photo`
                : null,
        },
    });
});

// DELETE /inventory/:id
app.delete("/inventory/:id", async (req, res) => {
    const id = Number(req.params.id);
    const index = inventory.findIndex((x) => x.id === id);
    if (index === -1) {
        return res.sendStatus(404);
    }

    const [removed] = inventory.splice(index, 1);

    if (removed.photoFilename) {
        const photoPath = path.join(cache, removed.photoFilename);
        try {
            await fs.unlink(photoPath);
        } catch (err) {
            console.warn("Failed to delete photo:", err.message);
        }
    }

    res.status(200).json({ message: "Item deleted" });
});

// 405 для інших методів на /inventory/:id
app.all("/inventory/:id", (req, res, next) => {
    if (!["GET", "PUT", "DELETE"].includes(req.method)) {
        return res.sendStatus(405);
    }
    next();
});

/**
 * @swagger
 * /inventory/{id}/photo:
 *   get:
 *     summary: Отримання фото зображення речі
 *   put:
 *     summary: Оновлення фото зображення
 */

// GET /inventory/:id/photo
app.get("/inventory/:id/photo", async (req, res) => {
    const id = Number(req.params.id);
    const item = inventory.find((x) => x.id === id);
    if (!item || !item.photoFilename) {
        return res.sendStatus(404);
    }

    const photoPath = path.join(cache, item.photoFilename);
    try {
        await fs.access(photoPath);
        res.setHeader("Content-Type", "image/jpeg");
        res.status(200).sendFile(photoPath);
    } catch {
        res.sendStatus(404);
    }
});

// PUT /inventory/:id/photo (оновлення фото)
app.put(
    "/inventory/:id/photo",
    upload.single("photo"),
    async (req, res) => {
        const id = Number(req.params.id);
        const item = inventory.find((x) => x.id === id);
        if (!item) {
            // видалимо завантажений файл, бо річ не існує
            if (req.file) {
                await fs.unlink(req.file.path).catch(() => { });
            }
            return res.sendStatus(404);
        }

        if (!req.file) {
            return res.status(400).json({ error: "photo file is required" });
        }

        // видалити старе фото
        if (item.photoFilename) {
            const oldPhoto = path.join(cache, item.photoFilename);
            await fs.unlink(oldPhoto).catch(() => { });
        }

        const newName = `inventory_${id}${path.extname(req.file.filename)}`;
        const oldPath = path.join(cache, req.file.filename);
        const newPath = path.join(cache, newName);
        await fs.rename(oldPath, newPath);

        item.photoFilename = newName;

        res.status(200).json({
            message: "Photo updated",
            photoUrl: `/inventory/${item.id}/photo`,
        });
    }
);

app.all("/inventory/:id/photo", (req, res, next) => {
    if (!["GET", "PUT"].includes(req.method)) {
        return res.sendStatus(405);
    }
    next();
});

/**
 * @swagger
 * /search:
 *   post:
 *     summary: Пошук пристрою за ID
 *     consumes:
 *       - application/x-www-form-urlencoded
 *     parameters:
 *       - in: formData
 *         name: id
 *         type: integer
 *         required: true
 *       - in: formData
 *         name: has_photo
 *         type: string
 *     responses:
 *       200:
 *         description: OK
 *       404:
 *         description: Not Found
 */

// POST /search  (x-www-form-urlencoded)
app.post("/search", (req, res) => {
    const { id, has_photo } = req.body;
    const numericId = Number(id);
    const item = inventory.find((x) => x.id === numericId);

    if (!item) {
        return res.sendStatus(404);
    }

    let description = item.description;
    if (has_photo && item.photoFilename) {
        const photoLink = `/inventory/${item.id}/photo`;
        description += `\nPhoto: ${photoLink}`;
    }

    res.status(200).json({
        id: item.id,
        inventory_name: item.inventory_name,
        description,
    });
});

// 405 для /search інших методів
app.all("/search", (req, res, next) => {
    if (req.method !== "POST") {
        return res.sendStatus(405);
    }
    next();
});

// 404 для всього іншого
app.use((req, res) => {
    res.sendStatus(404);
});

// ---------- Запуск сервера ----------
async function start() {
    await ensureDir(cache);
    const server = http.createServer(app);
    server.listen(port, host, () => {
        console.log(`Server is running at http://${host}:${port}`);
        console.log("Swagger docs: /docs");
    });
}

start().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
});
