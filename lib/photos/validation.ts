import { z } from "zod";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
// Display copies are re-encoded to fit within this many pixels per side.
export const DISPLAY_MAX_DIMENSION = 2048;
// Upper bound when reading a stored display copy back (e.g. for AI descriptions).
export const MAX_DISPLAY_BYTES = 3 * 1024 * 1024;

export const coordinatesSchema = z.object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
});

export const uploadRequestSchema = coordinatesSchema.extend({
    byteSize: z.number().int().positive().max(MAX_UPLOAD_BYTES),
    contentType: z.literal("image/jpeg"),
});
