"use client";

import Image from "next/image";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PhotoComments } from "./comments";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { photoQuery } from "@/lib/photos/queries";

function PhotoDetailsContent({
    photoId,
    generatedDescription,
}: {
    photoId: string;
    generatedDescription?: string;
}) {
    const {
        data: photo,
        error,
        refetch,
        isFetching,
    } = useQuery(photoQuery(photoId));
    // Remember which link failed, so a refetched link clears the error.
    const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
    const imageError = photo !== undefined && failedImageUrl === photo.imageUrl;

    return (
        <>
            {error && !photo && (
                <p role="alert" className="text-destructive p-6 text-sm">
                    {error.message}
                </p>
            )}
            {!photo && !error && (
                <output className="text-muted-foreground flex flex-1 items-center justify-center p-6 text-sm">
                    Loading photograph…
                </output>
            )}
            {photo && (
                <div className="min-h-0 flex-1 overflow-y-auto md:grid md:grid-cols-[minmax(0,1.35fr)_minmax(20rem,1fr)] md:grid-rows-1 md:overflow-hidden">
                    <section
                        aria-label="Photograph details"
                        className="min-h-0 min-w-0 space-y-5 p-5 sm:p-6 md:overflow-y-auto"
                    >
                        <Image
                            src={photo.imageUrl}
                            alt="Uploaded geotagged photograph"
                            width={photo.width}
                            height={photo.height}
                            unoptimized
                            onError={() => setFailedImageUrl(photo.imageUrl)}
                            className="bg-muted max-h-[45dvh] w-full rounded-2xl object-contain"
                        />
                        {imageError && (
                            <div
                                role="alert"
                                className="text-destructive flex items-center justify-between gap-3 text-sm"
                            >
                                <p>The image could not load.</p>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={isFetching}
                                    onClick={() => void refetch()}
                                >
                                    Try again
                                </Button>
                            </div>
                        )}
                        <dl className="bg-muted/30 grid gap-4 rounded-xl border p-4 text-sm sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                            <div className="space-y-1">
                                <dt className="text-muted-foreground text-xs">
                                    Location
                                </dt>
                                <dd className="font-mono text-xs">
                                    {photo.latitude.toFixed(5)},{" "}
                                    {photo.longitude.toFixed(5)}
                                </dd>
                            </div>
                            <div className="space-y-1">
                                <dt className="text-muted-foreground text-xs">
                                    Uploaded
                                </dt>
                                <dd>
                                    <time dateTime={photo.createdAt}>
                                        {new Date(
                                            photo.createdAt,
                                        ).toLocaleString()}
                                    </time>
                                </dd>
                            </div>
                        </dl>
                        <section
                            aria-labelledby="description-title"
                            className="space-y-2"
                        >
                            <h2
                                id="description-title"
                                className="font-semibold"
                            >
                                Description
                            </h2>
                            <p className="text-muted-foreground text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                                {generatedDescription ||
                                    photo.aiDescription ||
                                    "No description available."}
                            </p>
                        </section>
                    </section>
                    <PhotoComments photoId={photo.id} />
                </div>
            )}
        </>
    );
}

export function PhotoDetailsDialog({
    photoId,
    generatedDescription,
    position,
    count,
    onPrevious,
    onNext,
    onClose,
}: {
    photoId: string;
    generatedDescription?: string;
    position: number;
    count: number;
    onPrevious: () => void;
    onNext: () => void;
    onClose: () => void;
}) {
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className="flex h-[90dvh] max-h-[56rem] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl">
                <DialogHeader className="sr-only">
                    <DialogTitle>Photo details</DialogTitle>
                    <DialogDescription className="sr-only">
                        View photograph details and comments.
                    </DialogDescription>
                </DialogHeader>
                {count > 1 && (
                    <nav
                        aria-label="Photograph navigation"
                        className="flex shrink-0 items-center justify-between gap-3 border-b py-3 pr-16 pl-5 sm:pl-6"
                    >
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={position === 0}
                            onClick={onPrevious}
                        >
                            Previous
                        </Button>
                        <span
                            aria-live="polite"
                            className="text-muted-foreground text-sm"
                        >
                            {position + 1} of {count}
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={position === count - 1}
                            onClick={onNext}
                        >
                            Next
                        </Button>
                    </nav>
                )}
                <PhotoDetailsContent
                    key={photoId}
                    photoId={photoId}
                    generatedDescription={generatedDescription}
                />
            </DialogContent>
        </Dialog>
    );
}
