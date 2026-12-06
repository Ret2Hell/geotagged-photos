import { and, eq, isNull, type SQL } from "drizzle-orm";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { APICallError } from "ai";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { photos } from "@/db/schema";
import { getRouteUser } from "@/lib/auth/route-session";
import {
    describePhoto,
    isPhotoDescriptionEnabled,
} from "@/lib/ai/describe-photo";
import { env } from "@/lib/env";
import { storage } from "@/lib/storage/client";
import { MAX_DISPLAY_BYTES } from "@/lib/photos/validation";

export const maxDuration = 30;

const STORAGE_READ_TIMEOUT_MS = 5000;

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    try {
        const user = await getRouteUser(request, {
            access: "write",
            signInMessage: "Sign in to generate a description.",
        });
        if (user.response) return user.response;
        const id = z.uuid().safeParse((await params).id);
        if (!id.success)
            return Response.json(
                { error: "Photo not found." },
                { status: 404 },
            );
        const condition = and(
            eq(photos.id, id.data),
            eq(photos.ownerId, user.userId),
        );
        const [photo] = await db.select().from(photos).where(condition);
        if (!photo)
            return Response.json(
                { error: "Photo not found." },
                { status: 404 },
            );
        if (photo.aiDescription) {
            return Response.json(
                { id: photo.id, description: photo.aiDescription },
                { headers: { "Cache-Control": "private, no-store" } },
            );
        }

        if (!isPhotoDescriptionEnabled) {
            return Response.json(
                {
                    error: "AI descriptions are turned off because no AI API key is configured. Your photograph is still saved.",
                },
                { status: 503 },
            );
        }

        const object = await storage.send(
            new GetObjectCommand({
                Bucket: env.NEON_STORAGE_BUCKET,
                Key: photo.objectKey,
            }),
            { abortSignal: AbortSignal.timeout(STORAGE_READ_TIMEOUT_MS) },
        );
        if (object.ContentLength && object.ContentLength > MAX_DISPLAY_BYTES) {
            return Response.json(
                { error: "This image is too large to describe." },
                { status: 400 },
            );
        }
        const image = await object.Body?.transformToByteArray();
        if (!image?.length || image.length > MAX_DISPLAY_BYTES) {
            return Response.json(
                { error: "The stored image could not be read." },
                { status: 400 },
            );
        }

        const description = await saveFirstDescription(
            condition,
            await describePhoto(image, photo.contentType),
        );
        return Response.json(
            { id: photo.id, description },
            { headers: { "Cache-Control": "private, no-store" } },
        );
    } catch (error) {
        unstable_rethrow(error);
        console.error("[ai] Description failed", {
            name: error instanceof Error ? error.name : "UnknownError",
            status: APICallError.isInstance(error)
                ? error.statusCode
                : undefined,
        });
        return Response.json(
            {
                error: "The AI description could not be generated. Your photograph is still saved.",
            },
            { status: 503 },
        );
    }
}

async function saveFirstDescription(photo: SQL | undefined, generated: string) {
    const [saved] = await db
        .update(photos)
        .set({ aiDescription: generated })
        .where(and(photo, isNull(photos.aiDescription)))
        .returning({ aiDescription: photos.aiDescription });
    if (saved?.aiDescription) return saved.aiDescription;
    const [existing] = await db
        .select({ aiDescription: photos.aiDescription })
        .from(photos)
        .where(photo);
    return existing?.aiDescription ?? generated;
}
