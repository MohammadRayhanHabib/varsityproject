import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { pool } from "../db.js";
import { requireAuth, requireFaculty } from "../middleware/auth.js";
import { generateExamCode } from "../utils/examCode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, "../../uploads");

const ALLOWED_IMAGE_EXT = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
};

const faculty = new Hono();

// All /api/faculty/* routes require a logged-in Faculty user
faculty.use("*", requireAuth, requireFaculty);

// 0. Upload Question Diagram / Image (PNG, JPG, WEBP, GIF — max 5MB)
faculty.post("/upload-image", async (c) => {
    const body = await c.req.parseBody();
    const file = body.image || body.file;

    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
        throw new HTTPException(400, { message: "Please select an image file to upload" });
    }

    const ext = ALLOWED_IMAGE_EXT[(file.type || "").toLowerCase()];
    if (!ext) {
        throw new HTTPException(400, { message: "Only PNG, JPG, WEBP, or GIF images are allowed" });
    }

    const maxBytes = process.env.VERCEL ? 2 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
        throw new HTTPException(400, {
            message: process.env.VERCEL
                ? "Image must be smaller than 2 MB"
                : "Image must be smaller than 5 MB",
        });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // On Vercel serverless (read-only filesystem), store as inline data URI in PostgreSQL
    if (process.env.VERCEL) {
        const mime = (file.type || "image/png").toLowerCase();
        return c.json({ image_url: `data:${mime};base64,${buffer.toString("base64")}` }, 201);
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const filename = `q_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);

    const origin = new URL(c.req.url).origin;
    return c.json({ image_url: `${origin}/uploads/${filename}` }, 201);
});

function formatTodayDate() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

const ALLOWED_SETS = ["A", "B", "C", "D"];
function normalizeSet(val) {
    const s = String(val || "A").trim().toUpperCase();
    return ALLOWED_SETS.includes(s) ? s : "A";
}

// 1. Get all Draft Question Themes & Faculty Quizzes (MCQ Quizzes first!)
faculty.get("/themes", async (c) => {
    const res = await pool.query(`
        SELECT q.id, q.title, q.description, q.theme_category,
               q.is_draft_theme, q.default_time_sec,
               q.school_name, q.department_name, q.exam_term,
               q.course_code, q.course_teacher, q.instructions, q.created_at,
               COUNT(qs.id)::int AS question_count,
               COUNT(qs.id) FILTER (WHERE qs.question_type = 'written')::int AS written_count,
               COUNT(qs.id) FILTER (WHERE qs.question_type = 'mcq')::int AS mcq_count,
               COALESCE(SUM(qs.marks), 0)::int AS total_marks,
               COALESCE(
                   ARRAY_AGG(DISTINCT qs.question_set ORDER BY qs.question_set)
                   FILTER (WHERE qs.question_set IS NOT NULL),
                   ARRAY['A']::varchar[]
               ) AS question_sets
        FROM quizzes q
        LEFT JOIN questions qs ON qs.quiz_id = q.id
        GROUP BY q.id
        ORDER BY (COUNT(qs.id) FILTER (WHERE qs.question_type = 'mcq') > 0) DESC,
                 q.is_draft_theme DESC,
                 q.id ASC
    `);
    return c.json({ themes: res.rows });
});

// 2. Get one Quiz with all its Questions (for CUB Paper Preview & Editor)
faculty.get("/quizzes/:id", async (c) => {
    const quizId = Number(c.req.param("id"));
    if (!quizId) throw new HTTPException(400, { message: "Invalid quiz ID" });

    const quizRes = await pool.query("SELECT * FROM quizzes WHERE id = $1", [quizId]);
    if (quizRes.rows.length === 0) {
        throw new HTTPException(404, { message: "Quiz not found" });
    }

    const qRes = await pool.query(
        `SELECT id, question_type, question_text, image_url, question_set,
                option_a, option_b, option_c, option_d, correct_option, marks
         FROM questions
         WHERE quiz_id = $1
         ORDER BY question_set ASC, id ASC`,
        [quizId]
    );

    return c.json({ quiz: quizRes.rows[0], questions: qRes.rows });
});

// 3. Create a new Custom CUB Question Paper / Quiz
faculty.post("/quizzes", async (c) => {
    const user = c.get("user");
    const body = await c.req.json();

    const title = (body.title || "").trim();
    const description = (body.description || "").trim();
    const category = (body.theme_category || "CUB Exam Paper").trim();
    const defaultTimeSec = Number(body.default_time_sec) || 3600;
    const schoolName = (body.school_name || "SCHOOL OF SCIENCE AND ENGINEERING").trim();
    const deptName = (body.department_name || "Department of Computer Science and Engineering").trim();
    const examTerm = (body.exam_term || "Final Examination, Summer 2026").trim();
    const courseCode = (body.course_code || "CSE-1303.1").trim();
    const courseTeacher = (body.course_teacher || user.name).trim();
    const instructions = (
        body.instructions ||
        "(Answer all questions. Figures in the right margin indicate full marks. Parts of the same questions are to be answered sequentially.)"
    ).trim();

    if (!title) {
        throw new HTTPException(400, { message: "Course / Paper title is required" });
    }

    const res = await pool.query(
        `INSERT INTO quizzes (
            title, description, theme_category, is_draft_theme, default_time_sec,
            school_name, department_name, exam_term, course_code, course_teacher, instructions, created_by
         )
         VALUES ($1, $2, $3, FALSE, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [
            title,
            description,
            category,
            defaultTimeSec,
            schoolName,
            deptName,
            examTerm,
            courseCode,
            courseTeacher,
            instructions,
            user.id,
        ]
    );

    return c.json({ quiz: res.rows[0] }, 201);
});

// 4. Add a Question (MCQ or Written) to a Quiz/Theme
faculty.post("/quizzes/:id/questions", async (c) => {
    const quizId = Number(c.req.param("id"));
    const body = await c.req.json();

    const qType = body.question_type === "written" ? "written" : "mcq";
    const questionText = (body.question_text || "").trim();
    const imageUrl = (body.image_url || "").trim() || null;
    const questionSet = normalizeSet(body.question_set);
    const marks = Number(body.marks) || (qType === "written" ? 5 : 2);

    if (!quizId || !questionText) {
        throw new HTTPException(400, { message: "Question text is required" });
    }

    let optionA = null;
    let optionB = null;
    let optionC = null;
    let optionD = null;
    let correctOption = null;

    if (qType === "mcq") {
        optionA = (body.option_a || "").trim();
        optionB = (body.option_b || "").trim();
        optionC = (body.option_c || "").trim();
        optionD = (body.option_d || "").trim();
        correctOption = (body.correct_option || "").trim().toUpperCase();

        if (!optionA || !optionB || !optionC || !optionD) {
            throw new HTTPException(400, { message: "All 4 options (A-D) are required for MCQ questions" });
        }
        if (!["A", "B", "C", "D"].includes(correctOption)) {
            throw new HTTPException(400, { message: "correct_option must be A, B, C, or D" });
        }
    }

    const res = await pool.query(
        `INSERT INTO questions (
            quiz_id, question_type, question_text, image_url, question_set,
            option_a, option_b, option_c, option_d, correct_option, marks
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [quizId, qType, questionText, imageUrl, questionSet, optionA, optionB, optionC, optionD, correctOption, marks]
    );

    return c.json({ question: res.rows[0] }, 201);
});

// 5. Delete a Question
faculty.delete("/questions/:id", async (c) => {
    const questionId = Number(c.req.param("id"));
    if (!questionId) throw new HTTPException(400, { message: "Invalid question ID" });

    const res = await pool.query("DELETE FROM questions WHERE id = $1 RETURNING id", [questionId]);
    if (res.rows.length === 0) {
        throw new HTTPException(404, { message: "Question not found" });
    }
    return c.json({ ok: true, deletedId: questionId });
});

// Shared helper to validate and save a full CUB Paper (Header + Questions) in one transaction
async function savePaperTransaction(user, quizId, body) {
    const title = (body.title || "").trim();
    const courseCode = (body.course_code || "CSE-1303.1").trim();
    const schoolName = (body.school_name || "SCHOOL OF SCIENCE AND ENGINEERING").trim();
    const deptName = (body.department_name || "Department of Computer Science and Engineering").trim();
    const examTerm = (body.exam_term || "Quiz 01, Fall 2026").trim();
    const courseTeacher = (body.course_teacher || user.name).trim();
    const defaultTimeSec = Math.max(60, Number(body.default_time_sec) || 900);
    const instructions = (
        body.instructions ||
        "(Answer all questions. Figures in the right margin indicate full marks. Select the best option for each question.)"
    ).trim();
    const description = (body.description || `${examTerm} — ${courseCode}`).trim();
    const category = (body.theme_category || "CUB Quiz").trim();
    const questions = Array.isArray(body.questions) ? body.questions : [];

    if (!title) {
        throw new HTTPException(400, { message: "Course / Quiz title is required" });
    }
    if (questions.length === 0) {
        throw new HTTPException(400, { message: "Add at least 1 question before saving" });
    }

    for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const qType = q.question_type === "written" ? "written" : "mcq";
        if (!(q.question_text || "").trim()) {
            throw new HTTPException(400, { message: `Question ${i + 1} text cannot be empty` });
        }
        if (qType === "mcq") {
            const opts = [q.option_a, q.option_b, q.option_c, q.option_d].map((v) => (v || "").trim());
            if (opts.some((v) => !v)) {
                throw new HTTPException(400, {
                    message: `Question ${i + 1} needs all 4 options (a, b, c, d)`,
                });
            }
            const corr = (q.correct_option || "").trim().toUpperCase();
            if (!["A", "B", "C", "D"].includes(corr)) {
                throw new HTTPException(400, {
                    message: `Question ${i + 1}: click an option to point the correct answer`,
                });
            }
        }
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        let savedQuiz;
        if (quizId) {
            const upd = await client.query(
                `UPDATE quizzes
                 SET title = $1, description = $2, default_time_sec = $3,
                     school_name = $4, department_name = $5, exam_term = $6,
                     course_code = $7, course_teacher = $8, instructions = $9
                 WHERE id = $10
                 RETURNING *`,
                [
                    title,
                    description,
                    defaultTimeSec,
                    schoolName,
                    deptName,
                    examTerm,
                    courseCode,
                    courseTeacher,
                    instructions,
                    quizId,
                ]
            );
            if (upd.rows.length === 0) {
                throw new HTTPException(404, { message: "Quiz paper not found" });
            }
            savedQuiz = upd.rows[0];
        } else {
            const ins = await client.query(
                `INSERT INTO quizzes (
                    title, description, theme_category, is_draft_theme, default_time_sec,
                    school_name, department_name, exam_term, course_code, course_teacher, instructions, created_by
                 )
                 VALUES ($1, $2, $3, FALSE, $4, $5, $6, $7, $8, $9, $10, $11)
                 RETURNING *`,
                [
                    title,
                    description,
                    category,
                    defaultTimeSec,
                    schoolName,
                    deptName,
                    examTerm,
                    courseCode,
                    courseTeacher,
                    instructions,
                    user.id,
                ]
            );
            savedQuiz = ins.rows[0];
        }

        // Sync questions: update kept ones, insert new ones, delete removed ones
        const keptIds = [];
        for (const q of questions) {
            const qType = q.question_type === "written" ? "written" : "mcq";
            const qText = (q.question_text || "").trim();
            const imageUrl = (q.image_url || "").trim() || null;
            const questionSet = normalizeSet(q.question_set);
            const marks = Math.max(1, Number(q.marks) || 1);
            const optA = qType === "mcq" ? (q.option_a || "").trim() : null;
            const optB = qType === "mcq" ? (q.option_b || "").trim() : null;
            const optC = qType === "mcq" ? (q.option_c || "").trim() : null;
            const optD = qType === "mcq" ? (q.option_d || "").trim() : null;
            const correct = qType === "mcq" ? (q.correct_option || "A").trim().toUpperCase() : null;

            const existingId = Number(q.id) || 0;
            if (existingId > 0 && quizId) {
                const updQ = await client.query(
                    `UPDATE questions
                     SET question_type = $1, question_text = $2, image_url = $3, question_set = $4,
                         option_a = $5, option_b = $6, option_c = $7, option_d = $8,
                         correct_option = $9, marks = $10
                     WHERE id = $11 AND quiz_id = $12
                     RETURNING id`,
                    [qType, qText, imageUrl, questionSet, optA, optB, optC, optD, correct, marks, existingId, savedQuiz.id]
                );
                if (updQ.rows.length > 0) {
                    keptIds.push(updQ.rows[0].id);
                    continue;
                }
            }

            const insQ = await client.query(
                `INSERT INTO questions (
                    quiz_id, question_type, question_text, image_url, question_set,
                    option_a, option_b, option_c, option_d, correct_option, marks
                 )
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
                 RETURNING id`,
                [savedQuiz.id, qType, qText, imageUrl, questionSet, optA, optB, optC, optD, correct, marks]
            );
            keptIds.push(insQ.rows[0].id);
        }

        if (quizId) {
            await client.query(
                `DELETE FROM questions
                 WHERE quiz_id = $1 AND NOT (id = ANY($2::int[]))`,
                [savedQuiz.id, keptIds]
            );
        }

        const finalQs = await client.query(
            `SELECT id, question_type, question_text, image_url, question_set,
                    option_a, option_b, option_c, option_d, correct_option, marks
             FROM questions
             WHERE quiz_id = $1
             ORDER BY question_set ASC, id ASC`,
            [savedQuiz.id]
        );

        await client.query("COMMIT");
        return { quiz: savedQuiz, questions: finalQs.rows };
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
}

// 5b. Create a new CUB Paper (Header + Questions) from Canva-style Editor
faculty.post("/quizzes/paper", async (c) => {
    const user = c.get("user");
    const body = await c.req.json();
    const result = await savePaperTransaction(user, null, body);
    return c.json(result, 201);
});

// 5c. Save edits to an existing CUB Paper (Header + Questions) from Canva-style Editor
faculty.put("/quizzes/:id/paper", async (c) => {
    const user = c.get("user");
    const quizId = Number(c.req.param("id"));
    if (!quizId) throw new HTTPException(400, { message: "Invalid quiz ID" });

    const body = await c.req.json();
    const result = await savePaperTransaction(user, quizId, body);
    return c.json(result);
});

// 5d. Delete a Custom Quiz/Paper (keeps built-in Demo Quiz / Demo Exam safe if desired, or deletes custom ones)
faculty.delete("/quizzes/:id", async (c) => {
    const quizId = Number(c.req.param("id"));
    if (!quizId) throw new HTTPException(400, { message: "Invalid quiz ID" });

    const res = await pool.query("DELETE FROM quizzes WHERE id = $1 RETURNING id, title", [quizId]);
    if (res.rows.length === 0) {
        throw new HTTPException(404, { message: "Paper not found" });
    }
    return c.json({ ok: true, deleted: res.rows[0] });
});

// 6. Start a Live Exam Session -> copies CUB Header Metadata & generates 6-char Exam Code
faculty.post("/exams/start", async (c) => {
    const user = c.get("user");
    const body = await c.req.json();
    const quizId = Number(body.quiz_id);

    if (!quizId) throw new HTTPException(400, { message: "quiz_id is required" });

    const quizRes = await pool.query(
        `SELECT q.*, COUNT(qs.id)::int AS question_count
         FROM quizzes q
         LEFT JOIN questions qs ON qs.quiz_id = q.id
         WHERE q.id = $1
         GROUP BY q.id`,
        [quizId]
    );

    if (quizRes.rows.length === 0) {
        throw new HTTPException(404, { message: "Quiz/theme not found" });
    }
    const quiz = quizRes.rows[0];
    if (quiz.question_count === 0) {
        throw new HTTPException(400, { message: "Add at least 1 question before starting an exam" });
    }

    const sessionTitle = (body.session_title || "").trim() || quiz.title;
    const timeLimitSec = Number(body.time_limit_sec) || quiz.default_time_sec || 600;
    const examDate = (body.exam_date || "").trim() || formatTodayDate();

    let session = null;
    for (let i = 0; i < 5; i++) {
        const code = generateExamCode(6);
        try {
            const insertRes = await pool.query(
                `INSERT INTO exam_sessions (
                    quiz_id, exam_code, session_title, time_limit_sec,
                    school_name, department_name, exam_term, course_code,
                    course_teacher, exam_date, instructions, status, started_by
                 )
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'active', $12)
                 RETURNING *`,
                [
                    quizId,
                    code,
                    sessionTitle,
                    timeLimitSec,
                    quiz.school_name,
                    quiz.department_name,
                    quiz.exam_term,
                    quiz.course_code,
                    quiz.course_teacher || user.name,
                    examDate,
                    quiz.instructions,
                    user.id,
                ]
            );
            session = insertRes.rows[0];
            break;
        } catch (err) {
            if (err.code !== "23505") throw err;
        }
    }

    if (!session) {
        throw new HTTPException(500, { message: "Could not generate a unique exam code" });
    }

    return c.json({ session }, 201);
});

// 7. End an Active Exam Session
faculty.post("/exams/:sessionId/end", async (c) => {
    const sessionId = Number(c.req.param("sessionId"));
    if (!sessionId) throw new HTTPException(400, { message: "Invalid session ID" });

    const res = await pool.query(
        `UPDATE exam_sessions
         SET status = 'ended', ended_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [sessionId]
    );

    if (res.rows.length === 0) {
        throw new HTTPException(404, { message: "Exam session not found" });
    }
    return c.json({ session: res.rows[0] });
});

// 7b. Publish or Hide Marks for Students on a Specific Exam Session
faculty.post("/exams/:sessionId/publish", async (c) => {
    const sessionId = Number(c.req.param("sessionId"));
    if (!sessionId) throw new HTTPException(400, { message: "Invalid session ID" });

    const body = await c.req.json().catch(() => ({}));
    const published = Boolean(body.published);

    const res = await pool.query(
        `UPDATE exam_sessions
         SET results_published = $1
         WHERE id = $2
         RETURNING *`,
        [published, sessionId]
    );

    if (res.rows.length === 0) {
        throw new HTTPException(404, { message: "Exam session not found" });
    }
    return c.json({ ok: true, session: res.rows[0] });
});

// 8. List All Active & Ended Exam Sessions
faculty.get("/exams", async (c) => {
    const res = await pool.query(`
        SELECT s.id, s.quiz_id, s.exam_code, s.session_title, s.course_code,
               s.exam_term, s.time_limit_sec, s.status, s.results_published, s.started_at, s.ended_at,
               COUNT(a.id)::int AS participant_count,
               COUNT(a.id) FILTER (WHERE a.status IN ('submitted', 'expired'))::int AS submitted_count
        FROM exam_sessions s
        LEFT JOIN attempts a ON a.session_id = s.id
        GROUP BY s.id
        ORDER BY (s.status = 'active') DESC, s.started_at DESC
    `);
    return c.json({ sessions: res.rows });
});

// 9. View Complete Marksheet & Summary Analytics for a Specific Exam Session
faculty.get("/exams/:sessionId/results", async (c) => {
    const sessionId = Number(c.req.param("sessionId"));
    if (!sessionId) throw new HTTPException(400, { message: "Invalid session ID" });

    const sessionRes = await pool.query("SELECT * FROM exam_sessions WHERE id = $1", [sessionId]);
    if (sessionRes.rows.length === 0) {
        throw new HTTPException(404, { message: "Exam session not found" });
    }
    const session = sessionRes.rows[0];

    const quizInfoRes = await pool.query(
        `SELECT COUNT(*)::int AS question_count,
                COUNT(*) FILTER (WHERE question_type = 'written')::int AS written_count,
                COALESCE(SUM(marks), 0)::int AS total_bank_marks,
                COALESCE(
                    ARRAY_AGG(DISTINCT question_set ORDER BY question_set),
                    ARRAY['A']::varchar[]
                ) AS question_sets
         FROM questions
         WHERE quiz_id = $1`,
        [session.quiz_id]
    );
    const quizInfo = quizInfoRes.rows[0];
    const perSetMarksRes = await pool.query(
        `SELECT question_set, COALESCE(SUM(marks), 0)::int AS set_marks
         FROM questions
         WHERE quiz_id = $1
         GROUP BY question_set
         ORDER BY question_set ASC`,
        [session.quiz_id]
    );
    const fullMarks = perSetMarksRes.rows.length > 0 ? perSetMarksRes.rows[0].set_marks : quizInfo.total_bank_marks;

    const attemptsRes = await pool.query(
        `SELECT a.id AS attempt_id, u.name, u.student_id, u.email,
                a.status, a.assigned_set, a.score, a.total_marks, a.started_at, a.submitted_at,
                CASE
                    WHEN a.submitted_at IS NOT NULL
                    THEN GREATEST(0, EXTRACT(EPOCH FROM (a.submitted_at - a.started_at))::int)
                    ELSE NULL
                END AS duration_sec
         FROM attempts a
         JOIN users u ON u.id = a.user_id
         WHERE a.session_id = $1
         ORDER BY (a.status = 'submitted') DESC, a.score DESC, a.submitted_at ASC`,
        [sessionId]
    );

    const rows = attemptsRes.rows.map((r) => {
        const pct = r.total_marks > 0 ? Math.round((r.score / r.total_marks) * 100) : 0;
        const onTime =
            r.status === "submitted" &&
            (r.duration_sec === null || r.duration_sec <= session.time_limit_sec + 15);
        return { ...r, percentage: pct, on_time: onTime };
    });

    const submittedRows = rows.filter((r) => r.status === "submitted" || r.status === "expired");
    const scores = submittedRows.map((r) => r.score);
    const summary = {
        total_students: rows.length,
        submitted_count: submittedRows.length,
        on_time_count: rows.filter((r) => r.on_time).length,
        in_progress_count: rows.filter((r) => r.status === "in_progress").length,
        full_marks: fullMarks,
        question_sets: quizInfo.question_sets,
        has_written: quizInfo.written_count > 0,
        highest_score: scores.length ? Math.max(...scores) : 0,
        lowest_score: scores.length ? Math.min(...scores) : 0,
        average_score: scores.length
            ? Number((scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(1))
            : 0,
        average_pct: submittedRows.length
            ? Math.round(submittedRows.reduce((s, r) => s + r.percentage, 0) / submittedRows.length)
            : 0,
    };

    return c.json({
        session,
        summary,
        results: rows,
    });
});

// 10. Inspect One Student's Full Answer Script (MCQ + Written Answers) for Faculty Grading
faculty.get("/attempts/:attemptId/script", async (c) => {
    const attemptId = Number(c.req.param("attemptId"));
    if (!attemptId) throw new HTTPException(400, { message: "Invalid attempt ID" });

    const attemptRes = await pool.query(
        `SELECT a.id AS attempt_id, a.session_id, a.status, a.assigned_set, a.score, a.total_marks,
                a.started_at, a.submitted_at,
                u.name AS student_name, u.student_id, u.email,
                s.session_title, s.exam_code, s.quiz_id, s.time_limit_sec,
                CASE
                    WHEN a.submitted_at IS NOT NULL
                    THEN GREATEST(0, EXTRACT(EPOCH FROM (a.submitted_at - a.started_at))::int)
                    ELSE NULL
                END AS duration_sec
         FROM attempts a
         JOIN users u ON u.id = a.user_id
         JOIN exam_sessions s ON s.id = a.session_id
         WHERE a.id = $1`,
        [attemptId]
    );

    if (attemptRes.rows.length === 0) {
        throw new HTTPException(404, { message: "Student attempt not found" });
    }
    const attempt = attemptRes.rows[0];

    const answersRes = await pool.query(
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

    return c.json({ attempt, answers: answersRes.rows });
});

// 11. Save Faculty Marks for Written Questions & Recalculate Total Score
faculty.post("/attempts/:attemptId/grade", async (c) => {
    const attemptId = Number(c.req.param("attemptId"));
    if (!attemptId) throw new HTTPException(400, { message: "Invalid attempt ID" });

    const body = await c.req.json();
    const grades = body.grades && typeof body.grades === "object" ? body.grades : {};

    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        const attemptRes = await client.query(
            `SELECT a.id, a.assigned_set, s.quiz_id
             FROM attempts a
             JOIN exam_sessions s ON s.id = a.session_id
             WHERE a.id = $1
             FOR UPDATE`,
            [attemptId]
        );
        if (attemptRes.rows.length === 0) {
            throw new HTTPException(404, { message: "Attempt not found" });
        }

        const qRes = await client.query(
            `SELECT id, question_type, marks FROM questions WHERE quiz_id = $1 AND question_set = $2`,
            [attemptRes.rows[0].quiz_id, attemptRes.rows[0].assigned_set || "A"]
        );

        for (const q of qRes.rows) {
            if (q.question_type !== "written") continue;
            const rawVal = grades[String(q.id)] ?? grades[q.id];
            if (rawVal === undefined || rawVal === null || rawVal === "") continue;
            const awarded = Math.max(0, Math.min(q.marks, Math.round(Number(rawVal) || 0)));

            await client.query(
                `INSERT INTO attempt_answers (attempt_id, question_id, written_answer, is_correct, marks_awarded)
                 VALUES ($1, $2, '', $3, $4)
                 ON CONFLICT (attempt_id, question_id)
                 DO UPDATE SET marks_awarded = EXCLUDED.marks_awarded,
                               is_correct = EXCLUDED.is_correct`,
                [attemptId, q.id, awarded > 0, awarded]
            );
        }

        const sumRes = await client.query(
            `SELECT COALESCE(SUM(marks_awarded), 0)::int AS total_score
             FROM attempt_answers
             WHERE attempt_id = $1`,
            [attemptId]
        );
        const newScore = sumRes.rows[0].total_score;

        const upd = await client.query(
            `UPDATE attempts SET score = $1 WHERE id = $2 RETURNING id, score, total_marks`,
            [newScore, attemptId]
        );

        await client.query("COMMIT");
        return c.json({ ok: true, attempt: upd.rows[0] });
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
});

export default faculty;
