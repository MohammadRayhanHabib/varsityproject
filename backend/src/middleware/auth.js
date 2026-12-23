import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { sign, verify } from "hono/jwt";

function getSecret() {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT_SECRET is missing in .env");
    }
    return secret;
}

// Create a signed JWT token valid for 7 days
export async function createToken(user) {
    const now = Math.floor(Date.now() / 1000);
    return sign(
        {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            student_id: user.student_id || null,
            exp: now + 60 * 60 * 24 * 7,
        },
        getSecret(),
        "HS256"
    );
}

// Middleware: checks "Authorization: Bearer <token>" and saves user in c.get("user")
export const requireAuth = createMiddleware(async (c, next) => {
    const authHeader = c.req.header("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    if (!token) {
        throw new HTTPException(401, { message: "Login required (missing token)" });
    }

    try {
        const payload = await verify(token, getSecret(), "HS256");
        c.set("user", payload);
    } catch {
        throw new HTTPException(401, { message: "Invalid or expired token" });
    }

    await next();
});

// Middleware: allows only Faculty users
export const requireFaculty = createMiddleware(async (c, next) => {
    const user = c.get("user");
    if (!user || user.role !== "faculty") {
        throw new HTTPException(403, { message: "Faculty access only" });
    }
    await next();
});

// Middleware: allows only Student users
export const requireStudent = createMiddleware(async (c, next) => {
    const user = c.get("user");
    if (!user || user.role !== "student") {
        throw new HTTPException(403, { message: "Student access only" });
    }
    await next();
});
