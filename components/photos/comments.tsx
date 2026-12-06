"use client";

import {
    useRef,
    useState,
    type FormEvent,
    type KeyboardEvent,
    type ReactNode,
} from "react";
import {
    useInfiniteQuery,
    useMutation,
    useQueryClient,
} from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import { Comment01Icon, SentIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/user-avatar";
import { formatDateTime, formatRelativeTime } from "@/lib/format";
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

// The side panel of the photo dialog: `children` (the photo's details) and the
// comments scroll together, with the comment box pinned at the bottom.
export function PhotoComments({
    photoId,
    children,
}: {
    photoId: string;
    children?: ReactNode;
}) {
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
    const scrollRef = useRef<HTMLDivElement>(null);
    const formRef = useRef<HTMLFormElement>(null);
    const post = useMutation({
        mutationFn: (text: string) => postComment(photoId, text),
        onSuccess: (comment) => {
            addComment(queryClient, photoId, comment);
            setBody("");
            // Show the comment just posted, after React renders it.
            requestAnimationFrame(() => {
                const container = scrollRef.current;
                if (container)
                    container.scrollTo({
                        top: container.scrollHeight,
                        behavior: "smooth",
                    });
            });
        },
    });

    // Pages run newest to oldest; each page is oldest first.
    const comments = data?.pages.toReversed().flatMap((page) => page.comments);
    const canPost = body.trim().length > 0 && !post.isPending;

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (canPost) post.mutate(body);
    }

    // Enter posts and Shift+Enter starts a new line; Enter that confirms an
    // IME composition (keyCode 229 covers Safari) is left alone.
    function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
        if (event.key !== "Enter" || event.shiftKey) return;
        event.preventDefault();
        // oxlint-disable-next-line typescript/no-deprecated
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        formRef.current?.requestSubmit();
    }

    return (
        <section
            aria-labelledby="comments-title"
            className="flex min-h-0 min-w-0 flex-1 flex-col md:border-l"
        >
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
                {children}
                <div className="border-t px-5 pt-5 pb-6 sm:px-6">
                    <h2
                        id="comments-title"
                        className="mb-4 flex items-baseline gap-2 font-semibold"
                    >
                        Comments
                        {comments && comments.length > 0 && (
                            <span className="text-muted-foreground text-sm font-normal tabular-nums">
                                {comments.length}
                                {hasNextPage ? "+" : ""}
                            </span>
                        )}
                    </h2>
                    {isPending && (
                        <output className="text-muted-foreground flex items-center gap-2 text-sm">
                            <Spinner className="[--size:1rem]" />
                            Loading comments…
                        </output>
                    )}
                    {loadError && !data && (
                        <p role="alert" className="text-destructive text-sm">
                            {loadError.message}
                        </p>
                    )}
                    {comments?.length === 0 && (
                        <div className="text-muted-foreground flex flex-col items-center gap-2 rounded-2xl border border-dashed px-6 py-8 text-center text-sm">
                            <HugeiconsIcon
                                icon={Comment01Icon}
                                className="size-6"
                                aria-hidden="true"
                            />
                            <p className="text-foreground font-medium">
                                No comments yet
                            </p>
                            <p>
                                Be the first to say something about this place.
                            </p>
                        </div>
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
                        className="space-y-5"
                        aria-live="polite"
                        aria-relevant="additions"
                    >
                        {comments?.map((comment) => {
                            const author = comment.authorName || "Unknown user";
                            return (
                                <li key={comment.id} className="flex gap-3">
                                    <UserAvatar name={author} />
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                                            <span className="font-medium">
                                                {author}
                                            </span>
                                            <time
                                                dateTime={comment.createdAt}
                                                title={formatDateTime(
                                                    comment.createdAt,
                                                )}
                                                className="text-muted-foreground text-xs"
                                            >
                                                {formatRelativeTime(
                                                    comment.createdAt,
                                                )}
                                            </time>
                                        </p>
                                        <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                                            {comment.body}
                                        </p>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </div>
            <form
                ref={formRef}
                onSubmit={submit}
                className="bg-background shrink-0 space-y-2 border-t p-3 sm:p-4"
            >
                <label htmlFor="comment-body" className="sr-only">
                    Add a comment
                </label>
                <div className="relative">
                    <Textarea
                        id="comment-body"
                        name="body"
                        value={body}
                        onChange={(event) => setBody(event.target.value)}
                        onKeyDown={handleKeyDown}
                        maxLength={2000}
                        required
                        rows={1}
                        placeholder="Add a comment…"
                        aria-describedby="comment-hint"
                        className="max-h-40 min-h-11 py-2.5 pr-12 pl-4"
                    />
                    <Button
                        type="submit"
                        size="icon-sm"
                        aria-label="Post comment"
                        disabled={!canPost}
                        className="absolute right-1.5 bottom-1.5 rounded-full"
                    >
                        {post.isPending ? (
                            <Spinner
                                label="Posting"
                                className="[--size:1rem] [--spinner-color:currentColor]"
                            />
                        ) : (
                            <HugeiconsIcon icon={SentIcon} strokeWidth={2} />
                        )}
                    </Button>
                </div>
                <p id="comment-hint" className="sr-only">
                    Press Enter to post, Shift+Enter for a new line.
                </p>
                {post.error && (
                    <p role="alert" className="text-destructive px-1 text-sm">
                        {post.error.message}
                    </p>
                )}
            </form>
        </section>
    );
}
