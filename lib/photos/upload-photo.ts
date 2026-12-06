import {
    apiErrorSchema,
    createUploadResponseSchema,
    uploadResponseSchema,
} from "./contracts";
import type { SelectedPhoto } from "./read-photo";

export type UploadProgress =
    | { phase: "uploading"; loaded: number; total: number }
    | { phase: "processing" };

// Starts an upload, sends the file straight to storage, then has the server process it.
export async function uploadPhoto(
    photo: SelectedPhoto,
    {
        signal,
        onProgress,
    }: { signal: AbortSignal; onProgress: (progress: UploadProgress) => void },
) {
    const started = await postJson(
        "/api/uploads",
        {
            byteSize: photo.file.size,
            contentType: "image/jpeg",
            latitude: photo.latitude,
            longitude: photo.longitude,
        },
        signal,
    );
    const { id, uploadUrl } = createUploadResponseSchema.parse(started);

    try {
        await putFile(uploadUrl, photo.file, signal, (loaded, total) => {
            onProgress({ phase: "uploading", loaded, total });
        });
        onProgress({ phase: "processing" });
        // Not cancellable: once processing starts, it finishes on the server either way.
        const completed = await postJson(`/api/uploads/${id}/complete`);
        return uploadResponseSchema.parse(completed).id;
    } catch (error) {
        // Remove the stored file and pending record; the daily cleanup catches misses.
        void fetch(`/api/uploads/${id}`, {
            method: "DELETE",
            keepalive: true,
        }).catch(() => undefined);
        throw error;
    }
}

async function postJson(url: string, body?: unknown, signal?: AbortSignal) {
    const response = await fetch(url, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal,
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
        const message = apiErrorSchema.safeParse(result);
        throw new Error(
            message.success
                ? message.data.error
                : "Upload failed. Please try again.",
        );
    }
    return result;
}

// fetch() can't report upload progress, so the storage upload uses XMLHttpRequest.
function putFile(
    url: string,
    file: File,
    signal: AbortSignal,
    onProgress: (loaded: number, total: number) => void,
) {
    return new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
            reject(signal.reason);
            return;
        }
        const request = new XMLHttpRequest();
        const abort = () => request.abort();
        signal.addEventListener("abort", abort, { once: true });
        const settle = (error?: unknown) => {
            signal.removeEventListener("abort", abort);
            if (error === undefined) resolve();
            else reject(error);
        };

        request.upload.addEventListener("progress", (event) => {
            onProgress(
                event.loaded,
                event.lengthComputable ? event.total : file.size,
            );
        });
        request.addEventListener("load", () => {
            settle(
                request.status >= 200 && request.status < 300
                    ? undefined
                    : new Error(
                          "The photograph could not be uploaded. Please try again.",
                      ),
            );
        });
        request.addEventListener("error", () => {
            settle(
                new Error(
                    "The upload was interrupted. Check your connection and try again.",
                ),
            );
        });
        request.addEventListener("abort", () => {
            settle(
                signal.reason ??
                    new DOMException("Upload cancelled.", "AbortError"),
            );
        });

        request.open("PUT", url);
        // Must match the type the URL was signed for.
        request.setRequestHeader("Content-Type", "image/jpeg");
        request.send(file);
    });
}
