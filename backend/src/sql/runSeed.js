import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { pool } from "../db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ONLY 2 clean official CUB templates: 1 Demo Quiz (MCQ) + 1 Demo Exam (Written)
const DRAFT_THEMES = [
    {
        title: "Demo Quiz",
        description: "Sample CUB MCQ Quiz template — click Edit Paper to customize questions and point correct answers.",
        theme_category: "CUB Quiz",
        default_time_sec: 600,
        school_name: "SCHOOL OF SCIENCE AND ENGINEERING",
        department_name: "Department of Computer Science and Engineering",
        exam_term: "Quiz 01, Fall 2026",
        course_code: "CSE-1303.1",
        course_teacher: "Dr. Demo Faculty",
        instructions:
            "(Answer all Five questions. Figures in the right margin indicate full marks. Select the best option for each question within the given time limit.)",
        questions: [
            {
                question_type: "mcq",
                question_text: "What are the two parts of every node in a Singly Linked List?",
                option_a: "Index and Size",
                option_b: "Key and Hash",
                option_c: "Data/Info and Next pointer",
                option_d: "Head and Tail",
                correct_option: "C",
                marks: 2,
            },
            {
                question_type: "mcq",
                question_text: "In a Singly Linked List, what does the last node's next pointer hold?",
                option_a: "The head node address",
                option_b: "Its own address",
                option_c: "NULL / nullptr",
                option_d: "The list length",
                correct_option: "C",
                marks: 2,
            },
            {
                question_type: "mcq",
                question_text: "What is the time complexity of accessing an element by index in an Array?",
                option_a: "O(1)",
                option_b: "O(log n)",
                option_c: "O(n)",
                option_d: "O(n²)",
                correct_option: "A",
                marks: 2,
            },
            {
                question_type: "mcq",
                question_text: "Why should backend SQL queries use parameterized placeholders ($1, $2)?",
                option_a: "To make table names shorter",
                option_b: "To prevent SQL Injection attacks",
                option_c: "To skip creating primary keys",
                option_d: "To disable HTTPS",
                correct_option: "B",
                marks: 2,
            },
            {
                question_type: "mcq",
                question_text: "Which HTTP status code means 'Resource successfully created'?",
                option_a: "200 OK",
                option_b: "201 Created",
                option_c: "401 Unauthorized",
                option_d: "404 Not Found",
                correct_option: "B",
                marks: 2,
            },
        ],
    },
    {
        title: "Demo Exam",
        description: "Sample CUB Written Final Examination template — click Edit Paper to customize multi-part questions.",
        theme_category: "CUB Official Paper",
        default_time_sec: 7200,
        school_name: "SCHOOL OF SCIENCE AND ENGINEERING",
        department_name: "Department of Computer Science and Engineering",
        exam_term: "Final Examination, Summer 2026",
        course_code: "MATH-2161.1",
        course_teacher: "Mehedi Hasan",
        instructions:
            "(There are Five questions. Answer Four of them. Figures in the right margin indicate full marks. Parts of the same questions are to be answered sequentially. The calculation steps have to be shown properly. Writing anything on the question paper is strictly prohibited)",
        questions: [
            {
                question_type: "written",
                question_text:
                    "(a) Given, v = (5, -3, 2), w = (3, 1, 4).\n(i) Compute 2w - 3v\n(ii) ||v|| · ||w||\n(iii) v · w\n(b) Find the angle between a diagonal of a cube and one of its edges.",
                marks: 10,
            },
            {
                question_type: "written",
                question_text:
                    "(a) Find the orthogonal and scalar projection of u = 3i - 4j + 2k onto v = -2i - 3j + 6k.\n(b) Verify the anti-commutative law for u = 3i - 4j + 2k and v = -2i - 3j + 6k.",
                marks: 10,
            },
            {
                question_type: "written",
                question_text:
                    "(a) Find div F for F = (xy², x²y, xyz), evaluate at (1, 1, 1). Comment on the state of the vector field.\n(b) For F = (x²yz, xy²z, xyz²), compute curl F and then verify the identity div(curl F) = 0.",
                marks: 10,
            },
            {
                question_type: "written",
                question_text:
                    "(a) Let r(t) = (cos t, sin t, t). Find r'(t), r''(t), and the speed |r'(t)| at t = 0.\n(b) A particle has acceleration a(t) = (2, 0, -9.8) (a sideways wind plus gravity), with v(0) = (0, 5, 20) and r(0) = (0, 0, 0). Find r(t), the time it lands, and the wind drift x at landing.",
                marks: 10,
            },
            {
                question_type: "written",
                question_text:
                    "(a) F(x, y) = (-y, x), C: r(t) = (2 cos t, 2 sin t), 0 <= t <= 2π. Evaluate ∮_C F · dr.\n(b) F(x, y, z) = (0, 0, z), S: the paraboloid z = x² + y² over the unit disk, oriented upward. Find the flux.",
                marks: 10,
            },
        ],
    },
];

async function run() {
    const resetFlag = process.argv.includes("--reset");

    console.log("1. Applying schema.sql...");
    const schemaSql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf-8");
    await pool.query(schemaSql);

    if (resetFlag) {
        console.log("1b. Clearing ALL existing data (--reset)...");
        await pool.query(
            `TRUNCATE TABLE password_resets, attempt_answers, attempts, exam_sessions, questions, quizzes, users
             RESTART IDENTITY CASCADE`
        );
    }

    console.log("2. Seeding Faculty account only...");
    const facultyHash = await bcrypt.hash("faculty123", 10);
    const facultyRes = await pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'faculty')
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
         RETURNING id, email`,
        ["Dr. Demo Faculty", "faculty@university.edu", facultyHash]
    );
    const facultyId = facultyRes.rows[0].id;

    console.log("3. Seeding Demo Quiz & Demo Exam templates...");
    for (const theme of DRAFT_THEMES) {
        const existing = await pool.query(
            `SELECT id FROM quizzes WHERE title = $1 AND is_draft_theme = TRUE`,
            [theme.title]
        );
        if (existing.rows.length > 0) {
            console.log(`   ~ Already exists: ${theme.title}`);
            continue;
        }

        const quizRes = await pool.query(
            `INSERT INTO quizzes (
                title, description, theme_category, is_draft_theme, default_time_sec,
                school_name, department_name, exam_term, course_code, course_teacher, instructions, created_by
             )
             VALUES ($1, $2, $3, TRUE, $4, $5, $6, $7, $8, $9, $10, $11)
             RETURNING id`,
            [
                theme.title,
                theme.description,
                theme.theme_category,
                theme.default_time_sec,
                theme.school_name,
                theme.department_name,
                theme.exam_term,
                theme.course_code,
                theme.course_teacher,
                theme.instructions,
                facultyId,
            ]
        );
        const quizId = quizRes.rows[0].id;

        for (const q of theme.questions) {
            await pool.query(
                `INSERT INTO questions (
                    quiz_id, question_type, question_text,
                    option_a, option_b, option_c, option_d, correct_option, marks
                 )
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                [
                    quizId,
                    q.question_type || "mcq",
                    q.question_text,
                    q.option_a || null,
                    q.option_b || null,
                    q.option_c || null,
                    q.option_d || null,
                    q.correct_option || null,
                    q.marks || 1,
                ]
            );
        }
        console.log(`   + Seeded: ${theme.title} (${theme.questions.length} questions)`);
    }

    console.log("Done!");
    await pool.end();
}

run().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
});
