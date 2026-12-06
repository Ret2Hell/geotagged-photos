import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getRouteUser } from "@/lib/auth/route-session";
import { cancelUpload } from "@/lib/photos/uploads";

// Cancels an upload and removes anything already stored. Safe to call more than once.
export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const user = await getRouteUser(request, { requireSameOrigin: true });
        if (user.response) return user.response;
        const id = z.uuid().safeParse((await params).id);
        if (id.success) await cancelUpload(user.userId, id.data);
        return new Response(null, { status: 204 });
    } catch (error) {
        unstable_rethrow(error);
        console.error("[uploads] Cancel failed", {
            name: error instanceof Error ? error.name : "UnknownError",
        });
        return Response.json(
            { error: "The upload could not be cancelled." },
            { status: 500 },
        );
    }
}
