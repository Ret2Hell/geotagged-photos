import { auth } from "@/lib/auth/server";

// Neon Auth's proxy keeps the signed session cookie cache fresh: it checks the
// cached session locally and renews it when it expires, so session reads in
// pages and routes rarely need a network call to Neon Auth.
export default auth.middleware({
    loginUrl: "/auth/sign-in",
    publicRoutes: ["/api"],
});

export const config = {
    matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
