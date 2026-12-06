import { Suspense } from "react";
import { PhotoWorkspace } from "@/components/photos/photo-workspace";
import { getPhotoOverview } from "@/lib/photos/tiles";
import { requireSession } from "@/lib/auth/session";

async function HomeContent() {
    await requireSession();
    const overview = await getPhotoOverview();
    return (
        <main aria-label="Photograph map" className="relative min-h-0 flex-1">
            <PhotoWorkspace overview={overview} />
        </main>
    );
}

export default function Home() {
    return (
        <Suspense fallback={null}>
            <HomeContent />
        </Suspense>
    );
}
