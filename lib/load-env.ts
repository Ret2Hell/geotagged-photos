import * as nextEnv from "@next/env";

const envLoader: typeof nextEnv & { default?: typeof nextEnv } = nextEnv;

(envLoader.default ?? envLoader).loadEnvConfig(
    process.cwd(),
    process.env.NODE_ENV !== "production",
);
