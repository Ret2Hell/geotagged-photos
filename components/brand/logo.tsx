import Link from "next/link";
import { cn } from "cn";

// The wordmark, linking home.
export function Logo({ className }: { className?: string }) {
    return (
        <Link
            href="/"
            className={cn(
                "rounded-sm text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2",
                className,
            )}
        >
            Hylight<span className="text-primary">.</span>
        </Link>
    );
}
