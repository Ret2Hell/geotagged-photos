import { auth } from "@/lib/auth/server";

// Neon Auth's proxy keeps the signed session cookie cache fresh: it checks the
// cached session locally and renews it when it expires, so session reads in
// pages and routes rarely need a network call to Neon Auth. Pages without a
// session redirect to sign-in; API routes are public here because they check
// the session themselves and answer with JSON errors (the cron job has none).
export default auth.middleware({
    loginUrl: "/auth/sign-in",
    publicRoutes: ["/api"],
});

export const config = {
    matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
