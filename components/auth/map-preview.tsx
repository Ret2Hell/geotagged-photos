import { env } from "@/lib/env";

// A still of the app's map beside the sign-in form: a Mapbox static image in
// the same style as the live map, with clusters drawn where they would be.

const STYLE = "mapbox/standard";
const CENTER: [number, number] = [9.5, 48.6];
const ZOOM = 4.2;
// Logical pixels; the image is requested at @2x. 1280 is the API's maximum.
const SIZE = 1280;

// [longitude, latitude, photos]
const CLUSTERS: [number, number, number][] = [
    [-0.13, 51.51, 1400],
    [2.35, 48.86, 2800],
    [6.77, 48.87, 12_000],
    [13.4, 52.52, 1400],
    [12.5, 41.9, 1400],
    [-3.7, 40.42, 2700],
    [4.9, 52.37, 230],
    [18.07, 59.33, 128],
    [16.37, 48.21, 46],
    [9.19, 45.46, 12],
    [21.01, 52.23, 7],
];

// Web Mercator, as a percentage of the square image (Mapbox tiles are 512 px).
function position(longitude: number, latitude: number) {
    const world = 512 * 2 ** ZOOM;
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
            {/* A square that covers the panel, so markers stay on their cities. */}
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
                {CLUSTERS.map(([longitude, latitude, count]) => {
                    // The live map's badge sizes (components/map/photo-layers.ts).
                    const size = count >= 1000 ? 52 : count >= 100 ? 42 : 34;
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
                            {abbreviate(count)}
                        </span>
                    );
                })}
            </div>
            {/* The headline sits on the map itself, over a soft white fade. */}
            <div className="absolute inset-x-0 bottom-0 h-72 bg-linear-to-t from-white via-white/80 to-transparent" />
            <p className="absolute right-10 bottom-10 left-10 max-w-md text-4xl leading-[1.1] font-semibold tracking-tight text-balance">
                Every photograph has a{" "}
                <span className="text-primary">place</span>.
            </p>
        </div>
    );
}
