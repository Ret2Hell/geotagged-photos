// Browser-only: registers <file-pond> with this app's upload store and GPS validator.
import {
    createStoreExtension,
    createValidatorExtension,
    defineFilePond,
    type FilePondEntry,
} from "filepond";
import { locale } from "filepond/locales/en-gb.js";
import { MAX_UPLOAD_MEGABYTES, readCoordinates } from "./read-photo";
import { uploadPhoto } from "./upload-photo";

const noop = () => undefined;

type Coordinates = NonNullable<Awaited<ReturnType<typeof readCoordinates>>>;

// The validator already read each file's GPS, so the store reuses it.
const coordinatesByFile = new WeakMap<File, Coordinates>();

const fileOf = (entry: FilePondEntry) =>
    "file" in entry && entry.file instanceof File ? entry.file : null;

// FilePond shows a failed store as `storeError`, filled with `{{error}}`;
// printing just the message keeps the server's explanation readable.
class UploadError extends Error {
    override toString() {
        return this.message;
    }
}

export const GpsValidator = createValidatorExtension({
    name: "GpsValidator",
    props: {},
    factory: () => ({
        canValidateEntry: (entry) => fileOf(entry) !== null,
        validateEntry: async (entry) => {
            const file = fileOf(entry);
            const coordinates = file ? await readCoordinates(file) : null;
            if (!file || !coordinates)
                return { code: "VALIDATION_GPS_MISSING" };
            coordinatesByFile.set(file, coordinates);
            return null;
        },
    }),
});

export const PhotoUploadStore = createStoreExtension<{
    onStored: (photoId: string) => void;
}>({
    name: "PhotoUploadStore",
    // Upload as soon as an entry passes validation, two at a time.
    props: { onStored: noop, shouldStore: () => true, parallel: 2 },
    factory: ({ didSetProps }) => {
        let onStored: (photoId: string) => void = noop;
        didSetProps((props) => {
            onStored = props.onStored;
        });
        return {
            storeEntry: async (entry, { onprogress, signal }) => {
                const file = fileOf(entry);
                const coordinates = file
                    ? (coordinatesByFile.get(file) ??
                      (await readCoordinates(file)))
                    : null;
                if (!file || !coordinates) {
                    throw new UploadError(
                        "This photograph has no valid GPS metadata.",
                    );
                }
                try {
                    const photoId = await uploadPhoto(
                        { file, ...coordinates },
                        {
                            signal,
                            onProgress: (progress) => {
                                onprogress(
                                    progress.phase === "uploading"
                                        ? new ProgressEvent("progress", {
                                              lengthComputable: true,
                                              loaded: progress.loaded,
                                              total: progress.total,
                                          })
                                        : // Server-side processing has no measurable progress.
                                          new ProgressEvent("progress", {
                                              lengthComputable: false,
                                          }),
                                );
                            },
                        },
                    );
                    onStored(photoId);
                    return photoId;
                } catch (error) {
                    if (signal.aborted) throw error;
                    throw new UploadError(
                        error instanceof Error
                            ? error.message
                            : "The photograph could not be uploaded.",
                    );
                }
            },
        };
    },
});

// The drop area lives in FilePond's shadow DOM, so it's styled inline.
// FilePond turns `[...]` into its browse button; wrapping the whole label in it
// makes the entire drop area clickable. The inner block spans the full width
// (`--width-px` is set by FilePond) and stops the button's underline.
const dropAreaLabel = [
    "[",
    '<span style="display:inline-block;box-sizing:border-box;',
    "width:calc(var(--width-px, 100%) - 2 * var(--default-padding));",
    'padding:3em 1em;text-decoration:none;line-height:1.5">',
    '<span style="display:inline-flex;align-items:center;justify-content:center;',
    "width:3.5em;height:3.5em;margin-bottom:1em;border-radius:999px;",
    "color:var(--default-accent-color);",
    'background:color-mix(in oklch, var(--default-accent-color) 12%, transparent)">',
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"',
    ' stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
    '<path d="M4 16.5v1A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-1"/>',
    '<path d="M12 15V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/></svg></span>',
    '<span style="display:block;font-size:1.25em;font-weight:600">',
    "Drop photos here</span>",
    '<span style="display:block;margin-top:0.25em;opacity:0.7">or ',
    '<span style="color:var(--default-accent-color);font-weight:500;',
    'text-decoration:underline;text-underline-offset:3px">click to browse</span></span>',
    '<span style="display:block;margin-top:1.25em;font-size:0.875em;opacity:0.5">',
    `Geotagged JPEGs · up to ${MAX_UPLOAD_MEGABYTES} MB each</span>`,
    "</span>]",
].join("");

// Passed as a property on every render: `defineFilePond` only reads its locale
// the first time the element is registered in a page.
export const photoLocale = {
    ...locale,
    storeError: "{{error}}",
    descriptionBrowseDrop: dropAreaLabel,
    validationGpsMissing: "No GPS location found. Choose a geotagged photo.",
};

export function registerFilePond() {
    if (customElements.get("file-pond")) return;
    defineFilePond();
}
