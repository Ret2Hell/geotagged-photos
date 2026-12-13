"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Map, {
    Layer,
    Marker,
    NavigationControl,
    ScaleControl,
    Source,
    type MapMouseEvent,
    type MapRef,
} from "react-map-gl/mapbox";
import "mapbox-gl/dist/mapbox-gl.css";
import { env } from "@/lib/env";
import { addPhotoImages, clusters, pointShadows, points } from "./photo-layers";
import { PhotoDetailsDialog } from "@/components/photos/photo-details-dialog";
import { POINT_ZOOM } from "@/lib/photos/tile-config";
import { prefetchPhoto } from "@/lib/photos/queries";
import type { LngLatBounds, PhotoOverview } from "@/lib/photos/overview";

declare global {
    interface Window {
        benchmarkMap?: MapRef["getMap"] extends () => infer M ? M : never;
    }
}

const BASEMAP_CONFIG = {
    basemap: {
        theme: "faded",
        lightPreset: "day",
        show3dObjects: false,
        showPointOfInterestLabels: false,
        showTransitLabels: false,
    },
};

const GLOBE_WIDTH_AT_ZOOM_0 = 177;
const GLOBE_SCREEN_SHARE = 0.85;
const MIN_GLOBE_ZOOM = 1.2;

function globeZoom() {
    const side = Math.min(window.innerWidth, window.innerHeight);
    return Math.max(
        MIN_GLOBE_ZOOM,
        Math.log2((GLOBE_SCREEN_SHARE * side) / GLOBE_WIDTH_AT_ZOOM_0),
    );
}

function isWorldwide([west, south, east, north]: LngLatBounds) {
    return east - west > 120 || north - south > 70;
}

export type NewPhoto = { id: string; latitude: number; longitude: number };

export default function MapCanvas({
    overview,
    newPhotos,
}: {
    overview: PhotoOverview;
    newPhotos: NewPhoto[];
}) {
    const mapRef = useRef<MapRef>(null);
    const queryClient = useQueryClient();
    const hoveredPhotoId = useRef<string | null>(null);
    const [error, setError] = useState("");
    const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [hovering, setHovering] = useState(false);
    const [imagesReady, setImagesReady] = useState(false);
    const selectedPhotoId = selectedPhotoIds[selectedIndex];

    const tiles = useMemo(
        () => [
            `${window.location.origin}/api/tiles/{z}/{x}/{y}?v=${encodeURIComponent(overview.tileCacheKey)}`,
        ],
        [overview.tileCacheKey],
    );

    const [initialViewState] = useState(() =>
        overview.bounds && !isWorldwide(overview.bounds)
            ? {
                  bounds: overview.bounds,
                  fitBoundsOptions: {
                      padding: { top: 96, bottom: 112, left: 48, right: 72 },
                      maxZoom: 14,
                  },
              }
            : {
                  longitude: overview.bounds
                      ? (overview.bounds[0] + overview.bounds[2]) / 2
                      : 10,
                  latitude: 25,
                  zoom: globeZoom(),
              },
    );

    useEffect(() => {
        const map = mapRef.current;
        const [first] = newPhotos;
        if (!map || !first) return;
        if (newPhotos.length === 1) {
            map.flyTo({
                center: [first.longitude, first.latitude],
                zoom: POINT_ZOOM,
                duration: 2500,
            });
            return;
        }
        const longitudes = newPhotos.map((photo) => photo.longitude);
        const latitudes = newPhotos.map((photo) => photo.latitude);
        map.fitBounds(
            [
                [Math.min(...longitudes), Math.min(...latitudes)],
                [Math.max(...longitudes), Math.max(...latitudes)],
            ],
            {
                padding: { top: 96, bottom: 112, left: 72, right: 72 },
                maxZoom: POINT_ZOOM,
                duration: 2500,
            },
        );
    }, [newPhotos]);

    const nextPhotoId = selectedPhotoIds[selectedIndex + 1];
    useEffect(() => {
        if (nextPhotoId) void prefetchPhoto(queryClient, nextPhotoId);
    }, [nextPhotoId, queryClient]);

    function setHoverState(photoId: string | null, hover: boolean) {
        if (!photoId) return;
        mapRef.current?.setFeatureState(
            { source: "photos", sourceLayer: "photos", id: photoId },
            { hover },
        );
    }

    function handleMouseMove(event: MapMouseEvent) {
        setHovering(Boolean(event.features?.length));
        const photo = event.features?.find(
            (feature) => feature.layer?.id === "photo-points",
        );
        const id: unknown = photo?.properties?.id;
        const photoId = typeof id === "string" ? id : null;
        if (photoId === hoveredPhotoId.current) return;
        setHoverState(hoveredPhotoId.current, false);
        hoveredPhotoId.current = photoId;
        setHoverState(photoId, true);
        if (photoId) void prefetchPhoto(queryClient, photoId);
    }

    function handleMapClick(event: MapMouseEvent) {
        const cluster = event.features?.find(
            (item) => item.layer?.id === "photo-clusters",
        );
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
                mapStyle="mapbox://styles/mapbox/standard"
                config={BASEMAP_CONFIG}
                initialViewState={initialViewState}
                style={{ width: "100%", height: "100%" }}
                interactiveLayerIds={["photo-clusters", "photo-points"]}
                cursor={hovering ? "pointer" : "grab"}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => {
                    setHovering(false);
                    setHoverState(hoveredPhotoId.current, false);
                    hoveredPhotoId.current = null;
                }}
                onClick={handleMapClick}
                onLoad={(event) => {
                    addPhotoImages(event.target);
                    setImagesReady(true);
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
                {imagesReady && (
                    <Source
                        id="photos"
                        type="vector"
                        tiles={tiles}
                        maxzoom={POINT_ZOOM}
                        promoteId={{ photos: "id" }}
                    >
                        <Layer {...pointShadows} />
                        <Layer {...points} />
                        <Layer {...clusters} />
                    </Source>
                )}
                {newPhotos.map((photo) => (
                    <Marker
                        key={photo.id}
                        longitude={photo.longitude}
                        latitude={photo.latitude}
                        anchor="bottom"
                        onClick={(event) => {
                            event.originalEvent.stopPropagation();
                            setSelectedIndex(0);
                            setSelectedPhotoIds([photo.id]);
                        }}
                    >
                        <button
                            type="button"
                            className="new-photo-marker"
                            aria-label="Open your new photograph"
                        >
                            <span className="new-photo-tag">New</span>
                            <span className="new-photo-dot" />
                        </button>
                    </Marker>
                ))}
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
                    className="bg-background text-destructive ring-foreground/5 absolute top-20 left-1/2 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-2xl px-4 py-3 text-sm shadow-md ring-1"
                >
                    {error}
                </p>
            )}
            {!error && overview.count === 0 && (
                <div className="bg-background/95 ring-foreground/5 absolute top-1/2 left-1/2 w-[calc(100%-2rem)] max-w-sm -translate-1/2 space-y-2 rounded-3xl p-6 text-center shadow-xl ring-1 backdrop-blur-md">
                    <h2 className="text-lg font-semibold tracking-tight">
                        Your map is empty
                    </h2>
                    <p className="text-muted-foreground text-sm">
                        Upload a geotagged photograph and it will appear where
                        it was taken.
                    </p>
                </div>
            )}
        </div>
    );
}
