"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Map, {
    Layer,
    NavigationControl,
    ScaleControl,
    Source,
    type LayerProps,
    type MapMouseEvent,
    type MapRef,
} from "react-map-gl/mapbox";
import "mapbox-gl/dist/mapbox-gl.css";
import { env } from "@/lib/env";
import { PhotoDetailsDialog } from "@/components/photos/photo-details-dialog";
import { POINT_ZOOM } from "@/lib/photos/tile-config";
import { prefetchPhoto } from "@/lib/photos/queries";
import type { PhotoOverview } from "@/lib/photos/tiles";

declare global {
    interface Window {
        // Set only with `?benchmark` in the URL, for `pn bench:map`.
        benchmarkMap?: MapRef["getMap"] extends () => infer M ? M : never;
    }
}

const clusters: LayerProps = {
    id: "photo-clusters",
    type: "circle",
    "source-layer": "photos",
    filter: ["has", "point_count"],
    paint: {
        "circle-color": "#2dd4bf",
        "circle-radius": [
            "step",
            ["get", "point_count"],
            20,
            100,
            26,
            1000,
            32,
        ],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
    },
};
const clusterLabels: LayerProps = {
    id: "photo-cluster-labels",
    type: "symbol",
    "source-layer": "photos",
    filter: ["has", "point_count"],
    layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-size": 12,
        "text-allow-overlap": true,
    },
    paint: { "text-color": "#042f2e" },
};
const points: LayerProps = {
    id: "photo-points",
    type: "circle",
    "source-layer": "photos",
    filter: ["!", ["has", "point_count"]],
    paint: {
        "circle-color": "#2dd4bf",
        "circle-radius": 10,
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffffff",
    },
};

export default function MapCanvas({ overview }: { overview: PhotoOverview }) {
    const mapRef = useRef<MapRef>(null);
    const queryClient = useQueryClient();
    const hoveredPhotoId = useRef<string | null>(null);
    const [error, setError] = useState("");
    const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [hovering, setHovering] = useState(false);
    const selectedPhotoId = selectedPhotoIds[selectedIndex];

    // A new version (after an upload) gives new tile URLs, so the map refetches.
    const tiles = useMemo(
        () => [
            `${window.location.origin}/api/tiles/{z}/{x}/{y}?v=${encodeURIComponent(overview.version)}`,
        ],
        [overview.version],
    );

    // Start framed on all photos; the view isn't reset when more are added.
    const [initialViewState] = useState(() =>
        overview.bounds
            ? {
                  bounds: overview.bounds,
                  fitBoundsOptions: {
                      padding: { top: 96, bottom: 112, left: 48, right: 72 },
                      maxZoom: 14,
                  },
              }
            : { longitude: 0, latitude: 20, zoom: 1.5 },
    );

    // Warm the next photo in a stack so "Next" opens instantly.
    const nextPhotoId = selectedPhotoIds[selectedIndex + 1];
    useEffect(() => {
        if (nextPhotoId) void prefetchPhoto(queryClient, nextPhotoId);
    }, [nextPhotoId, queryClient]);

    // Start loading a photo as soon as the pointer rests on it.
    function handleMouseMove(event: MapMouseEvent) {
        setHovering(Boolean(event.features?.length));
        const photo = event.features?.find(
            (feature) => feature.layer?.id === "photo-points",
        );
        const id: unknown = photo?.properties?.id;
        const photoId = typeof id === "string" ? id : null;
        if (photoId === hoveredPhotoId.current) return;
        hoveredPhotoId.current = photoId;
        if (photoId) void prefetchPhoto(queryClient, photoId);
    }

    function handleMapClick(event: MapMouseEvent) {
        const cluster = event.features?.find(
            (item) => item.layer?.id === "photo-clusters",
        );
        // Clusters are built on the server, so clicking one zooms in until it splits.
        if (cluster) {
            const map = mapRef.current;
            if (!map || cluster.geometry.type !== "Point") return;
            const [longitude, latitude] = cluster.geometry.coordinates;
            map.easeTo({
                center: [longitude, latitude],
                zoom: Math.min(map.getZoom() + 2, POINT_ZOOM),
            });
            return;
        }

        // Photos taken at the same spot overlap, so open all of them.
        const ids: string[] = [];
        for (const feature of event.features ?? []) {
            if (feature.layer?.id !== "photo-points") continue;
            const id: unknown = feature.properties?.id;
            if (typeof id === "string") ids.push(id);
        }
        if (ids.length) {
            setSelectedIndex(0);
            setSelectedPhotoIds([...new Set(ids)]);
        }
    }

    return (
        <div className="photo-map absolute inset-0">
            <Map
                ref={mapRef}
                mapboxAccessToken={env.NEXT_PUBLIC_MAPBOX_TOKEN}
                mapStyle="mapbox://styles/mapbox/streets-v12"
                initialViewState={initialViewState}
                style={{ width: "100%", height: "100%" }}
                interactiveLayerIds={["photo-clusters", "photo-points"]}
                cursor={hovering ? "pointer" : "grab"}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHovering(false)}
                onClick={handleMapClick}
                onLoad={(event) => {
                    if (
                        new URLSearchParams(window.location.search).has(
                            "benchmark",
                        )
                    )
                        window.benchmarkMap = event.target;
                }}
                onError={(event) => {
                    const message =
                        event.error.message || "An unknown map error occurred.";
                    console.error("[map] Mapbox error:", message);
                    setError(message);
                }}
            >
                <NavigationControl position="top-right" />
                <ScaleControl unit="metric" />
                <Source
                    id="photos"
                    type="vector"
                    tiles={tiles}
                    maxzoom={POINT_ZOOM}
                >
                    <Layer {...clusters} />
                    <Layer {...clusterLabels} />
                    <Layer {...points} />
                </Source>
            </Map>
            {selectedPhotoId && (
                <PhotoDetailsDialog
                    photoId={selectedPhotoId}
                    position={selectedIndex}
                    count={selectedPhotoIds.length}
                    onPrevious={() =>
                        setSelectedIndex((index) => Math.max(0, index - 1))
                    }
                    onNext={() =>
                        setSelectedIndex((index) =>
                            Math.min(selectedPhotoIds.length - 1, index + 1),
                        )
                    }
                    onClose={() => setSelectedPhotoIds([])}
                />
            )}
            {error && (
                <p
                    role="alert"
                    className="bg-background text-destructive absolute top-4 left-4 max-w-[70%] rounded-lg border p-3 text-sm"
                >
                    {error}
                </p>
            )}
            {!error && overview.count === 0 && (
                <p className="bg-background absolute top-4 left-4 max-w-[70%] rounded-lg border p-3 text-sm">
                    No photographs yet. Use the + button to upload your first
                    one.
                </p>
            )}
        </div>
    );
}
