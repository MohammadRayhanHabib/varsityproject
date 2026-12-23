import { Hono } from "hono";
import { logger } from "hono/logger";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { requestId } from "hono/request-id";
import { HTTPException } from "hono/http-exception";
import { pool } from "../backend/src/db.js";
import { timing } from "../backend/src/middleware/timing.js";
import auth from "../backend/src/routes/auth.js";
import faculty from "../backend/src/routes/faculty.js";
import student from "../backend/src/routes/student.js";
import exams from "../backend/src/routes/exams.js";

const app = new Hono();

app.use(logger());
app.use(timing);
app.use(requestId());
app.use(secureHeaders({ crossOriginResourcePolicy: "cross-origin" }));
app.use("*", cors());

app.get("/", (c) => c.redirect("/index.html", 302));
app.get("/login-page.html", (c) => c.redirect("/index.html", 301));

app.get("/health", async (c) => {
    const result = await pool.query("SELECT NOW()");
    return c.json({ ok: true, dbTime: result.rows[0].now });
});

const api = new Hono().basePath("/api");
api.route("/auth", auth);
api.route("/faculty", faculty);
api.route("/student", student);
api.route("/exams", exams);
app.route("/", api);

app.notFound((c) => {
    return c.json(
        { error: { message: `Not found: ${c.req.path}`, requestId: c.get("requestId") } },
        404
    );
});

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
