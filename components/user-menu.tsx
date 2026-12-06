"use client";

import { SignOutButton } from "@/components/auth/sign-out-button";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { UserAvatar } from "@/components/user-avatar";

export function UserMenu({ name, email }: { name: string; email: string }) {
    const label = name || email;
    return (
        <Popover>
            <PopoverTrigger
                aria-label={`Account: ${label}`}
                className="hover:bg-muted aria-expanded:bg-muted flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            >
                <UserAvatar name={label} />
                <span className="hidden max-w-36 truncate sm:inline">
                    {label}
                </span>
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={8} className="w-64">
                <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar name={label} className="size-10 text-sm" />
                    <div className="min-w-0">
                        <p className="truncate font-medium">{label}</p>
                        {name && (
                            <p className="text-muted-foreground truncate text-xs">
                                {email}
                            </p>
                        )}
                    </div>
                </div>
                <SignOutButton />
            </PopoverContent>
        </Popover>
    );
}
