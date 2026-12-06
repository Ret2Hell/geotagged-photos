import { env } from "@/lib/env";
import { clusterBadgeSize, TILE_SIZE } from "@/lib/photos/tile-config";

const STYLE = "mapbox/standard";
const CENTER: [number, number] = [9.5, 48.6];
const ZOOM = 4.2;
// Logical pixels; the image is requested at @2x. 1280 is the API's maximum.
const SIZE = 1280;

const CLUSTERS = [
    { longitude: -0.13, latitude: 51.51, photos: 1400 },
    { longitude: 2.35, latitude: 48.86, photos: 2800 },
    { longitude: 6.77, latitude: 48.87, photos: 12_000 },
    { longitude: 13.4, latitude: 52.52, photos: 1400 },
    { longitude: 12.5, latitude: 41.9, photos: 1400 },
    { longitude: -3.7, latitude: 40.42, photos: 2700 },
    { longitude: 4.9, latitude: 52.37, photos: 230 },
    { longitude: 18.07, latitude: 59.33, photos: 128 },
    { longitude: 16.37, latitude: 48.21, photos: 46 },
    { longitude: 9.19, latitude: 45.46, photos: 12 },
    { longitude: 21.01, latitude: 52.23, photos: 7 },
];

function position(longitude: number, latitude: number) {
    const world = TILE_SIZE * 2 ** ZOOM;
    const project = (lng: number, lat: number) => {
        const sin = Math.sin((lat * Math.PI) / 180);
        return [
            ((lng + 180) / 360) * world,
            (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world,
        ];
    };
    const [x = 0, y = 0] = project(longitude, latitude);
    const [cx = 0, cy = 0] = project(...CENTER);
    return {
        left: `${50 + ((x - cx) / SIZE) * 100}%`,
        top: `${50 + ((y - cy) / SIZE) * 100}%`,
    };
}

function abbreviate(count: number) {
    return count >= 1000 ? `${Math.round(count / 100) / 10}k` : String(count);
}

export function MapPreview() {
    const src = `https://api.mapbox.com/styles/v1/${STYLE}/static/${CENTER.join(",")},${ZOOM}/${SIZE}x${SIZE}@2x?attribution=false&logo=false&access_token=${env.NEXT_PUBLIC_MAPBOX_TOKEN}`;

    return (
        <div
            aria-hidden="true"
            className="bg-muted [container-type:size] relative m-3 hidden overflow-hidden rounded-[2rem] lg:block"
        >
            <div className="absolute top-1/2 left-1/2 aspect-square w-[max(100cqw,100cqh)] -translate-1/2">
                {/* oxlint-disable-next-line nextjs/no-img-element -- a static map, nothing to optimise */}
                <img
                    src={src}
                    alt=""
                    width={SIZE}
                    height={SIZE}
                    loading="eager"
                    fetchPriority="high"
                    className="size-full"
                />
                {CLUSTERS.map(({ longitude, latitude, photos }) => {
                    const size = clusterBadgeSize(photos);
                    return (
                        <span
                            key={`${longitude},${latitude}`}
                            className="absolute flex -translate-1/2 items-center justify-center rounded-full border-[2.5px] border-white bg-[#0d9488] text-xs font-bold text-white shadow-[0_1.5px_6px_rgb(4_47_46/0.35)]"
                            style={{
                                ...position(longitude, latitude),
                                width: size,
                                height: size,
                            }}
                        >
                            {abbreviate(photos)}
                        </span>
                    );
                })}
            </div>
            <div className="absolute inset-x-0 bottom-0 h-72 bg-linear-to-t from-white via-white/80 to-transparent" />
            <p className="absolute right-10 bottom-10 left-10 max-w-md text-4xl leading-[1.1] font-semibold tracking-tight text-balance">
                Every photograph has a{" "}
                <span className="text-primary">place</span>.
            </p>
        </div>
    );
}
