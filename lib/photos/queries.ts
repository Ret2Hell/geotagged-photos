import {
    infiniteQueryOptions,
    queryOptions,
    type QueryClient,
} from "@tanstack/react-query";
import type { z } from "zod";
import {
    apiErrorSchema,
    commentPageSchema,
    photoDetailsSchema,
    type PhotoComment,
} from "./contracts";

// Fetches JSON, turning API errors into thrown messages.
async function fetchJson<T>(
    url: string,
    schema: z.ZodType<T>,
    { signal, fallback }: { signal: AbortSignal; fallback: string },
) {
    const response = await fetch(url, { signal, cache: "no-store" });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
        const message = apiErrorSchema.safeParse(result);
        throw new Error(message.success ? message.data.error : fallback);
    }
    return schema.parse(result);
}

// Signed image URLs expire after 5 minutes, so details are refetched sooner.
const PHOTO_STALE_TIME = 4 * 60 * 1000;

export const photoQuery = (photoId: string) =>
    queryOptions({
        queryKey: ["photos", photoId],
        queryFn: ({ signal }) =>
            fetchJson(`/api/photos/${photoId}`, photoDetailsSchema, {
                signal,
                fallback: "The photograph could not be loaded.",
            }),
        staleTime: PHOTO_STALE_TIME,
    });

export const commentsQuery = (photoId: string) =>
    infiniteQueryOptions({
        queryKey: ["photos", photoId, "comments"],
        queryFn: ({ pageParam, signal }) =>
            fetchJson(
                `/api/photos/${photoId}/comments${pageParam ? `?before=${pageParam}` : ""}`,
                commentPageSchema,
                { signal, fallback: "The comments could not be loaded." },
            ),
        initialPageParam: null as string | null,
        getNextPageParam: (page) => page.nextCursor,
    });

// Warms the cache before a photo opens: its details, then its image.
export async function prefetchPhoto(queryClient: QueryClient, photoId: string) {
    const photo = await queryClient
        .fetchQuery(photoQuery(photoId))
        .catch(() => null);
    if (photo) new Image().src = photo.imageUrl;
}

// Adds a just-posted comment to the newest page.
export function addComment(
    queryClient: QueryClient,
    photoId: string,
    comment: PhotoComment,
) {
    queryClient.setQueryData(commentsQuery(photoId).queryKey, (data) => {
        if (!data) return data;
        const [newest, ...older] = data.pages;
        if (!newest) return data;
        return {
            ...data,
            pages: [
                { ...newest, comments: [...newest.comments, comment] },
                ...older,
            ],
        };
    });
}

// Stores a generated description on the cached photo, if it's loaded.
export function setPhotoDescription(
    queryClient: QueryClient,
    photoId: string,
    description: string,
) {
    queryClient.setQueryData(photoQuery(photoId).queryKey, (photo) =>
        photo ? { ...photo, aiDescription: description } : photo,
    );
}
