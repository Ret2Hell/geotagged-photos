import "server-only";

import { auth } from "./server.ts";

type RouteUser = { userId: string; response?: never } | { response: Response };

// Shared checks for API routes: same-origin for writes, then a fresh session lookup.
export async function getRouteUser(
    request: Request,
    { requireSameOrigin }: { requireSameOrigin: boolean },
): Promise<RouteUser> {
    if (
        requireSameOrigin &&
        request.headers.get("origin") !== new URL(request.url).origin
    ) {
        return {
            response: Response.json(
                { error: "Request origin is not allowed." },
                { status: 403 },
            ),
        };
    }
    const { data: session, error } = await auth.getSession({
        query: { disableCookieCache: "true" },
    });
    if (error) {
        return {
            response: Response.json(
                { error: "Unable to verify your session. Please try again." },
                { status: 503 },
            ),
        };
    }
    if (!session?.user) {
        return {
            response: Response.json(
                { error: "Sign in to upload a photograph." },
                { status: 401 },
            ),
        };
    }
    return { userId: session.user.id };
}
