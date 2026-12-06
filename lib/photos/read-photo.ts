import { z } from "zod";
import { coordinatesSchema, MAX_UPLOAD_BYTES } from "./validation";

export const MAX_UPLOAD_MEGABYTES = Math.round(MAX_UPLOAD_BYTES / 1024 / 1024);

export type SelectedPhoto = { file: File } & z.infer<typeof coordinatesSchema>;

export async function readCoordinates(file: File) {
    const { gps } = await import("exifr");
    const coordinates = coordinatesSchema.safeParse(
        await gps(file).catch(() => null),
    );
    return coordinates.success ? coordinates.data : null;
}
