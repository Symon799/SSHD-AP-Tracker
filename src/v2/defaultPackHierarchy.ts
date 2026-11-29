import { mapParents } from './mapHierarchy';
import type { MapPack } from './pack';

// Geographic relationships not expressed by the original child links.
const defaultBranches = {
    'The Sky': ['Bug Heaven', 'Lumpy Pumpkin'],
    Skyloft: ['Sparring Hall', 'Bazaar', 'Waterfall Cave'],
    'Eldin Province': ['Volcano Summit'],
    'Lanayru Province': ['Lanayru Mining Facility', 'Temple of Time'],
    'Lanayru Desert': ["Nayru's Silent Realm"],
    'Lanayru Mining Facility': ['LMF Boss Room', 'Hall of Robots'],
    Shipyard: ['Construction Bay'],
    'Lanayru Sand Sea': ['Pirate Stronghold'],
    'Sandship 1F': ['Sandship B1', 'Sandship B3'],
};

export function applyDefaultMapHierarchy(pack: MapPack): MapPack {
    if (
        pack.mapParents &&
        Object.keys(pack.mapParents).length === pack.maps.length - 1
    )
        return pack;
    const byName = new Map(pack.maps.map((map) => [map.name, map.id]));
    const parents = new Map(Object.entries(mapParents(pack)));
    for (const [name, children] of Object.entries(defaultBranches)) {
        const parent = byName.get(name);
        if (!parent) continue;
        for (const child of children) {
            const id = byName.get(child);
            if (id && (!parents.has(id) || child === 'Volcano Summit'))
                parents.set(id, parent);
        }
    }
    return { ...pack, mapParents: Object.fromEntries(parents) };
}
