import { useCallback, useEffect, useRef, useState } from 'react';
import type { MapDocument } from './pack';
import { parsePack, upgradeLegacyHoverTitles } from './pack';

const imageRevisions = new WeakMap<MapDocument['images'], string>();
const imageKey = (path: string) => `current-image:${path}`;
const imageKeyRange = () => IDBKeyRange.bound(imageKey(''), imageKey('\uffff'));

function database(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('sshd-v2-map-packs', 1);
        request.onupgradeneeded = () =>
            request.result.createObjectStore('drafts');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
            reject(new Error('Cannot open the local map-pack database.'));
    });
}

async function snapshotImages(images: MapDocument['images']) {
    const entries = Object.entries(images);
    const assets: Record<string, Blob | string> = {};
    let next = 0;
    await Promise.all(
        Array.from({ length: Math.min(6, entries.length) }, async () => {
            while (next < entries.length) {
                const [path, url] = entries[next++];
                if (url.startsWith('data:image/')) {
                    assets[path] = url;
                } else {
                    const source = new URL(url, window.location.href);
                    if (source.origin !== window.location.origin)
                        throw new Error('Remote image URLs are not allowed.');
                    const response = await fetch(source);
                    if (!response.ok)
                        throw new Error(`Cannot save map image: ${path}`);
                    assets[path] = await response.blob();
                }
            }
        }),
    );
    return assets;
}

export async function saveDocument(document: MapDocument): Promise<void> {
    const db = await database();
    try {
        const { images, ...metadata } = document;
        const revision =
            imageRevisions.get(images) ?? window.crypto.randomUUID();
        const currentRevision = await new Promise<unknown>(
            (resolve, reject) => {
                const request = db
                    .transaction('drafts')
                    .objectStore('drafts')
                    .get('current-image-revision');
                request.onsuccess = () => resolve(request.result);
                request.onerror = () =>
                    reject(new Error('Cannot read the local image revision.'));
            },
        );
        // Edited packs need their own copy so a site update cannot remove their images.
        const assets =
            currentRevision === revision
                ? undefined
                : await snapshotImages(images);
        await new Promise<void>((resolve, reject) => {
            const transaction = db.transaction('drafts', 'readwrite');
            const store = transaction.objectStore('drafts');
            const request = store.get('current-image-revision');
            request.onsuccess = () => {
                // Keep metadata and assets in one transaction, but don't clone unchanged images.
                if (request.result !== revision) {
                    if (!assets) {
                        transaction.abort();
                        reject(
                            new Error(
                                'Map images changed in another tab. Export a ZIP backup.',
                            ),
                        );
                        return;
                    }
                    // Individual images keep each structured-clone record within browser limits.
                    store.delete(imageKeyRange());
                    for (const [path, image] of Object.entries(assets))
                        store.put(image, imageKey(path));
                    store.put(Object.keys(images), 'current-images');
                    store.put(revision, 'current-image-revision');
                }
                store.put(metadata, 'current');
            };
            transaction.oncomplete = () => resolve();
            transaction.onerror = () =>
                reject(new Error('Local save failed. Export a ZIP backup.'));
            transaction.onabort = () =>
                reject(
                    new Error(
                        'Local save was interrupted. Export a ZIP backup.',
                    ),
                );
        });
        imageRevisions.set(images, revision);
    } finally {
        db.close();
    }
}

export async function loadDocument(): Promise<MapDocument | undefined> {
    const db = await database();
    try {
        return await new Promise<MapDocument | undefined>((resolve, reject) => {
            const store = db.transaction('drafts').objectStore('drafts');
            const assetRequest = store.get('current-images');
            const revisionRequest = store.get('current-image-revision');
            const request = store.get('current');
            const restore = async () => {
                try {
                    const value: unknown = request.result;
                    if (value === undefined) return resolve(undefined);
                    const legacy =
                        value && typeof value === 'object' && 'images' in value;
                    let images: unknown = legacy
                        ? value.images
                        : assetRequest.result;
                    if (!legacy && Array.isArray(images)) {
                        const records = images.map((path: unknown) => {
                            if (typeof path !== 'string')
                                throw new Error('Invalid local image path.');
                            return new Promise<[string, unknown]>(
                                (resolve, reject) => {
                                    const asset = store.get(imageKey(path));
                                    asset.onsuccess = () =>
                                        resolve([path, asset.result]);
                                    asset.onerror = () =>
                                        reject(
                                            new Error(
                                                'Cannot read a local map image.',
                                            ),
                                        );
                                },
                            );
                        });
                        images = Object.fromEntries(await Promise.all(records));
                    }
                    if (
                        !value ||
                        typeof value !== 'object' ||
                        !('pack' in value) ||
                        !images ||
                        typeof images !== 'object' ||
                        !Object.values(images).every(
                            (entry: unknown) =>
                                typeof entry === 'string' ||
                                entry instanceof Blob,
                        )
                    )
                        throw new Error('Invalid local pack draft.');
                    const parsed = parsePack(value.pack);
                    const pack = upgradeLegacyHoverTitles(parsed);
                    const assets = Object.fromEntries(
                        Object.entries(
                            images as Record<string, string | Blob>,
                        ).map(([path, image]) => [
                            path,
                            typeof image === 'string'
                                ? image
                                : URL.createObjectURL(image),
                        ]),
                    );
                    if (!legacy && typeof revisionRequest.result === 'string')
                        imageRevisions.set(assets, revisionRequest.result);
                    resolve({
                        pack,
                        images: assets,
                        ...(pack !== parsed
                            ? { draftRevision: window.crypto.randomUUID() }
                            : 'draftRevision' in value &&
                                typeof value.draftRevision === 'string'
                              ? { draftRevision: value.draftRevision }
                              : {}),
                    });
                } catch {
                    reject(
                        new Error(
                            'Cannot restore the local draft. Import a ZIP backup or use the demo pack.',
                        ),
                    );
                }
            };
            request.onsuccess = () => {
                void restore();
            };
            request.onerror = () =>
                reject(new Error('Cannot read the local pack draft.'));
        });
    } finally {
        db.close();
    }
}

export function useMapDocument(
    initial: MapDocument,
    loadedDraft: boolean,
    draftError?: string,
) {
    const [document, setDocument] = useState(() => ({
        ...initial,
        draftRevision: initial.draftRevision ?? window.crypto.randomUUID(),
    }));
    const [exportedRevision, setExportedRevision] = useState<string>();
    const [saveState, setSaveState] = useState(
        draftError ?? (loadedDraft ? 'Saved locally' : 'Default pack'),
    );
    const [history, setHistory] = useState<MapDocument[]>([]);
    const [future, setFuture] = useState<MapDocument[]>([]);
    const saveQueue = useRef(Promise.resolve());
    const didEdit = useRef(false);
    const latestDocument = useRef(document);
    latestDocument.current = document;
    useEffect(() => {
        let active = true;
        setExportedRevision(undefined);
        database()
            .then((db) => {
                const request = db
                    .transaction('drafts')
                    .objectStore('drafts')
                    .get(`exported:${document.pack.id}`);
                request.onsuccess = () => {
                    const value: unknown = request.result;
                    if (active && typeof value === 'string')
                        setExportedRevision(value);
                    db.close();
                };
                request.onerror = () => db.close();
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [document.pack.id]);
    const markExported = async (snapshot: MapDocument) => {
        const db = await database();
        try {
            await new Promise<void>((resolve, reject) => {
                const transaction = db.transaction('drafts', 'readwrite');
                transaction
                    .objectStore('drafts')
                    .put(
                        snapshot.draftRevision,
                        `exported:${snapshot.pack.id}`,
                    );
                transaction.oncomplete = () => resolve();
                transaction.onerror = () =>
                    reject(new Error('Cannot save export status.'));
            });
            if (latestDocument.current.pack.id === snapshot.pack.id)
                setExportedRevision(snapshot.draftRevision);
        } finally {
            db.close();
        }
    };
    useEffect(() => {
        if (!didEdit.current) return;
        const timer = setTimeout(() => {
            setSaveState('Saving…');
            // Serialize writes so an older edit cannot overwrite a newer draft.
            saveQueue.current = saveQueue.current
                .catch(() => {})
                .then(() => saveDocument(document));
            saveQueue.current
                .then(() => {
                    if (latestDocument.current === document)
                        setSaveState('Saved locally');
                })
                .catch((error: unknown) => setSaveState(String(error)));
        }, 250);
        return () => clearTimeout(timer);
    }, [document]);
    const update = useCallback(
        (next: MapDocument) => {
            didEdit.current = true;
            const stamped = {
                ...next,
                draftRevision: window.crypto.randomUUID(),
            };
            setSaveState('Unsaved changes');
            setHistory((past) => [...past.slice(-29), document]);
            setFuture([]);
            setDocument(stamped);
            return stamped;
        },
        [document],
    );
    const undo = () => {
        const previous = history.at(-1);
        if (!previous) return;
        setSaveState('Unsaved changes');
        setFuture((items) => [document, ...items]);
        setHistory(history.slice(0, -1));
        setDocument({
            ...previous,
            draftRevision: previous.draftRevision ?? window.crypto.randomUUID(),
        });
    };
    const redo = () => {
        const next = future[0];
        if (!next) return;
        setSaveState('Unsaved changes');
        setHistory((items) => [...items, document]);
        setFuture(future.slice(1));
        setDocument({
            ...next,
            draftRevision: next.draftRevision ?? window.crypto.randomUUID(),
        });
    };
    useEffect(() => {
        if (!didEdit.current || saveState === 'Saved locally') return;
        const beforeUnload = (event: BeforeUnloadEvent) =>
            event.preventDefault();
        window.addEventListener('beforeunload', beforeUnload);
        return () => window.removeEventListener('beforeunload', beforeUnload);
    }, [saveState]);
    return {
        document,
        update,
        undo,
        redo,
        canUndo: history.length > 0,
        canRedo: future.length > 0,
        saveState,
        markExported,
        isExported: Boolean(
            document.draftRevision &&
                document.draftRevision === exportedRevision,
        ),
    };
}
