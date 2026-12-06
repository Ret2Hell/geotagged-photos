import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getRouteUser } from "@/lib/auth/route-session";
import { completeUpload } from "@/lib/photos/uploads";

// Decoding and re-encoding a large original can take a while.
export const maxDuration = 60;

// Finishes an upload: validates the stored file, saves a display copy and creates the photo.
export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const user = await getRouteUser(request, { requireSameOrigin: true });
        if (user.response) return user.response;
        const id = z.uuid().safeParse((await params).id);
        if (!id.success)
            return Response.json(
                { error: "Upload not found." },
                { status: 404 },
            );

        const result = await completeUpload(user.userId, id.data);
        if (!result.ok)
            return Response.json(
                { error: result.error },
                { status: result.status },
            );
        return Response.json({ id: result.id }, { status: 201 });
    } catch (error) {
        unstable_rethrow(error);
        console.error("[uploads] Completion failed", {
            name: error instanceof Error ? error.name : "UnknownError",
        });
        return Response.json(
            {
                error: "The photograph could not be processed. Please try again.",
            },
            { status: 500 },
        );
    }
}
