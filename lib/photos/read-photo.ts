import { coordinatesSchema, MAX_UPLOAD_BYTES } from "./validation";

export const MAX_UPLOAD_MEGABYTES = Math.round(MAX_UPLOAD_BYTES / 1024 / 1024);

// Checks a chosen file and reads its GPS position; the server does all image processing.
export async function readPhoto(file: File) {
    if (file.type !== "image/jpeg" || !file.size) {
        throw new Error("Choose a JPEG photograph.");
    }
    if (file.size > MAX_UPLOAD_BYTES) {
        throw new Error(
            `This photograph is larger than ${MAX_UPLOAD_MEGABYTES} MB. Choose a smaller one.`,
        );
    }

    const { gps } = await import("exifr");
    const coordinates = coordinatesSchema.safeParse(
        await gps(file).catch(() => null),
    );
    if (!coordinates.success) {
        throw new Error(
            "This photograph has no valid GPS metadata. Choose a geotagged JPEG.",
        );
    }

    return { file, ...coordinates.data };
}

export type SelectedPhoto = Awaited<ReturnType<typeof readPhoto>>;
