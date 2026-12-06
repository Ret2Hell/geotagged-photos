import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
    return (
        <>
            <div className="space-y-2">
                <h1 className="text-3xl font-semibold tracking-tight">
                    Welcome back
                </h1>
                <p className="text-muted-foreground text-sm">
                    Sign in to explore the map, upload photographs and join the
                    discussion.
                </p>
            </div>
            <AuthForm mode="sign-in" />
        </>
    );
}
