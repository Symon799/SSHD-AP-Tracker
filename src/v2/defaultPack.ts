import { applyDefaultMapHierarchy } from './defaultPackHierarchy';
import { applyDefaultTrackingRules } from './defaultPackTracking';
import {
    assetPath,
    parsePack,
    upgradeLegacyHoverTitles,
    type MapDocument,
} from './pack';

async function fetchDefaultDocument(): Promise<MapDocument> {
    const base = new URL(
        `${import.meta.env.BASE_URL.replace(/\/$/, '')}/`,
        window.location.origin,
    );
    const url = new URL('v2-pack/pack.json', base);
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Cannot load the default map pack.');
    const manifest = (await response.json()) as {
        pack?: unknown;
        images?: Record<string, unknown>;
    };
    const parsed = upgradeLegacyHoverTitles(parsePack(manifest.pack));
    const images: Record<string, string> = {};
    for (const { image } of parsed.maps) {
        const path = manifest.images?.[image];
        if (typeof path !== 'string' || !assetPath(path))
            throw new Error(`Missing default map image: ${image}`);
        images[image] = new URL(path, url).href;
    }
    return {
        pack: parsePack(
            applyDefaultTrackingRules(applyDefaultMapHierarchy(parsed)),
        ),
        images,
    };
}

let pendingDefault: Promise<MapDocument> | undefined;

export function loadDefaultDocument(): Promise<MapDocument> {
    return (pendingDefault ??= fetchDefaultDocument().catch(
        (error: unknown) => {
            pendingDefault = undefined;
            throw error;
        },
    ));
}
