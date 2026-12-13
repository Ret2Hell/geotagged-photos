import Link from "next/link";
import { cn } from "cn";

export function Logo({ className }: { className?: string }) {
    return (
        <Link
            href="/"
            className={cn(
                "rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2",
                className,
            )}
        >
            GeoTagged Photos<span className="text-primary">.</span>
        </Link>
    );
}
