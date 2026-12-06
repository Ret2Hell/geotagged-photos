import { MapPreview } from "@/components/auth/map-preview";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="flex flex-col px-6 py-6 sm:px-10">
                <Logo className="self-start" />
                <main className="flex flex-1 items-center justify-center py-12">
                    <div className="w-full max-w-sm space-y-8">{children}</div>
                </main>
            </div>
            <MapPreview />
        </div>
    );
}
