import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { PhotoWorkspace } from "@/components/photos/photo-workspace";
import { getPhotoOverview } from "@/lib/photos/overview";
import { requireSession } from "@/lib/auth/session";

async function HomeContent() {
    await requireSession();
    const overview = await getPhotoOverview();
    return (
        <>
            <SiteHeader />
            <main aria-label="Photograph map" className="relative h-dvh">
                <PhotoWorkspace overview={overview} />
            </main>
        </>
    );
}

export default function Home() {
    return (
        <Suspense fallback={null}>
            <HomeContent />
        </Suspense>
    );
}
