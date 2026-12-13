import { z } from "zod";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const DISPLAY_MAX_DIMENSION = 2048;

export const coordinatesSchema = z.object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
});
