import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";

const exams = new Hono();

exams.use("*", requireAuth);

// Leaderboard for an Exam Session (hidden from students until Faculty publishes marks)
exams.get("/:sessionId/leaderboard", async (c) => {
    const user = c.get("user");
    const sessionId = Number(c.req.param("sessionId"));
    if (!sessionId) throw new HTTPException(400, { message: "Invalid session ID" });

    const sessRes = await pool.query(
        `SELECT results_published FROM exam_sessions WHERE id = $1`,
        [sessionId]
    );
    if (sessRes.rows.length === 0) {
        throw new HTTPException(404, { message: "Exam session not found" });
    }
    const published = Boolean(sessRes.rows[0].results_published);
    if (user.role !== "faculty" && !published) {
        return c.json({ results_published: false, leaderboard: [] });
    }

    const res = await pool.query(
        `SELECT u.name, u.student_id, a.score, a.total_marks,
                EXTRACT(EPOCH FROM (a.submitted_at - a.started_at))::int AS duration_sec
         FROM attempts a
         JOIN users u ON u.id = a.user_id
         WHERE a.session_id = $1 AND a.status = 'submitted'
         ORDER BY a.score DESC, duration_sec ASC
         LIMIT 20`,
        [sessionId]
    );

    return c.json({ results_published: published, leaderboard: res.rows });
});

export default exams;
