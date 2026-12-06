import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "./server.ts";

export async function requireSession() {
    await connection();
    // Uses the signed session cookie cache that proxy.ts keeps fresh.
    const { data: session, error } = await auth.getSession();
    if (error)
        throw new Error("Unable to verify your session. Please try again.");
    if (!session?.user) redirect("/auth/sign-in");
    return session;
}
