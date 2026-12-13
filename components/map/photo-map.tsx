"use client";

import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui/spinner";
import type { PhotoOverview } from "@/lib/photos/overview";
import type { NewPhoto } from "./map-canvas";

const MapCanvas = dynamic(() => import("./map-canvas"), {
    ssr: false,
    loading: () => (
        <div className="bg-muted absolute inset-0 flex items-center justify-center">
            <output className="text-muted-foreground flex items-center gap-3 text-sm">
                <Spinner />
                Loading map…
            </output>
        </div>
    ),
});

export function PhotoMap({
    overview,
    newPhotos,
}: {
    overview: PhotoOverview;
    newPhotos: NewPhoto[];
}) {
    return <MapCanvas overview={overview} newPhotos={newPhotos} />;
}
