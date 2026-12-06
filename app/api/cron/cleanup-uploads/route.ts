import { timingSafeEqual } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import { env } from "@/lib/env";
import { cleanupStaleUploads } from "@/lib/photos/uploads";

// Called daily by Vercel Cron (see vercel.json). Neon doesn't enforce storage
// lifecycle rules, so abandoned uploads are removed here instead.
export async function GET(request: Request) {
    if (!isAuthorized(request.headers.get("authorization"))) {
        return Response.json({ error: "Unauthorized." }, { status: 401 });
    }
    try {
        const result = await cleanupStaleUploads();
        if (result.failed)
            console.error(
                "[uploads] Some stale uploads failed cleanup",
                result,
            );
        return Response.json(result);
    } catch (error) {
        unstable_rethrow(error);
        console.error("[uploads] Cleanup failed", {
            name: error instanceof Error ? error.name : "UnknownError",
        });
        return Response.json({ error: "Cleanup failed." }, { status: 500 });
    }
}

function isAuthorized(header: string | null) {
    if (!env.CRON_SECRET || !header) return false;
    const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
    const actual = Buffer.from(header);
    return (
        actual.length === expected.length && timingSafeEqual(actual, expected)
    );
}
