"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { PhotoPond } from "./photo-pond";

export function UploadDialog({
    onOpen,
    onUploaded,
}: {
    onOpen: () => void;
    onUploaded: (photoId: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const router = useRouter();

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (next) onOpen();
                setOpen(next);
            }}
        >
            <DialogTrigger
                render={
                    <Button
                        size="lg"
                        className="absolute right-4 bottom-10 z-10 size-14 rounded-full px-0 shadow-lg sm:right-6 sm:h-12 sm:w-auto sm:gap-2 sm:px-5 sm:text-base"
                    />
                }
            >
                <HugeiconsIcon
                    icon={Add01Icon}
                    className="size-6 sm:size-5"
                    aria-hidden="true"
                />
                <span className="sr-only sm:not-sr-only">Upload photos</span>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle className="text-lg font-semibold">
                        Upload photographs
                    </DialogTitle>
                </DialogHeader>
                <PhotoPond
                    onUploaded={(photoId) => {
                        router.refresh();
                        onUploaded(photoId);
                    }}
                    onAllUploaded={() => setOpen(false)}
                />
            </DialogContent>
        </Dialog>
    );
}
