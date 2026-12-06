import { cn } from "cn";

// An indeterminate <progress> drawn as a ring; styles live in globals.css.
export function Spinner({
    className,
    label = "Loading",
}: {
    className?: string;
    label?: string;
}) {
    return <progress aria-label={label} className={cn("spinner", className)} />;
}
