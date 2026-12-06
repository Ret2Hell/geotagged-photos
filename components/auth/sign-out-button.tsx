"use client";

import { useActionState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Logout03Icon } from "@hugeicons/core-free-icons";
import { signOut } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import type { AuthFormState } from "@/lib/auth/validation";

const initialState: AuthFormState = {};

export function SignOutButton() {
    const [state, action, pending] = useActionState(signOut, initialState);
    return (
        <form action={action} className="space-y-2">
            <Button
                type="submit"
                variant="outline"
                className="w-full"
                disabled={pending}
            >
                <HugeiconsIcon
                    icon={Logout03Icon}
                    data-icon="inline-start"
                    aria-hidden="true"
                />
                {pending ? "Signing out…" : "Sign out"}
            </Button>
            {state.error && (
                <p role="alert" className="text-destructive text-xs">
                    {state.error}
                </p>
            )}
        </form>
    );
}
