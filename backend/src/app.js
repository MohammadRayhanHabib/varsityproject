import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { logger } from "hono/logger";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { requestId } from "hono/request-id";
import { HTTPException } from "hono/http-exception";
import { pool } from "./db.js";
import { timing } from "./middleware/timing.js";
import auth from "./routes/auth.js";
import faculty from "./routes/faculty.js";
import student from "./routes/student.js";
import exams from "./routes/exams.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, "../uploads");

const MIME_MAP = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
};

const app = new Hono();

// 1. Global Middlewares (modern hono-shop style)
app.use(logger());
app.use(timing);
app.use(requestId());
app.use(secureHeaders({ crossOriginResourcePolicy: "cross-origin" }));
app.use("*", cors());

// Serve uploaded question images cleanly
app.get("/uploads/:filename", (c) => {
    const safeName = path.basename(c.req.param("filename"));
    const ext = path.extname(safeName).toLowerCase();
    const contentType = MIME_MAP[ext];
    if (!contentType) {
        return c.text("Unsupported file type", 400);
    }

    const filePath = path.join(UPLOADS_DIR, safeName);
    if (!fs.existsSync(filePath)) {
        return c.text("Image not found", 404);
    }

    const bytes = fs.readFileSync(filePath);
    return c.body(bytes, 200, {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "Cross-Origin-Resource-Policy": "cross-origin",
    });
});

// 2. Health Check (verifies Hono + Neon PostgreSQL)
app.get("/health", async (c) => {
    const result = await pool.query("SELECT NOW()");
    return c.json({ ok: true, dbTime: result.rows[0].now });
});

// 3. Modular API Routes under /api
const api = new Hono().basePath("/api");
api.route("/auth", auth);
api.route("/faculty", faculty);
api.route("/student", student);
api.route("/exams", exams);
app.route("/", api);

// 4. Clean 404 Handler
app.notFound((c) => {
    return c.json(
        { error: { message: `Not found: ${c.req.path}`, requestId: c.get("requestId") } },
        404
    );
});

// 5. Centralized Error Handler
app.onError(async (err, c) => {
    if (err instanceof HTTPException) {
        const message = err.message || (await err.getResponse().text());
        return c.json({ error: { message, requestId: c.get("requestId") } }, err.status);
    }
    console.error("Unhandled Error:", err);
    return c.json(
        { error: { message: "Internal server error", requestId: c.get("requestId") } },
        500
    );
});

export default app;
