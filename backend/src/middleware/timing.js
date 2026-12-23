import { createMiddleware } from "hono/factory";

// Measures how long each request takes and adds X-Response-Time header
export const timing = createMiddleware(async (c, next) => {
    const start = performance.now();
    await next();
    const ms = (performance.now() - start).toFixed(1);
    c.header("X-Response-Time", `${ms}ms`);
});
