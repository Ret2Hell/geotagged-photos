import { unstable_rethrow } from "next/navigation";
import { getRouteUser } from "@/lib/auth/route-session";
import { createUpload } from "@/lib/photos/uploads";
import { uploadRequestSchema } from "@/lib/photos/validation";

// Starts an upload: records it and returns a presigned URL the browser uploads to directly.
export async function POST(request: Request) {
    try {
        const user = await getRouteUser(request, { requireSameOrigin: true });
        if (user.response) return user.response;

        const input = uploadRequestSchema.safeParse(
            await request.json().catch(() => null),
        );
        if (!input.success) {
            return Response.json(
                {
                    error: "Choose a JPEG photograph up to 50 MB with valid GPS coordinates.",
                },
                { status: 400 },
            );
        }

        const upload = await createUpload(user.userId, input.data);
        return Response.json(upload, {
            status: 201,
            headers: { "Cache-Control": "private, no-store" },
        });
    } catch (error) {
        unstable_rethrow(error);
        console.error("[uploads] Start failed", {
            name: error instanceof Error ? error.name : "UnknownError",
        });
        return Response.json(
            { error: "The upload could not be started. Please try again." },
            { status: 500 },
        );
    }
}
