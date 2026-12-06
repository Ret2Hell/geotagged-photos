import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { comments } from "../../db/schema.ts";
import type { CommentPage } from "./contracts";

const COMMENTS_PAGE_SIZE = 20;

// Ids are the cursors: Postgres keeps microseconds, but a JS Date sent back as
// a cursor would only keep milliseconds.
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

    const page = rows.slice(0, COMMENTS_PAGE_SIZE);
    return {
        newestFirst: page.map((comment) => ({
            id: comment.id,
            body: comment.body,
            authorName: comment.authorName,
            createdAt: comment.createdAt.toISOString(),
        })),
        nextCursor:
            rows.length > COMMENTS_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
    };
}
