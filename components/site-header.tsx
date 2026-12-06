import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";
import { auth } from "@/lib/auth/server";

async function SessionActions() {
    await connection();
    // Uses the signed session cookie cache that proxy.ts keeps fresh.
    const result = await auth.getSession().catch((error: unknown) => {
        unstable_rethrow(error);
        return null;
    });

    if (!result || result.error) {
        return (
            <output className="text-muted-foreground px-3 text-sm">
                Sign-in temporarily unavailable
            </output>
        );
    }
    const user = result.data?.user;
    if (!user) return null;
    return <UserMenu name={user.name} email={user.email} />;
}

const pill =
    "bg-background/90 pointer-events-auto rounded-full shadow-md ring-1 ring-foreground/5 backdrop-blur-md";

// Floats over the full-screen map, so the map keeps the whole viewport.
export function SiteHeader() {
    return (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 p-3 sm:p-4">
            <nav
                aria-label="Account"
                className="flex items-center justify-end gap-3"
            >
                <Suspense fallback={null}>
                    <div className={`${pill} p-1 empty:hidden`}>
                        <SessionActions />
                    </div>
                </Suspense>
            </nav>
        </header>
    );
}
