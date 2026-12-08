import type { TelemetrySnapshot } from '../archipelago/TrackerTelemetry';
import type { ExitMapping } from '../logic/Locations';
import { matchPlayerMap } from './locationTracking';
import {
    linkDestination,
    mapLinkBrowseDestination,
    type MapDocument,
} from './pack';

export function buildV2NavigationDiagnostic(
    document: MapDocument,
    exits: Record<string, ExitMapping>,
    telemetry: TelemetrySnapshot,
    visibleMapId: string,
    followEnabled: boolean,
    followPaused: boolean,
    vanillaConnections: Record<string, string>,
) {
    const { pack } = document;
    const match = matchPlayerMap(pack, telemetry.location);
    return {
        version: 2 as const,
        visibleMapId,
        followPlayer: { enabled: followEnabled, paused: followPaused, match },
        pack: {
            id: pack.id,
            name: pack.name,
            version: pack.version,
            draftRevision: document.draftRevision,
            maps: pack.maps.map((map) => ({
                id: map.id,
                name: map.name,
                trackingRules: map.trackingRules ?? [],
                entranceIds: map.entranceIds,
                links: map.markers.flatMap((marker) => {
                    if (marker.kind !== 'link') return [];
                    const arrival = marker.exitId
                        ? exits[marker.exitId]?.entrance?.id
                        : undefined;
                    return [
                        {
                            ...marker,
                            arrivalId: arrival,
                            browseMapId: mapLinkBrowseDestination(
                                marker,
                                pack,
                                vanillaConnections,
                            ),
                            resolvedMapId: linkDestination(
                                marker,
                                pack,
                                arrival,
                            ),
                        },
                    ];
                }),
            })),
        },
    };
}

export type V2NavigationDiagnostic = ReturnType<
    typeof buildV2NavigationDiagnostic
>;
