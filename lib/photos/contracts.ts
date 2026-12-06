import { z } from "zod";
import { coordinatesSchema } from "./validation";

export const apiErrorSchema = z.object({ error: z.string() });
export const uploadResponseSchema = z.object({ id: z.uuid() });
export const createUploadResponseSchema = z.object({
    id: z.uuid(),
    uploadUrl: z.url(),
});
export const descriptionSchema = z.object({
    id: z.uuid(),
    description: z.string().min(1).max(2000),
});

export const commentInputSchema = z.object({
    body: z.string().trim().min(1).max(2000),
});

export const commentSchema = z.object({
    id: z.uuid(),
    body: z.string(),
    authorName: z.string().nullable(),
    createdAt: z.iso.datetime(),
});

export type PhotoComment = z.infer<typeof commentSchema>;

// A page of comments, oldest first; `nextCursor` loads the comments before it.
export const commentPageSchema = z.object({
    comments: z.array(commentSchema),
    nextCursor: z.uuid().nullable(),
});

export type CommentPage = z.infer<typeof commentPageSchema>;

export const photoDetailsSchema = coordinatesSchema.extend({
    id: z.uuid(),
    imageUrl: z.url(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    createdAt: z.iso.datetime(),
    aiDescription: z.string().nullable(),
});

export type PhotoDetails = z.infer<typeof photoDetailsSchema>;
