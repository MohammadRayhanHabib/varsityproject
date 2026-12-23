import pg from "pg";

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL || "";
const isLocalDb = connectionString.includes("localhost") || connectionString.includes("127.0.0.1");

// Single shared PostgreSQL connection pool (works cleanly with Supabase Session Pooler & Neon)
export const pool = new Pool({
    connectionString,
    ssl: isLocalDb ? false : { rejectUnauthorized: false },
});
