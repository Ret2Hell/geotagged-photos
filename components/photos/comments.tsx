"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
    useInfiniteQuery,
    useMutation,
    useQueryClient,
} from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorSchema, commentSchema } from "@/lib/photos/contracts";
import { addComment, commentsQuery } from "@/lib/photos/queries";

async function postComment(photoId: string, body: string) {
    const response = await fetch(`/api/photos/${photoId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
        const message = apiErrorSchema.safeParse(result);
        throw new Error(
            message.success
                ? message.data.error
                : "The comment could not be saved.",
        );
    }
    return commentSchema.parse(result);
}

export function PhotoComments({ photoId }: { photoId: string }) {
    const queryClient = useQueryClient();
    const {
        data,
        error: loadError,
        isPending,
        hasNextPage,
        fetchNextPage,
        isFetchingNextPage,
    } = useInfiniteQuery(commentsQuery(photoId));
    const [body, setBody] = useState("");
    const post = useMutation({
        mutationFn: (text: string) => postComment(photoId, text),
        onSuccess: (comment) => {
            addComment(queryClient, photoId, comment);
            setBody("");
        },
    });
    const scrollRef = useRef<HTMLDivElement>(null);

    // Pages run newest to oldest; each page is oldest first.
    const comments = data?.pages.toReversed().flatMap((page) => page.comments);
    const newestId = comments?.at(-1)?.id;

    // Jump to the newest comment, but not when earlier ones are loaded.
    useEffect(() => {
        const container = scrollRef.current;
        if (container && newestId) container.scrollTop = container.scrollHeight;
    }, [newestId]);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!post.isPending) post.mutate(body);
    }

    return (
        <section
            aria-labelledby="comments-title"
            className="flex h-[28rem] min-h-0 min-w-0 flex-col border-t md:h-full md:border-t-0 md:border-l"
        >
            <header className="shrink-0 border-b px-5 py-4 sm:px-6">
                <h2 id="comments-title" className="font-semibold">
                    Comments
                </h2>
            </header>
            <div
                ref={scrollRef}
                className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6"
            >
                {isPending && (
                    <output className="text-muted-foreground text-sm">
                        Loading comments…
                    </output>
                )}
                {loadError && !data && (
                    <p role="alert" className="text-destructive text-sm">
                        {loadError.message}
                    </p>
                )}
                {comments?.length === 0 && (
                    <p className="text-muted-foreground text-sm">
                        No comments yet. Start the discussion.
                    </p>
                )}
                {hasNextPage && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mb-4 w-full"
                        disabled={isFetchingNextPage}
                        onClick={() => void fetchNextPage()}
                    >
                        {isFetchingNextPage
                            ? "Loading…"
                            : "Show earlier comments"}
                    </Button>
                )}
                <ul
                    className="space-y-4"
                    aria-live="polite"
                    aria-relevant="additions"
                >
                    {comments?.map((comment) => (
                        <li key={comment.id} className="space-y-2">
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                <span className="text-sm font-medium">
                                    {comment.authorName || "Unknown user"}
                                </span>
                                <time
                                    dateTime={comment.createdAt}
                                    className="text-muted-foreground text-xs"
                                >
                                    {new Date(
                                        comment.createdAt,
                                    ).toLocaleString()}
                                </time>
                            </div>
                            <p className="bg-muted/50 rounded-2xl p-3 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                                {comment.body}
                            </p>
                        </li>
                    ))}
                </ul>
            </div>
            <form
                onSubmit={submit}
                className="bg-background shrink-0 space-y-3 border-t p-5 sm:p-6"
            >
                <label htmlFor="comment-body" className="sr-only">
                    Add a comment
                </label>
                <Textarea
                    id="comment-body"
                    name="body"
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    maxLength={2000}
                    required
                    disabled={post.isPending}
                    rows={3}
                    placeholder="Write a comment…"
                    className="max-h-32 overflow-y-auto"
                />
                {post.error && (
                    <p role="alert" className="text-destructive text-sm">
                        {post.error.message}
                    </p>
                )}
                <Button
                    type="submit"
                    className="w-full"
                    disabled={post.isPending || !body.trim()}
                >
                    {post.isPending ? "Posting…" : "Post comment"}
                </Button>
            </form>
        </section>
    );
}
