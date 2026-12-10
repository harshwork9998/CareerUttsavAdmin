import path from "node:path";
import { defineConfig, env } from "prisma/config";

const baselineRoot = path.join(process.cwd(), "scripts/replay-baseline-151a607/prisma");

export default defineConfig({
  schema: path.join(baselineRoot, "schema.prisma"),
  migrations: {
    path: path.join(baselineRoot, "migrations"),
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});