import { describe, expect, it } from 'vitest';
import { mapCheckIds } from './editOperations';
import {
    mapParents,
    parentsAfterDeletion,
    placeMap,
    setMapParent,
} from './mapHierarchy';
import { parsePack, type MapLink, type MapPack } from './pack';

const child = (id: string, targetMapId: string): MapLink => ({
    id,
    targetMapId,
    kind: 'link',
    navigation: 'child',
    label: id,
    x: 0,
    y: 0,
});

function fixture(): MapPack {
    return {
        version: 1,
        id: 'pack',
        name: 'Pack',
        maps: ['root', 'a', 'b', 'c'].map((id) => ({
            id,
            name: id,
            image: 'images/map.png',
            width: 100,
            height: 100,
            entranceIds: [],
            markers: [
                {
                    id: 'check',
                    kind: 'checks',
                    label: id,
                    x: 0,
                    y: 0,
                    checkIds: [id],
                },
            ],
        })),
    };
}

describe('V2 map hierarchy', () => {
    it('migrates duplicate legacy links once and ignores ambiguous parents and cycles', () => {
        const source = fixture();
        source.maps[0].markers.push(
            child('first', 'a'),
            child('duplicate', 'a'),
        );
        expect(mapParents(parsePack(source))).toEqual({ a: 'root' });
        source.maps[2].markers.push(
            child('ambiguous', 'a'),
            child('to-c', 'c'),
        );
        source.maps[3].markers.push(
            child('to-b', 'b'),
            child('to-root', 'root'),
        );
        expect(mapParents(parsePack(source))).toEqual({});
    });

    it('counts branch checks without links, keeps link markers unchanged, and can detach a legacy child', () => {
        const source = fixture();
        source.maps[0].markers.push(child('legacy', 'a'));
        const parsed = parsePack(source);
        const next = setMapParent(parsed, 'b', 'a');
        expect(next.maps).toBe(parsed.maps);
        expect(mapCheckIds(next, 'root')).toEqual(['root', 'a', 'b']);
        const detached = parsePack(setMapParent(setMapParent(next, 'b'), 'a'));
        expect(detached.mapParents).toEqual({});
        expect(mapCheckIds(detached, 'root')).toEqual(['root']);
    });

    it('rejects invalid persisted hierarchies and preserves descendant branches upon deletion', () => {
        const source = fixture();
        for (const invalid of [
            { a: 'b', b: 'a' },
            { root: 'a' },
            { a: 'missing' },
            { missing: 'a' },
            { a: 'a' },
        ])
            expect(() => parsePack({ ...source, mapParents: invalid })).toThrow(
                'map hierarchy',
            );
        const pack = parsePack({
            ...source,
            mapParents: { a: 'root', b: 'a', c: 'b' },
        });
        expect(() => setMapParent(pack, 'a', 'c')).toThrow('descendants');
        expect(parentsAfterDeletion(pack, 'a')).toEqual({ b: 'root', c: 'b' });
    });

    it('places siblings before or after a row, without moving the root or splitting a branch', () => {
        const pack = parsePack({
            ...fixture(),
            mapParents: { a: 'root', b: 'root', c: 'a' },
        });
        const reordered = placeMap(pack, 'b', { type: 'before', sibling: 'a' });
        expect(reordered.maps).toBe(pack.maps);
        expect(reordered.mapOrder).toEqual(['root', 'b', 'a', 'c']);
        expect(reordered.mapParents).toBe(pack.mapParents);
        expect(placeMap(reordered, 'b', { type: 'before', sibling: 'a' })).toBe(
            reordered,
        );
        expect(
            placeMap(reordered, 'b', { type: 'before', sibling: 'root' }),
        ).toBe(reordered);
        expect(placeMap(reordered, 'a', { type: 'after', sibling: 'c' })).toBe(
            reordered,
        );

        const reparented = placeMap(reordered, 'b', {
            type: 'after',
            sibling: 'c',
        });
        expect(reparented.maps).toBe(pack.maps);
        expect(reparented.mapOrder).toEqual(['root', 'a', 'c', 'b']);
        expect(reparented.mapParents).toEqual({ a: 'root', b: 'a', c: 'a' });
        expect(parsePack(reparented)).toEqual(reparented);
        expect(() => parsePack({ ...pack, mapOrder: ['a', 'a'] })).toThrow(
            'map order',
        );
        expect(() => parsePack({ ...pack, mapOrder: ['missing'] })).toThrow(
            'map order',
        );
    });
});
