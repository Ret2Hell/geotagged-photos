"use client";

import Image from "next/image";
import { useRef, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
    ArrowLeft01Icon,
    ArrowRight01Icon,
    Calendar03Icon,
    Location01Icon,
    SparklesIcon,
} from "@hugeicons/core-free-icons";
import { PhotoComments } from "./comments";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { formatCoordinates, formatDateTime } from "@/lib/format";
import { photoQuery } from "@/lib/photos/queries";
import type { PhotoDetails } from "@/lib/photos/contracts";

type StackNavigation = {
    position: number;
    count: number;
    onPrevious: () => void;
    onNext: () => void;
};

function PhotoStage({
    photo,
    error,
    retrying,
    onRetry,
    navigation,
}: {
    photo: PhotoDetails | undefined;
    error: Error | null;
    retrying: boolean;
    onRetry: () => void;
    navigation: StackNavigation;
}) {
    // Remember which link failed or loaded, so a refetched link starts over.
    const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
    const [loadedImageUrl, setLoadedImageUrl] = useState<string | null>(null);
    const imageError = photo !== undefined && failedImageUrl === photo.imageUrl;
    const imageLoaded =
        photo !== undefined && loadedImageUrl === photo.imageUrl;
    const { position, count, onPrevious, onNext } = navigation;

    return (
        <figure className="relative flex h-[42dvh] shrink-0 items-center justify-center bg-neutral-950 md:h-full">
            {photo && !imageError && (
                <Image
                    src={photo.imageUrl}
                    alt="Uploaded geotagged photograph"
                    width={photo.width}
                    height={photo.height}
                    unoptimized
                    onLoad={() => setLoadedImageUrl(photo.imageUrl)}
                    onError={() => setFailedImageUrl(photo.imageUrl)}
                    className={`size-full object-contain transition-opacity duration-300 ${imageLoaded ? "opacity-100" : "opacity-0"}`}
                />
            )}
            {!imageLoaded && !imageError && !error && (
                <Spinner
                    label="Loading photograph"
                    className="absolute [--size:2rem] [--spinner-color:white] [--track-color:rgb(255_255_255/0.15)]"
                />
            )}
            {(imageError || (error && !photo)) && (
                <div
                    role="alert"
                    className="absolute flex flex-col items-center gap-3 p-6 text-center text-sm text-white/80"
                >
                    <p>
                        {imageError
                            ? "The image could not load."
                            : error?.message}
                    </p>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={retrying}
                        onClick={onRetry}
                    >
                        Try again
                    </Button>
                </div>
            )}
            {count > 1 && (
                <nav aria-label="Photographs taken here">
                    <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        aria-label="Previous photograph"
                        disabled={position === 0}
                        onClick={onPrevious}
                        className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-white/90 shadow-md hover:bg-white disabled:opacity-0"
                    >
                        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        aria-label="Next photograph"
                        disabled={position === count - 1}
                        onClick={onNext}
                        className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-white/90 shadow-md hover:bg-white disabled:opacity-0"
                    >
                        <HugeiconsIcon
                            icon={ArrowRight01Icon}
                            strokeWidth={2}
                        />
                    </Button>
                    <span
                        aria-live="polite"
                        className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white tabular-nums backdrop-blur"
                    >
                        {position + 1} of {count}
                    </span>
                </nav>
            )}
        </figure>
    );
}

function PhotoInfo({ photo }: { photo: PhotoDetails | undefined }) {
    if (!photo)
        return (
            <div className="space-y-3 p-5 sm:p-6" aria-hidden="true">
                <div className="bg-muted h-4 w-2/3 animate-pulse rounded-full" />
                <div className="bg-muted h-4 w-1/2 animate-pulse rounded-full" />
                <div className="bg-muted mt-6 h-16 animate-pulse rounded-2xl" />
            </div>
        );

    return (
        <div className="space-y-5 p-5 sm:p-6">
            <dl className="space-y-2.5 pr-10 text-sm">
                <div className="flex items-center gap-2.5">
                    <dt>
                        <HugeiconsIcon
                            icon={Location01Icon}
                            className="text-muted-foreground size-4"
                            aria-hidden="true"
                        />
                        <span className="sr-only">Location</span>
                    </dt>
                    <dd className="tabular-nums">
                        {formatCoordinates(photo.latitude, photo.longitude)}
                    </dd>
                </div>
                <div className="flex items-center gap-2.5">
                    <dt>
                        <HugeiconsIcon
                            icon={Calendar03Icon}
                            className="text-muted-foreground size-4"
                            aria-hidden="true"
                        />
                        <span className="sr-only">Uploaded</span>
                    </dt>
                    <dd>
                        <time dateTime={photo.createdAt}>
                            {formatDateTime(photo.createdAt)}
                        </time>
                    </dd>
                </div>
            </dl>
            <section
                aria-labelledby="description-title"
                className="bg-muted/50 space-y-2 rounded-2xl p-4"
            >
                <h2
                    id="description-title"
                    className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium tracking-wide uppercase"
                >
                    <HugeiconsIcon
                        icon={SparklesIcon}
                        className="text-primary size-3.5"
                        aria-hidden="true"
                    />
                    AI description
                </h2>
                <p
                    className={`text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap ${photo.aiDescription ? "" : "text-muted-foreground"}`}
                >
                    {photo.aiDescription || "No description yet."}
                </p>
            </section>
        </div>
    );
}

function PhotoDetailsContent({
    photoId,
    navigation,
}: {
    photoId: string;
    navigation: StackNavigation;
}) {
    const {
        data: photo,
        error,
        refetch,
        isFetching,
    } = useQuery(photoQuery(photoId));

    return (
        <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(22rem,1fr)] md:grid-rows-1">
            <PhotoStage
                photo={photo}
                error={error}
                retrying={isFetching}
                onRetry={() => void refetch()}
                navigation={navigation}
            />
            <PhotoComments photoId={photoId}>
                <PhotoInfo photo={photo} />
            </PhotoComments>
        </div>
    );
}

export function PhotoDetailsDialog({
    photoId,
    position,
    count,
    onPrevious,
    onNext,
    onClose,
}: {
    photoId: string;
    position: number;
    count: number;
    onPrevious: () => void;
    onNext: () => void;
    onClose: () => void;
}) {
    // Focus the dialog itself, not the comment box: that would open the
    // keyboard on phones and hide the photo.
    const popupRef = useRef<HTMLDivElement>(null);

    // Arrow keys step through a stack, except while typing a comment.
    function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        if (count < 2) return;
        if (
            event.target instanceof Element &&
            event.target.closest("textarea, input")
        )
            return;
        if (event.key === "ArrowLeft" && position > 0) onPrevious();
        if (event.key === "ArrowRight" && position < count - 1) onNext();
    }

    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent
                ref={popupRef}
                initialFocus={popupRef}
                onKeyDown={handleKeyDown}
                className="flex h-[92dvh] max-h-[52rem] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl"
            >
                <DialogTitle className="sr-only">Photo details</DialogTitle>
                <DialogDescription className="sr-only">
                    View photograph details and comments.
                </DialogDescription>
                <PhotoDetailsContent
                    key={photoId}
                    photoId={photoId}
                    navigation={{ position, count, onPrevious, onNext }}
                />
            </DialogContent>
        </Dialog>
    );
}
