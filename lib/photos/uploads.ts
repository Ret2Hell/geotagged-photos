import "server-only";

import { randomUUID } from "node:crypto";
import {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { and, eq, lt } from "drizzle-orm";
import sharp from "sharp";
import { z } from "zod";
import { db } from "../../db/index.ts";
import { photos, uploads, type Upload } from "../../db/schema.ts";
import { env } from "../env.ts";
import { storage } from "../storage/client.ts";
import { DISPLAY_MAX_DIMENSION, uploadRequestSchema } from "./validation.ts";

const UPLOAD_URL_TTL_SECONDS = 15 * 60;
// Well past the upload URL's lifetime, so only abandoned uploads are removed.
const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000;
const CLEANUP_BATCH_SIZE = 100;
// Bounds decoding memory; covers 200-megapixel phone cameras.
const MAX_INPUT_PIXELS = 200_000_000;

type UploadResult =
    | { ok: true; id: string }
    | { ok: false; status: number; error: string };

export async function createUpload(
    ownerId: string,
    input: z.infer<typeof uploadRequestSchema>,
) {
    const id = randomUUID();
    const objectKey = `uploads/${ownerId}/${id}.jpg`;
    await db.insert(uploads).values({
        id,
        ownerId,
        objectKey,
        latitude: input.latitude,
        longitude: input.longitude,
        byteSize: input.byteSize,
    });
    // Signing the size and type makes storage reject any other body.
    const uploadUrl = await getSignedUrl(
        storage,
        new PutObjectCommand({
            Bucket: env.NEON_STORAGE_BUCKET,
            Key: objectKey,
            ContentType: "image/jpeg",
            ContentLength: input.byteSize,
        }),
        {
            expiresIn: UPLOAD_URL_TTL_SECONDS,
            signableHeaders: new Set(["content-type", "content-length"]),
        },
    );
    return { id, uploadUrl };
}

export async function completeUpload(
    ownerId: string,
    id: string,
): Promise<UploadResult> {
    const [upload] = await db
        .select()
        .from(uploads)
        .where(and(eq(uploads.id, id), eq(uploads.ownerId, ownerId)));
    if (!upload) {
        // A retried request after success finds the photo instead.
        const [photo] = await db
            .select({ id: photos.id })
            .from(photos)
            .where(and(eq(photos.id, id), eq(photos.ownerId, ownerId)));
        return photo
            ? { ok: true, id: photo.id }
            : { ok: false, status: 404, error: "Upload not found." };
    }

    const head = await storage
        .send(
            new HeadObjectCommand({
                Bucket: env.NEON_STORAGE_BUCKET,
                Key: upload.objectKey,
            }),
        )
        .catch((error: unknown) => {
            if (error instanceof Error && error.name === "NotFound")
                return null;
            throw error;
        });
    if (!head) {
        return {
            ok: false,
            status: 409,
            error: "The photograph has not finished uploading.",
        };
    }
    if (head.ContentLength !== upload.byteSize) {
        await discardUpload(upload);
        return {
            ok: false,
            status: 400,
            error: "The uploaded file does not match. Please upload it again.",
        };
    }

    const object = await storage.send(
        new GetObjectCommand({
            Bucket: env.NEON_STORAGE_BUCKET,
            Key: upload.objectKey,
        }),
    );
    const original = await object.Body?.transformToByteArray();
    const display = original ? await createDisplayCopy(original) : null;
    if (!display) {
        await discardUpload(upload);
        return {
            ok: false,
            status: 400,
            error: "This file is not a valid JPEG photograph.",
        };
    }

    // The photo reuses the upload's ID, so a concurrent completion can't create a duplicate.
    const objectKey = `photos/${ownerId}/${upload.id}.jpg`;
    await storage.send(
        new PutObjectCommand({
            Bucket: env.NEON_STORAGE_BUCKET,
            Key: objectKey,
            Body: display.data,
            ContentType: "image/jpeg",
        }),
    );
    try {
        await db
            .insert(photos)
            .values({
                id: upload.id,
                ownerId,
                objectKey,
                latitude: upload.latitude,
                longitude: upload.longitude,
                width: display.width,
                height: display.height,
                contentType: "image/jpeg",
                byteSize: display.data.length,
            })
            .onConflictDoNothing({ target: photos.id });
    } catch (error) {
        await deleteObject(objectKey).catch(() =>
            console.error("[uploads] Display copy cleanup failed", {
                uploadId: upload.id,
            }),
        );
        throw error;
    }

    // The photo is saved; leftovers from here are retried by the cleanup job.
    await discardUpload(upload).catch(() =>
        console.error("[uploads] Cleanup after completion failed", {
            uploadId: upload.id,
        }),
    );
    return { ok: true, id: upload.id };
}

export async function cancelUpload(ownerId: string, id: string) {
    const [upload] = await db
        .select()
        .from(uploads)
        .where(and(eq(uploads.id, id), eq(uploads.ownerId, ownerId)));
    if (upload) await discardUpload(upload);
}

export async function cleanupStaleUploads() {
    const stale = await db
        .select()
        .from(uploads)
        .where(lt(uploads.createdAt, new Date(Date.now() - STALE_UPLOAD_MS)))
        .limit(CLEANUP_BATCH_SIZE);
    const results = await Promise.allSettled(stale.map(discardUpload));
    return {
        removed: results.filter((result) => result.status === "fulfilled")
            .length,
        failed: results.filter((result) => result.status === "rejected").length,
    };
}

// Auto-rotates, strips all metadata (including GPS) and shrinks the photo for display.
async function createDisplayCopy(original: Uint8Array) {
    try {
        const image = sharp(original, {
            limitInputPixels: MAX_INPUT_PIXELS,
            failOn: "error",
        });
        const metadata = await image.metadata();
        if (metadata.format !== "jpeg") return null;
        const { data, info } = await image
            .rotate()
            .resize({
                width: DISPLAY_MAX_DIMENSION,
                height: DISPLAY_MAX_DIMENSION,
                fit: "inside",
                withoutEnlargement: true,
            })
            .jpeg({ quality: 82, mozjpeg: true })
            .toBuffer({ resolveWithObject: true });
        return { data, width: info.width, height: info.height };
    } catch {
        return null;
    }
}

// Removes the original before its row, so a failed delete is retried later.
async function discardUpload(upload: Upload) {
    await deleteObject(upload.objectKey);
    await db.delete(uploads).where(eq(uploads.id, upload.id));
}

async function deleteObject(key: string) {
    await storage.send(
        new DeleteObjectCommand({ Bucket: env.NEON_STORAGE_BUCKET, Key: key }),
    );
}
