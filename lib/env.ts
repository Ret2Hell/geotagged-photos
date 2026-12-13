import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
    server: {
        DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
        NEON_AUTH_BASE_URL: z.url({ protocol: /^https$/ }),
        NEON_AUTH_COOKIE_SECRET: z.string().min(32),
        NEON_STORAGE_ENDPOINT: z.url({ protocol: /^https$/ }),
        NEON_STORAGE_REGION: z.string().trim().min(1),
        NEON_STORAGE_ACCESS_KEY_ID: z.string().trim().min(1),
        NEON_STORAGE_SECRET_ACCESS_KEY: z.string().trim().min(1),
        NEON_STORAGE_BUCKET: z.string().trim().min(1).max(255),
        CRON_SECRET: z.string().trim().min(16).optional(),
        NODE_ENV: z
            .enum(["development", "production", "test"])
            .default("development"),
    },
    client: {
        NEXT_PUBLIC_MAPBOX_TOKEN: z.string().trim().startsWith("pk."),
    },
    runtimeEnv: {
        DATABASE_URL: process.env.DATABASE_URL,
        NEON_AUTH_BASE_URL: process.env.NEON_AUTH_BASE_URL,
        NEON_AUTH_COOKIE_SECRET: process.env.NEON_AUTH_COOKIE_SECRET,
        NEON_STORAGE_ENDPOINT: process.env.NEON_STORAGE_ENDPOINT,
        NEON_STORAGE_REGION: process.env.NEON_STORAGE_REGION,
        NEON_STORAGE_ACCESS_KEY_ID: process.env.NEON_STORAGE_ACCESS_KEY_ID,
        NEON_STORAGE_SECRET_ACCESS_KEY:
            process.env.NEON_STORAGE_SECRET_ACCESS_KEY,
        NEON_STORAGE_BUCKET: process.env.NEON_STORAGE_BUCKET,
        CRON_SECRET: process.env.CRON_SECRET,
        NEXT_PUBLIC_MAPBOX_TOKEN: process.env.NEXT_PUBLIC_MAPBOX_TOKEN,
        NODE_ENV: process.env.NODE_ENV,
    },
    emptyStringAsUndefined: true,
});
