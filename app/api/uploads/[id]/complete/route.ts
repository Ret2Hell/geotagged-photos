import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getRouteUser } from "@/lib/auth/route-session";
import { completeUpload } from "@/lib/photos/uploads";

export const maxDuration = 60;

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const user = await getRouteUser(request, {
            access: "write",
            signInMessage: "Sign in to upload a photograph.",
        });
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
