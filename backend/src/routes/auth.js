import crypto from "node:crypto";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import bcrypt from "bcryptjs";
import { pool } from "../db.js";
import { createToken, requireAuth } from "../middleware/auth.js";

const auth = new Hono();

// Shared helper for Student & Faculty registration
async function handleRoleRegister(c, role) {
    const body = await c.req.json();
    const name = (body.name || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const studentId = role === "student" ? (body.student_id || "").trim() || null : null;

    if (!name || !email || password.length < 6) {
        throw new HTTPException(400, {
            message: "Name, email, and password (min 6 chars) are required",
        });
    }

    if (role === "student" && !studentId) {
        throw new HTTPException(400, {
            message: "Student ID is required for student registration",
        });
    }

    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (existing.rows.length > 0) {
        throw new HTTPException(409, { message: "An account with this email already exists" });
    }

    if (role === "student") {
        const existingId = await pool.query(
            "SELECT id FROM users WHERE LOWER(student_id) = LOWER($1)",
            [studentId]
        );
        if (existingId.rows.length > 0) {
            throw new HTTPException(409, {
                message: "This Student ID is already registered",
            });
        }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const res = await pool.query(
        `INSERT INTO users (name, email, password_hash, role, student_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, email, role, student_id`,
        [name, email, passwordHash, role, studentId]
    );

    const user = res.rows[0];
    const token = await createToken(user);

    return c.json({ token, user }, 201);
}

// 1. Student & Faculty Registration
auth.post("/student/register", (c) => handleRoleRegister(c, "student"));
auth.post("/faculty/register", (c) => handleRoleRegister(c, "faculty"));

// Shared helper for Student & Faculty Login
async function handleRoleLogin(c, expectedRole) {
    const body = await c.req.json();
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const studentId = (body.student_id || "").trim();

    if (!email || !password) {
        throw new HTTPException(400, { message: "Email and password are required" });
    }

    if (expectedRole === "student" && !studentId) {
        throw new HTTPException(400, { message: "Student ID is required for student login" });
    }

    const res = await pool.query(
        `SELECT id, name, email, password_hash, role, student_id
         FROM users
         WHERE email = $1`,
        [email]
    );

    if (res.rows.length === 0) {
        throw new HTTPException(401, { message: "Invalid email or password" });
    }

    const row = res.rows[0];
    if (row.role !== expectedRole) {
        throw new HTTPException(403, {
            message: `This account is registered as ${row.role}, not ${expectedRole}`,
        });
    }

    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
        throw new HTTPException(401, { message: "Invalid email or password" });
    }

    let finalStudentId = row.student_id;
    if (expectedRole === "student") {
        if (row.student_id) {
            if (row.student_id.toLowerCase() !== studentId.toLowerCase()) {
                throw new HTTPException(401, {
                    message: "Student ID does not match this account",
                });
            }
        } else {
            await pool.query("UPDATE users SET student_id = $1 WHERE id = $2", [studentId, row.id]);
            finalStudentId = studentId;
        }
    }

    const user = {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        student_id: finalStudentId,
    };
    const token = await createToken(user);

    return c.json({ token, user });
}

// 2. Student & Faculty Login
auth.post("/student/login", (c) => handleRoleLogin(c, "student"));
auth.post("/faculty/login", (c) => handleRoleLogin(c, "faculty"));

// 3. Forgot Password -> Generate 6-digit Reset Code (valid 10 minutes)
auth.post("/forgot-password", async (c) => {
    const body = await c.req.json();
    const email = (body.email || "").trim().toLowerCase();
    const expectedRole = body.role === "faculty" ? "faculty" : "student";

    if (!email) {
        throw new HTTPException(400, { message: "Please enter your registered email" });
    }

    const userRes = await pool.query(
        `SELECT id, name, email, role FROM users WHERE email = $1`,
        [email]
    );
    if (userRes.rows.length === 0 || userRes.rows[0].role !== expectedRole) {
        throw new HTTPException(404, {
            message: `No ${expectedRole} account found with this email`,
        });
    }

    const user = userRes.rows[0];
    const resetCode = String(crypto.randomInt(100000, 999999));

    // Invalidate any previous unused codes for this user, then save new 10-min OTP
    await pool.query("UPDATE password_resets SET used = TRUE WHERE user_id = $1 AND used = FALSE", [
        user.id,
    ]);
    await pool.query(
        `INSERT INTO password_resets (user_id, reset_code, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '10 minutes')`,
        [user.id, resetCode]
    );

    console.log(`[Password Reset] ${user.email} -> OTP Code: ${resetCode} (valid 10 min)`);

    return c.json({
        ok: true,
        message: "6-digit reset code generated (valid for 10 minutes).",
        demo_reset_code: resetCode,
    });
});

// 4. Reset Password using Email + 6-digit Reset Code + New Password
auth.post("/reset-password", async (c) => {
    const body = await c.req.json();
    const email = (body.email || "").trim().toLowerCase();
    const resetCode = (body.reset_code || "").trim();
    const newPassword = body.new_password || "";

    if (!email || !resetCode || newPassword.length < 6) {
        throw new HTTPException(400, {
            message: "Email, 6-digit reset code, and new password (min 6 chars) are required",
        });
    }

    const res = await pool.query(
        `SELECT pr.id AS reset_id, u.id AS user_id, u.email
         FROM password_resets pr
         JOIN users u ON u.id = pr.user_id
         WHERE u.email = $1
           AND pr.reset_code = $2
           AND pr.used = FALSE
           AND pr.expires_at > NOW()
         ORDER BY pr.created_at DESC
         LIMIT 1`,
        [email, resetCode]
    );

    if (res.rows.length === 0) {
        throw new HTTPException(400, {
            message: "Invalid or expired reset code. Request a new one.",
        });
    }

    const { reset_id, user_id } = res.rows[0];
    const newHash = await bcrypt.hash(newPassword, 10);

    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [newHash, user_id]);
    await pool.query("UPDATE password_resets SET used = TRUE WHERE id = $1", [reset_id]);

    return c.json({ ok: true, message: "Password updated! You can now sign in with your new password." });
});

// 5. Recover Forgotten Student ID (verifies Email + Password -> returns Student ID)
auth.post("/student/recover-id", async (c) => {
    const body = await c.req.json();
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    if (!email || !password) {
        throw new HTTPException(400, { message: "Enter your registered email and password" });
    }

    const res = await pool.query(
        `SELECT id, name, email, password_hash, role, student_id
         FROM users
         WHERE email = $1 AND role = 'student'`,
        [email]
    );

    if (res.rows.length === 0) {
        throw new HTTPException(401, { message: "Invalid student email or password" });
    }

    const row = res.rows[0];
    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
        throw new HTTPException(401, { message: "Invalid student email or password" });
    }

    if (!row.student_id) {
        throw new HTTPException(404, { message: "No Student ID saved on this account yet" });
    }

    return c.json({
        ok: true,
        name: row.name,
        student_id: row.student_id,
    });
});

// 6. Current Logged-in User
auth.get("/me", requireAuth, (c) => {
    return c.json({ user: c.get("user") });
});

export default auth;
