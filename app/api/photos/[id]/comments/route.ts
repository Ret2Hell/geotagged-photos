import { eq } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { photos, comments } from "@/db/schema";
import { getRouteUser } from "@/lib/auth/route-session";
import { getPhotoComments } from "@/lib/photos/comments";
import { commentInputSchema } from "@/lib/photos/contracts";

export async function GET(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const user = await getRouteUser(request, {
            access: "read",
            signInMessage: "Sign in to view comments.",
        });
        if (user.response) return user.response;
        const id = z.uuid().safeParse((await params).id);
        const before = z
            .uuid()
            .optional()
            .safeParse(
                new URL(request.url).searchParams.get("before") ?? undefined,
            );
        if (!id.success || !before.success)
            return Response.json(
                { error: "Comments not found." },
                { status: 404 },
            );

        return Response.json(
            await getPhotoComments(id.data, { before: before.data }),
            { headers: { "Cache-Control": "private, no-store" } },
        );
    } catch (error) {
        unstable_rethrow(error);
        console.error("[comments] Listing failed", {
            name: error instanceof Error ? error.name : "UnknownError",
        });
        return Response.json(
            { error: "The comments could not be loaded. Please try again." },
            { status: 500 },
        );
    }
}

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const user = await getRouteUser(request, {
            access: "write",
            signInMessage: "Sign in to add a comment.",
        });
        if (user.response) return user.response;
        const id = z.uuid().safeParse((await params).id);
        if (!id.success)
            return Response.json(
                { error: "Photo not found." },
                { status: 404 },
            );
        const body: unknown = await request.json().catch(() => null);
        const input = commentInputSchema.safeParse(body);
        if (!input.success)
            return Response.json(
                { error: "Write a comment between 1 and 2,000 characters." },
                { status: 400 },
            );

        const [photo] = await db
            .select({ id: photos.id })
            .from(photos)
            .where(eq(photos.id, id.data));
        if (!photo)
            return Response.json(
                { error: "Photo not found." },
                { status: 404 },
            );
        const [comment] = await db
            .insert(comments)
            .values({
                photoId: photo.id,
                authorId: user.userId,
                body: input.data.body,
            })
            .returning({
                id: comments.id,
                body: comments.body,
                createdAt: comments.createdAt,
            });

        return Response.json(
            {
                ...comment,
                authorName: user.userName,
                createdAt: comment.createdAt.toISOString(),
            },
            { status: 201 },
        );
    } catch (error) {
        unstable_rethrow(error);
        console.error("[comments] Creation failed", {
            name: error instanceof Error ? error.name : "UnknownError",
        });
        return Response.json(
            { error: "The comment could not be saved. Please try again." },
            { status: 500 },
        );
    }
}
