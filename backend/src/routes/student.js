import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { pool } from "../db.js";
import { requireAuth, requireStudent } from "../middleware/auth.js";

const student = new Hono();

// All /api/student/* routes require a logged-in Student user
student.use("*", requireAuth, requireStudent);

// 1. Join an Active Exam using a Short 6-char Exam Code (returns full CUB Paper Header + Questions)
student.post("/exams/join", async (c) => {
    const user = c.get("user");
    const body = await c.req.json();
    const examCode = (body.exam_code || "").trim().toUpperCase();

    if (!examCode) {
        throw new HTTPException(400, { message: "Please enter an exam code" });
    }

    const sessionRes = await pool.query(
        `SELECT id, quiz_id, exam_code, session_title, time_limit_sec,
                school_name, department_name, exam_term, course_code,
                course_teacher, exam_date, instructions, status
         FROM exam_sessions
         WHERE exam_code = $1`,
        [examCode]
    );

    if (sessionRes.rows.length === 0) {
        throw new HTTPException(404, { message: "Invalid exam code. Please check and try again." });
    }

    const session = sessionRes.rows[0];
    if (session.status !== "active") {
        throw new HTTPException(400, { message: "This exam session has already ended." });
    }

    // Detect available Question Sets (e.g. ['A'] or ['A','B','C','D']) for balanced student distribution
    const setsRes = await pool.query(
        `SELECT DISTINCT question_set
         FROM questions
         WHERE quiz_id = $1
         ORDER BY question_set ASC`,
        [session.quiz_id]
    );
    const availableSets = setsRes.rows.map((r) => r.question_set);
    if (availableSets.length === 0) {
        throw new HTTPException(400, { message: "This exam paper has no questions yet." });
    }

    const existingRes = await pool.query(
        `SELECT * FROM attempts WHERE session_id = $1 AND user_id = $2`,
        [session.id, user.id]
    );

    let attempt;
    let assignedSet;

    if (existingRes.rows.length > 0) {
        attempt = existingRes.rows[0];
        if (attempt.status !== "in_progress") {
            throw new HTTPException(409, {
                message: "You have already completed this exam.",
            });
        }
        assignedSet = availableSets.includes(attempt.assigned_set)
            ? attempt.assigned_set
            : availableSets[0];
    } else {
        // Auto-distribute students evenly across sets (least-used set first: A -> B -> C -> D)
        if (availableSets.length === 1) {
            assignedSet = availableSets[0];
        } else {
            const countsRes = await pool.query(
                `SELECT assigned_set, COUNT(*)::int AS cnt
                 FROM attempts
                 WHERE session_id = $1
                 GROUP BY assigned_set`,
                [session.id]
            );
            const countMap = new Map(countsRes.rows.map((r) => [r.assigned_set, r.cnt]));
            assignedSet = availableSets.reduce((best, s) => {
                const cCur = countMap.get(s) || 0;
                const cBest = countMap.get(best) || 0;
                return cCur < cBest ? s : best;
            }, availableSets[0]);
        }

        const setMarksRes = await pool.query(
            `SELECT COALESCE(SUM(marks), 0)::int AS total_marks
             FROM questions
             WHERE quiz_id = $1 AND question_set = $2`,
            [session.quiz_id, assignedSet]
        );
        const totalMarksForSet = setMarksRes.rows[0].total_marks;

        const createRes = await pool.query(
            `INSERT INTO attempts (session_id, user_id, status, assigned_set, total_marks)
             VALUES ($1, $2, 'in_progress', $3, $4)
             RETURNING *`,
            [session.id, user.id, assignedSet, totalMarksForSet]
        );
        attempt = createRes.rows[0];
    }

    // Fetch ONLY questions belonging to this student's assigned set (WITHOUT correct_option)
    const questionsRes = await pool.query(
        `SELECT id, question_type, question_text, image_url, question_set,
                option_a, option_b, option_c, option_d, marks
         FROM questions
         WHERE quiz_id = $1 AND question_set = $2
         ORDER BY id ASC`,
        [session.quiz_id, assignedSet]
    );
    const totalMarks = questionsRes.rows.reduce((sum, q) => sum + q.marks, 0);

    const expiresAt = new Date(
        new Date(attempt.started_at).getTime() + session.time_limit_sec * 1000
    ).toISOString();

    return c.json({
        attempt_id: attempt.id,
        session_id: session.id,
        exam_code: session.exam_code,
        session_title: session.session_title,
        assigned_set: assignedSet,
        total_sets: availableSets.length,
        school_name: session.school_name,
        department_name: session.department_name,
        exam_term: session.exam_term,
        course_code: session.course_code,
        course_teacher: session.course_teacher,
        exam_date: session.exam_date,
        instructions: session.instructions,
        time_limit_sec: session.time_limit_sec,
        started_at: attempt.started_at,
        expires_at: expiresAt,
        total_marks: totalMarks,
        questions: questionsRes.rows,
    });
});

// 2. Submit Exam Answers (MCQ auto-graded on server, Written saved for review)
student.post("/attempts/:id/submit", async (c) => {
    const user = c.get("user");
    const attemptId = Number(c.req.param("id"));
    if (!attemptId) throw new HTTPException(400, { message: "Invalid attempt ID" });

    const body = await c.req.json();
    const answersMap = body.answers && typeof body.answers === "object" ? body.answers : {};

    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        const attemptRes = await client.query(
            `SELECT a.*, s.quiz_id, s.time_limit_sec, s.results_published
             FROM attempts a
             JOIN exam_sessions s ON s.id = a.session_id
             WHERE a.id = $1 AND a.user_id = $2
             FOR UPDATE`,
            [attemptId, user.id]
        );

        if (attemptRes.rows.length === 0) {
            throw new HTTPException(404, { message: "Exam attempt not found" });
        }

        const attempt = attemptRes.rows[0];
        if (attempt.status !== "in_progress") {
            throw new HTTPException(409, { message: "This exam was already submitted" });
        }

        // Strict server-side time-limit check (15-second grace for auto-submit network latency)
        const elapsedSec = Math.max(
            0,
            Math.floor((Date.now() - new Date(attempt.started_at).getTime()) / 1000)
        );
        const submittedOnTime = elapsedSec <= attempt.time_limit_sec + 15;
        const finalStatus = submittedOnTime ? "submitted" : "expired";

        const qRes = await client.query(
            `SELECT id, question_type, correct_option, marks
             FROM questions
             WHERE quiz_id = $1 AND question_set = $2
             ORDER BY id ASC`,
            [attempt.quiz_id, attempt.assigned_set || "A"]
        );

        let score = 0;
        let totalMarks = 0;

        for (const q of qRes.rows) {
            totalMarks += q.marks;
            const raw = answersMap[String(q.id)] ?? answersMap[q.id] ?? null;

            let selected = null;
            let writtenText = null;
            let isCorrect = false;
            let marksAwarded = 0;

            if (q.question_type === "written") {
                writtenText = raw ? String(raw).trim() : "";
            } else {
                selected =
                    raw && ["A", "B", "C", "D"].includes(String(raw).toUpperCase())
                        ? String(raw).toUpperCase()
                        : null;
                isCorrect = submittedOnTime && selected === q.correct_option;
                if (isCorrect) {
                    marksAwarded = q.marks;
                    score += q.marks;
                }
            }

            await client.query(
                `INSERT INTO attempt_answers (
                    attempt_id, question_id, selected_option, written_answer, is_correct, marks_awarded
                 )
                 VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (attempt_id, question_id)
                 DO UPDATE SET selected_option = EXCLUDED.selected_option,
                               written_answer = EXCLUDED.written_answer,
                               is_correct = EXCLUDED.is_correct,
                               marks_awarded = EXCLUDED.marks_awarded`,
                [attemptId, q.id, selected, writtenText, isCorrect, marksAwarded]
            );
        }

        await client.query(
            `UPDATE attempts
             SET status = $1, score = $2, total_marks = $3, submitted_at = NOW()
             WHERE id = $4`,
            [finalStatus, score, totalMarks, attemptId]
        );

        await client.query("COMMIT");

        const published = Boolean(attempt.results_published);
        const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
        return c.json({
            attempt_id: attemptId,
            session_id: attempt.session_id,
            status: finalStatus,
            on_time: submittedOnTime,
            elapsed_sec: elapsedSec,
            results_published: published,
            score: published ? score : null,
            total_marks: totalMarks,
            percentage: published ? percentage : null,
        });
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
});

// 3. Get Logged-in Student's Past Exam Attempts (hides marks until Faculty publishes)
student.get("/attempts/my", async (c) => {
    const user = c.get("user");
    const res = await pool.query(
        `SELECT a.id AS attempt_id, a.session_id, s.session_title, s.course_code, s.exam_code,
                s.results_published, a.status, a.assigned_set, a.score, a.total_marks, a.started_at, a.submitted_at
         FROM attempts a
         JOIN exam_sessions s ON s.id = a.session_id
         WHERE a.user_id = $1
         ORDER BY a.started_at DESC`,
        [user.id]
    );
    const attempts = res.rows.map((row) => ({
        ...row,
        score: row.results_published ? row.score : null,
    }));
    return c.json({ attempts });
});

// 4. Review a Submitted Attempt (hidden until Faculty publishes results)
student.get("/attempts/:id/review", async (c) => {
    const user = c.get("user");
    const attemptId = Number(c.req.param("id"));
    if (!attemptId) throw new HTTPException(400, { message: "Invalid attempt ID" });

    const attemptRes = await pool.query(
        `SELECT a.id AS attempt_id, a.session_id, a.status, a.assigned_set, a.score, a.total_marks,
                a.started_at, a.submitted_at, s.session_title, s.course_code, s.exam_code,
                s.quiz_id, s.results_published
         FROM attempts a
         JOIN exam_sessions s ON s.id = a.session_id
         WHERE a.id = $1 AND a.user_id = $2`,
        [attemptId, user.id]
    );

    if (attemptRes.rows.length === 0) {
        throw new HTTPException(404, { message: "Attempt not found" });
    }

    const attempt = attemptRes.rows[0];
    if (attempt.status === "in_progress") {
        throw new HTTPException(400, { message: "Submit the exam first to view answers" });
    }

    if (!attempt.results_published) {
        return c.json({
            results_published: false,
            attempt: { ...attempt, score: null },
            review: [],
        });
    }

    const reviewRes = await pool.query(
        `SELECT q.id AS question_id, q.question_type, q.question_text, q.image_url, q.question_set,
                q.option_a, q.option_b, q.option_c, q.option_d,
                q.correct_option, q.marks,
                aa.selected_option, aa.written_answer,
                COALESCE(aa.is_correct, FALSE) AS is_correct,
                COALESCE(aa.marks_awarded, 0) AS marks_awarded
         FROM questions q
         LEFT JOIN attempt_answers aa
           ON aa.question_id = q.id AND aa.attempt_id = $1
         WHERE q.quiz_id = $2 AND q.question_set = $3
         ORDER BY q.id ASC`,
        [attemptId, attempt.quiz_id, attempt.assigned_set || "A"]
    );

    return c.json({
        results_published: true,
        attempt,
        review: reviewRes.rows,
    });
});

export default student;
