import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { comments } from "../../db/schema.ts";
import type { CommentPage } from "./contracts";

export const COMMENTS_PAGE_SIZE = 20;

// Returns a photo's newest comments, oldest first. `before` is the id of the
// oldest comment already shown; ids are used as cursors so timestamps are
// compared at full database precision.
export async function getPhotoComments(
    photoId: string,
    { before }: { before?: string } = {},
): Promise<CommentPage> {
    const rows = await db
        .select({
            id: comments.id,
            body: comments.body,
            createdAt: comments.createdAt,
            authorName: sql<string | null>`author.name`,
        })
        .from(comments)
        .leftJoin(
            sql`"neon_auth"."user" as author`,
            sql`author.id = ${comments.authorId}`,
        )
        .where(
            and(
                eq(comments.photoId, photoId),
                before
                    ? sql`(${comments.createdAt}, ${comments.id}) < (SELECT created_at, id FROM comments WHERE id = ${before})`
                    : undefined,
            ),
        )
        .orderBy(desc(comments.createdAt), desc(comments.id))
        .limit(COMMENTS_PAGE_SIZE + 1);

    const page = rows.slice(0, COMMENTS_PAGE_SIZE).toReversed();
    return {
        comments: page.map((comment) => ({
            id: comment.id,
            body: comment.body,
            authorName: comment.authorName,
            createdAt: comment.createdAt.toISOString(),
        })),
        nextCursor:
            rows.length > COMMENTS_PAGE_SIZE ? (page[0]?.id ?? null) : null,
    };
}
