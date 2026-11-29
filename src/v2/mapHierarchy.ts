import type { MapPack, PackMap } from './pack';

export type MapParents = Record<string, string>;
export type MapPlacement =
    | { type: 'inside'; parent?: string }
    | { type: 'before' | 'after'; sibling: string };

function hasAncestor(parents: MapParents, start: string, ancestor: string) {
    const seen = new Set<string>();
    for (let id: string | undefined = start; id && !seen.has(id); ) {
        if (id === ancestor) return true;
        seen.add(id);
        id = Object.hasOwn(parents, id) ? parents[id] : undefined;
    }
    return false;
}

export function inferMapParents(maps: PackMap[]): MapParents {
    const candidates = new Map<string, Set<string>>();
    for (const map of maps) {
        for (const link of map.markers) {
            if (
                link.kind !== 'link' ||
                link.navigation !== 'child' ||
                !link.targetMapId ||
                link.targetMapId === map.id ||
                link.targetMapId === maps[0].id
            )
                continue;
            const sources = candidates.get(link.targetMapId) ?? new Set();
            sources.add(map.id);
            candidates.set(link.targetMapId, sources);
        }
    }
    const unambiguous = Object.fromEntries(
        [...candidates].flatMap(([id, sources]) =>
            sources.size === 1 ? [[id, [...sources][0]]] : [],
        ),
    );
    return Object.fromEntries(
        Object.entries(unambiguous).filter(
            ([id, parent]) => !hasAncestor(unambiguous, parent, id),
        ),
    );
}

export const mapParents = (pack: MapPack): MapParents =>
    pack.mapParents ?? inferMapParents(pack.maps);

export function canSetMapParent(
    maps: PackMap[],
    parents: MapParents,
    id: string,
    parent?: string,
) {
    return (
        id !== maps[0].id &&
        maps.some((map) => map.id === id) &&
        (parent === undefined ||
            (maps.some((map) => map.id === parent) &&
                !hasAncestor(parents, parent, id)))
    );
}

export function setMapParent(pack: MapPack, id: string, parent?: string) {
    const parents = { ...mapParents(pack) };
    if (!canSetMapParent(pack.maps, parents, id, parent))
        throw new Error(
            'A map cannot be moved into itself or its descendants.',
        );
    if (parent !== undefined)
        return { ...pack, mapParents: { ...parents, [id]: parent } };
    delete parents[id];
    return { ...pack, mapParents: parents };
}

function placementParent(parents: MapParents, placement: MapPlacement) {
    if (placement.type === 'inside') return placement.parent;
    return Object.hasOwn(parents, placement.sibling)
        ? parents[placement.sibling]
        : undefined;
}

export function canPlaceMap(
    maps: PackMap[],
    parents: MapParents,
    id: string,
    placement: MapPlacement,
) {
    if (
        placement.type !== 'inside' &&
        (placement.sibling === id ||
            placement.sibling === maps[0].id ||
            !maps.some((map) => map.id === placement.sibling))
    )
        return false;
    return canSetMapParent(
        maps,
        parents,
        id,
        placementParent(parents, placement),
    );
}

export function placeMap(
    pack: MapPack,
    id: string,
    placement: MapPlacement,
): MapPack {
    const parents = mapParents(pack);
    if (!canPlaceMap(pack.maps, parents, id, placement)) return pack;
    const parent = placementParent(parents, placement);
    const current = Object.hasOwn(parents, id) ? parents[id] : undefined;
    const next = parent === current ? pack : setMapParent(pack, id, parent);
    if (placement.type === 'inside') return next;

    // Store presentation order separately from lookups that iterate pack.maps.
    const currentOrder = [...orderedMaps(pack.maps, pack.mapOrder).keys()];
    const order = currentOrder.filter((entry) => entry !== id);
    const siblingIndex = order.indexOf(placement.sibling);
    order.splice(siblingIndex + (placement.type === 'after' ? 1 : 0), 0, id);
    return order.every((entry, index) => entry === currentOrder[index])
        ? next
        : { ...next, mapOrder: order };
}

export function parentsAfterDeletion(pack: MapPack, id: string): MapParents {
    const parents = mapParents(pack);
    const formerParent = Object.hasOwn(parents, id) ? parents[id] : undefined;
    return Object.fromEntries(
        Object.entries(parents).flatMap(([child, parent]) =>
            child === id
                ? []
                : parent !== id
                  ? [[child, parent]]
                  : formerParent
                    ? [[child, formerParent]]
                    : [],
        ),
    );
}

function orderedMaps(maps: PackMap[], order?: string[]) {
    const byId = new Map(maps.map((map) => [map.id, map]));
    const sorted = new Map<string, PackMap>();
    for (const id of order ?? []) {
        const map = byId.get(id);
        if (map) sorted.set(id, map);
    }
    for (const map of maps) sorted.set(map.id, map);
    return sorted;
}

export function mapsByParent(
    maps: PackMap[],
    parents: MapParents,
    order?: string[],
) {
    const branches = new Map<string | undefined, PackMap[]>();
    for (const map of order ? orderedMaps(maps, order).values() : maps) {
        const parent = Object.hasOwn(parents, map.id)
            ? parents[map.id]
            : undefined;
        const children = branches.get(parent) ?? [];
        children.push(map);
        branches.set(parent, children);
    }
    return branches;
}
