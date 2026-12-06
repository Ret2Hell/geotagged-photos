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
    SIGNED_IMAGE_URL_TTL_SECONDS,
    type PhotoComment,
} from "./contracts";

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

const PHOTO_STALE_TIME = (SIGNED_IMAGE_URL_TTL_SECONDS - 60) * 1000;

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

export async function prefetchPhoto(queryClient: QueryClient, photoId: string) {
    const photo = await queryClient
        .fetchQuery(photoQuery(photoId))
        .catch(() => null);
    if (photo) new Image().src = photo.imageUrl;
}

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
                { ...newest, newestFirst: [comment, ...newest.newestFirst] },
                ...older,
            ],
        };
    });
}

export function setPhotoDescription(
    queryClient: QueryClient,
    photoId: string,
    description: string,
) {
    queryClient.setQueryData(photoQuery(photoId).queryKey, (photo) =>
        photo ? { ...photo, aiDescription: description } : photo,
    );
}
