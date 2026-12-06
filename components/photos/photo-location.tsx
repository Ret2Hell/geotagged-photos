"use client";

import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
    Copy01Icon,
    LinkSquare02Icon,
    Tick02Icon,
} from "@hugeicons/core-free-icons";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { env } from "@/lib/env";
import { formatCoordinates, formatDateTime } from "@/lib/format";
import type { PhotoDetails } from "@/lib/photos/contracts";

const placeResponseSchema = z.object({
    features: z.array(
        z.object({
            properties: z.object({
                name: z.string(),
                context: z
                    .object({
                        country: z.object({ name: z.string() }).optional(),
                    })
                    .optional(),
            }),
        }),
    ),
});

// The town or region a photo was taken in ("Ismailia, Egypt"), or null at
// sea and other unnamed places. Uses Mapbox reverse geocoding, like the map.
async function fetchPlaceName(latitude: number, longitude: number) {
    const params = new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        types: "place,region,country",
        limit: "1",
        access_token: env.NEXT_PUBLIC_MAPBOX_TOKEN,
    });
    const response = await fetch(
        `https://api.mapbox.com/search/geocode/v6/reverse?${params}`,
    );
    if (!response.ok) throw new Error("Place lookup failed.");
    const place = placeResponseSchema.parse(await response.json()).features[0]
        ?.properties;
    if (!place) return null;
    const country = place.context?.country?.name;
    return country && country !== place.name
        ? `${place.name}, ${country}`
        : place.name;
}

function usePlaceName(latitude: number, longitude: number) {
    // About 100 m precision is plenty for a town name and shares the cache.
    const lat = Math.round(latitude * 1000) / 1000;
    const lng = Math.round(longitude * 1000) / 1000;
    return useQuery({
        queryKey: ["place-name", lat, lng],
        queryFn: () => fetchPlaceName(lat, lng),
        staleTime: Infinity,
        retry: false,
    });
}

function CopyCoordinatesButton({ text }: { text: string }) {
    const [status, setStatus] = useState<"" | "Copied" | "Copy failed">("");
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

    async function copy() {
        clearTimeout(timer.current);
        try {
            await navigator.clipboard.writeText(text);
            setStatus("Copied");
        } catch {
            setStatus("Copy failed");
        }
        timer.current = setTimeout(() => setStatus(""), 2000);
    }

    return (
        <span className="relative inline-flex">
            <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Copy coordinates"
                onClick={() => void copy()}
                className="text-muted-foreground hover:text-foreground"
            >
                <HugeiconsIcon
                    icon={status === "Copied" ? Tick02Icon : Copy01Icon}
                    strokeWidth={2}
                />
            </Button>
            <output
                className={`bg-foreground text-background pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 rounded-md px-2 py-0.5 text-xs whitespace-nowrap transition-opacity ${status ? "opacity-100" : "opacity-0"}`}
            >
                {status}
            </output>
        </span>
    );
}

// The place a photo was taken: its name, a small map and its coordinates.
export function PhotoLocation({ photo }: { photo: PhotoDetails }) {
    const { latitude, longitude } = photo;
    const place = usePlaceName(latitude, longitude);
    const coordinates = formatCoordinates(latitude, longitude);
    const title = place.isPending ? null : (place.data ?? "Unnamed place");
    const mapUrl = `https://api.mapbox.com/styles/v1/mapbox/standard/static/${longitude},${latitude},11/600x240@2x?attribution=false&logo=false&access_token=${env.NEXT_PUBLIC_MAPBOX_TOKEN}`;

    return (
        <div className="space-y-4">
            <header className="space-y-1 pr-10">
                <h2 className="text-lg leading-tight font-semibold tracking-tight text-balance">
                    {title ?? (
                        <span
                            aria-hidden="true"
                            className="bg-muted inline-block h-5 w-40 animate-pulse rounded-full align-middle"
                        />
                    )}
                </h2>
                <p className="text-muted-foreground text-sm">
                    Uploaded{" "}
                    <time dateTime={photo.createdAt}>
                        {formatDateTime(photo.createdAt)}
                    </time>
                </p>
            </header>
            <figure className="bg-muted ring-foreground/5 overflow-hidden rounded-2xl ring-1">
                <div className="relative h-28">
                    {/* oxlint-disable-next-line nextjs/no-img-element -- a static map, nothing to optimise */}
                    <img
                        src={mapUrl}
                        alt=""
                        width={600}
                        height={240}
                        className="size-full object-cover"
                    />
                    {/* The photo's spot, drawn like a photo on the live map. */}
                    <span
                        aria-hidden="true"
                        className="absolute top-1/2 left-1/2 size-4 -translate-1/2 rounded-full border-2 border-white bg-[#0d9488] shadow-[0_1.5px_6px_rgb(4_47_46/0.45)]"
                    />
                </div>
                <figcaption className="flex items-center gap-1 py-1.5 pr-1.5 pl-3 text-xs">
                    <span className="text-muted-foreground min-w-0 flex-1 truncate tabular-nums">
                        {coordinates}
                    </span>
                    <CopyCoordinatesButton
                        text={`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}
                    />
                    <a
                        href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({
                            variant: "ghost",
                            size: "xs",
                            className:
                                "text-muted-foreground hover:text-foreground",
                        })}
                    >
                        Open in Maps
                        <HugeiconsIcon
                            icon={LinkSquare02Icon}
                            data-icon="inline-end"
                            strokeWidth={2}
                            aria-hidden="true"
                        />
                    </a>
                </figcaption>
            </figure>
        </div>
    );
}
