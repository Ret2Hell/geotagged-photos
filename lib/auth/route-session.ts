import "server-only";

import { auth } from "./server.ts";

type RouteUser =
    | { userId: string; userName: string | null; response?: never }
    | { response: Response };

export async function getRouteUser(
    request: Request,
    {
        access,
        signInMessage,
    }: { access: "read" | "write"; signInMessage: string },
): Promise<RouteUser> {
    if (
        access === "write" &&
        request.headers.get("origin") !== new URL(request.url).origin
    ) {
        return {
            response: Response.json(
                { error: "Request origin is not allowed." },
                { status: 403 },
            ),
        };
    }
    const { data: session, error } = await auth.getSession(
        access === "write"
            ? { query: { disableCookieCache: "true" } }
            : undefined,
    );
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
            response: Response.json({ error: signInMessage }, { status: 401 }),
        };
    }
    return { userId: session.user.id, userName: session.user.name || null };
}
