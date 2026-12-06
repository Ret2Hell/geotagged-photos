export const POINT_ZOOM = 15;
export const TILE_SIZE = 512;

export const CLUSTER_BADGES = [
    { id: "photo-cluster-sm", size: 34, minCount: 2 },
    { id: "photo-cluster-md", size: 42, minCount: 100 },
    { id: "photo-cluster-lg", size: 52, minCount: 1000 },
] as const;

export function clusterBadgeSize(count: number) {
    return (
        CLUSTER_BADGES.findLast((badge) => count >= badge.minCount) ??
        CLUSTER_BADGES[0]
    ).size;
}
