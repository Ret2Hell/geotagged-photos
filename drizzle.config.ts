import "./lib/load-env.ts";

import { defineConfig } from "drizzle-kit";

import { env } from "./lib/env.ts";

export default defineConfig({
    dialect: "postgresql",
    schema: "./db/schema.ts",
    out: "./drizzle",
    dbCredentials: { url: env.DATABASE_URL },
    schemaFilter: ["public"],
});
