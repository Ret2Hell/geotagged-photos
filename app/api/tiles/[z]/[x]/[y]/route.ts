import { connection } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getRouteUser } from "@/lib/auth/route-session";
import { getPhotoTile } from "@/lib/photos/tiles";
import { POINT_ZOOM } from "@/lib/photos/tile-config";

const coordinate = z.coerce.number().int().min(0);

export async function GET(
    request: Request,
    { params }: { params: Promise<{ z: string; x: string; y: string }> },
) {
    await connection();
    try {
        const user = await getRouteUser(request, {
            access: "read",
            signInMessage: "Sign in to view photographs.",
        });
        if (user.response) return user.response;

        const tile = z
            .object({
                z: coordinate.max(POINT_ZOOM),
                x: coordinate,
                y: coordinate,
            })
            .refine(({ z: zoom, x, y }) => x < 2 ** zoom && y < 2 ** zoom)
            .safeParse(await params);
        if (!tile.success)
            return Response.json({ error: "Tile not found." }, { status: 404 });

        return new Response(await getPhotoTile(tile.data), {
            headers: {
                "Content-Type": "application/vnd.mapbox-vector-tile",
                "Cache-Control": "private, max-age=3600",
            },
        });
    } catch (error) {
        unstable_rethrow(error);
        console.error("[tiles] Tile failed", {
            name: error instanceof Error ? error.name : "UnknownError",
        });
        return Response.json(
            { error: "The map tile could not be loaded." },
            { status: 500 },
        );
    }
}
