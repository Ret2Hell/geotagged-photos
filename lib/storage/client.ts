import "server-only";

import { S3Client } from "@aws-sdk/client-s3";
import { env } from "../env.ts";

export const storage = new S3Client({
    endpoint: env.NEON_STORAGE_ENDPOINT,
    region: env.NEON_STORAGE_REGION,
    credentials: {
        accessKeyId: env.NEON_STORAGE_ACCESS_KEY_ID,
        secretAccessKey: env.NEON_STORAGE_SECRET_ACCESS_KEY,
    },
    forcePathStyle: true,
    maxAttempts: 2,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
});
