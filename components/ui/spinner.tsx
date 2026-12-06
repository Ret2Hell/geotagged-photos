import { cn } from "cn";

export function Spinner({
    className,
    label = "Loading",
}: {
    className?: string;
    label?: string;
}) {
    return <progress aria-label={label} className={cn("spinner", className)} />;
}
