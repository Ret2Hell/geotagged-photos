import { cn } from "cn";
import { initials } from "@/lib/format";

// A round badge with someone's initials; the name itself is shown or read elsewhere.
export function UserAvatar({
    name,
    className,
}: {
    name: string;
    className?: string;
}) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                "bg-primary/12 text-primary inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none",
                className,
            )}
        >
            {initials(name)}
        </span>
    );
}
