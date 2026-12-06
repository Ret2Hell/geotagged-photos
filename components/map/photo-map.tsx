"use client";

import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui/spinner";
import type { PhotoOverview } from "@/lib/photos/tiles";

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

export function PhotoMap({ overview }: { overview: PhotoOverview }) {
    return <MapCanvas overview={overview} />;
}
