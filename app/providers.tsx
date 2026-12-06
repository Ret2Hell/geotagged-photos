"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import type { ReactNode } from "react";

let browserQueryClient: QueryClient | undefined;

function getQueryClient() {
    // A fresh client per server render; one shared client in the browser.
    if (typeof window === "undefined") return new QueryClient();
    browserQueryClient ??= new QueryClient();
    return browserQueryClient;
}

export function Providers({ children }: { children: ReactNode }) {
    return (
        <QueryClientProvider client={getQueryClient()}>
            {children}
            {/* Left out of production builds by the package itself. */}
            <ReactQueryDevtools buttonPosition="bottom-left" />
        </QueryClientProvider>
    );
}
