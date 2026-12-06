import type { LayerProps, MapRef } from "react-map-gl/mapbox";
import { CLUSTER_BADGES } from "@/lib/photos/tile-config";

// No layer has a slot, so all of them draw above the base map, labels included.

const TEAL = "#0d9488";
const TEAL_DARK = "#115e59";

function drawBadge(size: number) {
    const ratio = 2;
    const shadow = 6;
    const full = (size + shadow * 2) * ratio;
    const canvas = document.createElement("canvas");
    canvas.width = full;
    canvas.height = full;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.scale(ratio, ratio);
    const center = size / 2 + shadow;
    context.shadowColor = "rgb(4 47 46 / 0.35)";
    context.shadowBlur = shadow;
    context.shadowOffsetY = 1.5;
    context.beginPath();
    context.arc(center, center, size / 2, 0, Math.PI * 2);
    context.fillStyle = "#ffffff";
    context.fill();
    context.shadowColor = "transparent";
    context.beginPath();
    context.arc(center, center, size / 2 - 2.5, 0, Math.PI * 2);
    context.fillStyle = TEAL;
    context.fill();
    return {
        image: context.getImageData(0, 0, full, full),
        pixelRatio: ratio,
    };
}

export function addPhotoImages(map: ReturnType<MapRef["getMap"]>) {
    for (const { id, size } of CLUSTER_BADGES) {
        if (map.hasImage(id)) continue;
        const badge = drawBadge(size);
        if (badge)
            map.addImage(id, badge.image, { pixelRatio: badge.pixelRatio });
    }
}

export const clusters: LayerProps = {
    id: "photo-clusters",
    type: "symbol",
    "source-layer": "photos",
    filter: ["has", "point_count"],
    layout: {
        "icon-image": [
            "step",
            ["get", "point_count"],
            CLUSTER_BADGES[0].id,
            CLUSTER_BADGES[1].minCount,
            CLUSTER_BADGES[1].id,
            CLUSTER_BADGES[2].minCount,
            CLUSTER_BADGES[2].id,
        ],
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["DIN Pro Bold", "Arial Unicode MS Bold"],
        "text-size": [
            "step",
            ["get", "point_count"],
            12,
            CLUSTER_BADGES[2].minCount,
            13,
        ],
        "symbol-sort-key": ["get", "point_count"],
        "icon-allow-overlap": true,
        "text-allow-overlap": true,
        // Lie flat on the globe, so badges shrink towards its edge instead
        // of piling up there; numbers stay upright when the map turns.
        "icon-pitch-alignment": "map",
        "icon-rotation-alignment": "viewport",
        "text-pitch-alignment": "map",
        "text-rotation-alignment": "viewport",
    },
    paint: { "text-color": "#ffffff" },
};

const hovered = ["boolean", ["feature-state", "hover"], false];

export const points: LayerProps = {
    id: "photo-points",
    type: "circle",
    "source-layer": "photos",
    filter: ["!", ["has", "point_count"]],
    paint: {
        "circle-color": ["case", hovered, TEAL_DARK, TEAL],
        "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            12,
            ["case", hovered, 8, 5],
            18,
            ["case", hovered, 12, 9],
        ],
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
        "circle-radius-transition": { duration: 150 },
    },
};

export const pointShadows: LayerProps = {
    id: "photo-point-shadows",
    type: "circle",
    "source-layer": "photos",
    filter: ["!", ["has", "point_count"]],
    paint: {
        "circle-color": "#042f2e",
        "circle-opacity": 0.25,
        "circle-blur": 1,
        "circle-translate": [0, 1.5],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 9, 18, 14],
    },
};
