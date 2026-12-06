"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { PhotoMap } from "@/components/map/photo-map";
import { UploadDialog } from "./upload-dialog";
import { apiErrorSchema, descriptionSchema } from "@/lib/photos/contracts";
import { photoQuery, setPhotoDescription } from "@/lib/photos/queries";
import type { NewPhoto } from "@/components/map/map-canvas";
import type { PhotoOverview } from "@/lib/photos/tiles";

// How long new photos stay marked on the map.
const NEW_PHOTO_MS = 20_000;

export function PhotoWorkspace({ overview }: { overview: PhotoOverview }) {
    const queryClient = useQueryClient();
    const [pending, setPending] = useState(0);
    const [error, setError] = useState("");
    // Photos just uploaded, which the map flies to and marks for a while.
    const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);

    useEffect(() => {
        const timer =
            newPhotos.length > 0
                ? setTimeout(() => setNewPhotos([]), NEW_PHOTO_MS)
                : undefined;
        return () => clearTimeout(timer);
    }, [newPhotos]);

    // Looks up where an uploaded photo is (this also warms its details).
    async function locateUpload(photoId: string) {
        const photo = await queryClient
            .fetchQuery(photoQuery(photoId))
            .catch(() => null);
        if (photo)
            setNewPhotos((list) => [
                ...list,
                {
                    id: photo.id,
                    latitude: photo.latitude,
                    longitude: photo.longitude,
                },
            ]);
    }

    async function generateDescription(photoId: string) {
        setPending((count) => count + 1);
        setError("");
        try {
            const response = await fetch(`/api/photos/${photoId}/description`, {
                method: "POST",
            });
            const result: unknown = await response.json().catch(() => null);
            if (!response.ok) {
                const message = apiErrorSchema.safeParse(result);
                throw new Error(
                    message.success
                        ? message.data.error
                        : "The AI description is unavailable. Your photograph is still saved.",
                );
            }
            const generated = descriptionSchema.parse(result);
            setPhotoDescription(
                queryClient,
                generated.id,
                generated.description,
            );
        } catch (failure) {
            setError(
                failure instanceof Error
                    ? failure.message
                    : "The AI description is unavailable. Your photograph is still saved.",
            );
        } finally {
            setPending((count) => count - 1);
        }
    }

    return (
        <>
            <PhotoMap overview={overview} newPhotos={newPhotos} />
            <UploadDialog
                onOpen={() => setNewPhotos([])}
                onUploaded={(photoId) => {
                    void locateUpload(photoId);
                    void generateDescription(photoId);
                }}
            />
            {(pending > 0 || error) && (
                <div className="bg-background ring-foreground/5 absolute bottom-28 left-1/2 z-10 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-full py-2 pr-2 pl-4 text-sm shadow-lg ring-1 sm:bottom-10">
                    {pending > 0 ? (
                        <output className="flex items-center gap-3 py-1 pr-2">
                            <Spinner
                                label="Generating"
                                className="[--size:1rem]"
                            />
                            {pending === 1
                                ? "Writing a description…"
                                : `Writing ${pending} descriptions…`}
                        </output>
                    ) : (
                        <>
                            <p role="alert" className="text-destructive">
                                {error}
                            </p>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setError("")}
                            >
                                Dismiss
                            </Button>
                        </>
                    )}
                </div>
            )}
        </>
    );
}
