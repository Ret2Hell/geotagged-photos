"use client";

import type { Extension, FilePondElement, FilePondEntry } from "filepond";
import { useEffect, useRef, useState } from "react";
import { MAX_UPLOAD_MEGABYTES } from "@/lib/photos/read-photo";

type ExtensionList = (Extension | [Extension, Record<string, unknown>])[];
type PondSetup = {
    extensions: ExtensionList;
    locale: FilePondElement["locale"];
};

// Drag-and-drop uploader: each valid photo uploads on its own as soon as it's added.
export function PhotoPond({
    onUploaded,
    onAllUploaded,
}: {
    onUploaded: (photoId: string) => void;
    onAllUploaded: () => void;
}) {
    const [setup, setSetup] = useState<PondSetup | null>(null);
    const callbacks = useRef({ onUploaded, onAllUploaded });
    useEffect(() => {
        callbacks.current = { onUploaded, onAllUploaded };
    });

    // <file-pond> touches browser APIs, so it's loaded and registered on the client only.
    useEffect(() => {
        let active = true;
        void (async () => {
            const {
                registerFilePond,
                photoLocale,
                PhotoUploadStore,
                GpsValidator,
            } = await import("@/lib/photos/filepond");
            registerFilePond();
            if (!active) return;
            setSetup({
                locale: photoLocale,
                extensions: [
                    [
                        PhotoUploadStore,
                        {
                            onStored: (photoId: string) =>
                                callbacks.current.onUploaded(photoId),
                        },
                    ],
                    GpsValidator,
                ],
            });
        })();
        return () => {
            active = false;
        };
    }, []);

    if (!setup) {
        return (
            <output className="text-muted-foreground flex min-h-64 items-center justify-center text-sm">
                Loading uploader…
            </output>
        );
    }

    return (
        <file-pond
            extensions={setup.extensions}
            locale={setup.locale}
            // No slotted <input type="file">: FilePond copies its attributes and
            // would switch to single-file mode.
            multiple
            accept="image/jpeg"
            noAttribution
            maxSize={`${MAX_UPLOAD_MEGABYTES}MB`}
            onentrieschange={(event) => {
                // Close once every photo has uploaded; failed ones keep it open.
                const entries: FilePondEntry[] = event.detail;
                if (
                    entries.length > 0 &&
                    entries.every((entry) => entry.state.value)
                ) {
                    callbacks.current.onAllUploaded();
                }
            }}
        />
    );
}
