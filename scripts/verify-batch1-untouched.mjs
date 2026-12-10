import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.pg.test.local" });
const url = process.env.CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL;
const c = new pg.Client({ connectionString: url });
await c.connect();
const row = await c.query(`
  SELECT current_database() AS database,
         (SELECT COUNT(*)::int FROM _prisma_migrations WHERE finished_at IS NOT NULL) AS migrations
`);
console.log(JSON.stringify({ batch1_unchanged_check: row.rows[0], host: new URL(url).hostname }));
await c.end();