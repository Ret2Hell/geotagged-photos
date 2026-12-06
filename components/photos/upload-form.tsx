"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readPhoto, type SelectedPhoto } from "@/lib/photos/read-photo";
import { uploadPhoto, type UploadProgress } from "@/lib/photos/upload-photo";

export function UploadForm({
    onUploaded,
}: {
    onUploaded: (photoId: string) => void;
}) {
    const [photo, setPhoto] = useState<SelectedPhoto | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [reading, setReading] = useState(false);
    const [progress, setProgress] = useState<UploadProgress | null>(null);
    const [error, setError] = useState("");
    const upload = useRef<AbortController | null>(null);
    const progressId = useId();
    const busy = reading || progress !== null;

    // Free each preview when it's replaced, and stop an unfinished upload on close.
    useEffect(
        () => () => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        },
        [previewUrl],
    );
    useEffect(() => () => upload.current?.abort(), []);

    async function selectPhoto(file: File | undefined) {
        setPhoto(null);
        setPreviewUrl(null);
        setError("");
        if (!file) return;
        setReading(true);
        try {
            const selected = await readPhoto(file);
            setPhoto(selected);
            setPreviewUrl(URL.createObjectURL(selected.file));
        } catch (failure) {
            setError(
                failure instanceof Error
                    ? failure.message
                    : "The photograph could not be read.",
            );
        } finally {
            setReading(false);
        }
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!photo || busy) return;
        const form = event.currentTarget;
        const controller = new AbortController();
        upload.current = controller;
        setError("");
        setProgress({ phase: "uploading", loaded: 0, total: photo.file.size });
        try {
            const id = await uploadPhoto(photo, {
                signal: controller.signal,
                onProgress: setProgress,
            });
            form.reset();
            setPhoto(null);
            setPreviewUrl(null);
            onUploaded(id);
        } catch (failure) {
            if (!controller.signal.aborted) {
                setError(
                    failure instanceof Error
                        ? failure.message
                        : "The photograph could not be uploaded.",
                );
            }
        } finally {
            upload.current = null;
            setProgress(null);
        }
    }

    const percent =
        progress?.phase === "uploading" && progress.total
            ? Math.round((progress.loaded / progress.total) * 100)
            : 0;

    return (
        <form
            onSubmit={(event) => {
                void submit(event);
            }}
            aria-label="Upload a photograph"
            className="space-y-5"
        >
            <div className="space-y-2">
                <label htmlFor="photo-file" className="text-sm font-medium">
                    Photograph
                </label>
                <Input
                    id="photo-file"
                    name="file"
                    type="file"
                    accept="image/jpeg,.jpg,.jpeg"
                    disabled={busy}
                    required
                    aria-describedby="photo-help"
                    className="h-auto py-2"
                    onChange={(event) => {
                        void selectPhoto(event.target.files?.[0]);
                    }}
                />
            </div>
            {reading && (
                <output className="text-muted-foreground block text-sm">
                    Reading GPS metadata…
                </output>
            )}
            {photo && previewUrl && (
                <div className="space-y-4">
                    {/* A local blob preview: nothing for next/image to optimize. */}
                    <div className="bg-muted relative h-72 w-full overflow-hidden rounded-lg">
                        <Image
                            src={previewUrl}
                            alt="Preview of the selected photograph"
                            fill
                            unoptimized
                            className="object-contain"
                        />
                    </div>
                    <dl className="grid gap-3 text-sm sm:grid-cols-2">
                        <div>
                            <dt className="text-muted-foreground">
                                GPS coordinates
                            </dt>
                            <dd className="font-mono text-xs">
                                {photo.latitude.toFixed(5)},{" "}
                                {photo.longitude.toFixed(5)}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-muted-foreground">File size</dt>
                            <dd>
                                {(photo.file.size / 1024 / 1024).toFixed(1)} MB
                            </dd>
                        </div>
                    </dl>
                </div>
            )}
            {progress && (
                <div className="space-y-2">
                    <label
                        htmlFor={progressId}
                        className="text-muted-foreground block text-sm"
                    >
                        {progress.phase === "uploading"
                            ? `Uploading… ${percent}%`
                            : "Processing the photograph…"}
                    </label>
                    {progress.phase === "uploading" ? (
                        <progress
                            id={progressId}
                            value={progress.loaded}
                            max={progress.total}
                            className="accent-primary w-full"
                        />
                    ) : (
                        <progress
                            id={progressId}
                            className="accent-primary w-full"
                        />
                    )}
                </div>
            )}
            {error && (
                <p role="alert" className="text-destructive text-sm">
                    {error}
                </p>
            )}
            <div className="flex gap-2">
                <Button type="submit" disabled={!photo || busy}>
                    {progress ? "Uploading…" : "Upload photo"}
                </Button>
                {progress?.phase === "uploading" && (
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => upload.current?.abort()}
                    >
                        Cancel
                    </Button>
                )}
            </div>
        </form>
    );
}
