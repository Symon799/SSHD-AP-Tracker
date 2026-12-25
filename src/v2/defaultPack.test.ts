import { load } from 'js-yaml';
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { buildSshdApLocationResolver } from '../archipelago/locationMapping';
import { parseLogic } from '../logic/Logic';
import type { RawLogic } from '../logic/UpstreamTypes';
import {
    applyDefaultPackEntrances,
    skyloftArrivalFallbacks,
} from './defaultPackEntrances';
import { applyDefaultMapHierarchy } from './defaultPackHierarchy';
import {
    applyDefaultTrackingRules,
    defaultTrackingRules,
} from './defaultPackTracking';
import { mapCheckIds } from './editOperations';
import { matchPlayerMap } from './locationTracking';
import { linkDestination, parsePack, placedChecks, type MapLink } from './pack';
import { decodeArchive } from './packIO';

it('ships all three surface provinces alongside the Sky and Skyloft maps', () => {
    const parts = [1, 2].map((part) =>
        fs.readFileSync(`src/v2/data/default-map-pack.zip.${part}`),
    );
    for (const part of parts)
        expect(part.length).toBeLessThan(100 * 1024 * 1024);
    const document = decodeArchive(Buffer.concat(parts));
    expect(document.pack.name).toBe('SSHD V2 - Update V2');
    expect(document.pack.maps).toHaveLength(83);
    expect(placedChecks(document.pack).size).toBe(14723);
    expect(document.pack.maps.map((map) => map.name)).toEqual(
        expect.arrayContaining([
            'Bug Heaven',
            'Thunderhead',
            'Bamboo Island',
            "Beedle's Island",
            "Beedle's Airshop",
            'Inside the Goddess Statue',
            'Isle of Songs',
            'Lumpy Pumpkin',
            'Temple of Time',
            'LMF Boss Room',
            'Hall of Robots',
            'Deep Woods',
            'Ancient Cistern 1F',
            'Eldin Volcano',
            'Fire Sanctuary 1F',
            'FS Boss Room',
            'FS Sacred Flame',
            'ET Boss Room',
            'Earth Spring',
            'Sky Keep',
            "The Goddess's Silent Realm",
            "Din's Silent Realm",
        ]),
    );
    expect(document.pack.maps.map((map) => map.name)).toContain(
        'Knight Academy',
    );
    expect(
        document.pack.maps.find((map) => map.id === 'skyloft')?.markers,
    ).toHaveLength(65);
    expect(document.pack.maps.map((map) => map.name)).toContain('Sandship B3');
    expect(Object.keys(document.pack.checkEras ?? {})).toHaveLength(1342);
    for (const map of document.pack.maps)
        expect(document.images[map.image]).toMatch(/^data:image\//);

    const tracked = parsePack(
        applyDefaultTrackingRules(applyDefaultMapHierarchy(document.pack)),
    );
    for (const name of Object.keys(defaultTrackingRules))
        expect(tracked.maps.filter((map) => map.name === name)).toHaveLength(1);
    const mapFor = (location: Parameters<typeof matchPlayerMap>[1]) => {
        const { mapId } = matchPlayerMap(tracked, location);
        return tracked.maps.find((map) => map.id === mapId)?.name;
    };
    expect(mapFor({ stage: 'F020' })).toBe('The Sky');
    expect(mapFor({ stage: 'F023', room: 0, layer: 0 })).toBe('Thunderhead');
    expect(mapFor({ stage: 'F019r' })).toBe('Bamboo Island');
    expect(mapFor({ stage: 'F010r' })).toBe('Isle of Songs');
    expect(mapFor({ stage: 'F008r' })).toBe('Inside the Goddess Statue');
    expect(mapFor({ stage: 'F002r' })).toBe("Beedle's Airshop");
    expect(mapFor({ stage: 'F011r' })).toBe('Lumpy Pumpkin');
    for (const room of [undefined, 0, 1, 6])
        expect(mapFor({ stage: 'F001r', room })).toBe('Knight Academy');
    expect(mapFor({ stage: 'F000' })).toBe('Skyloft');
    expect(mapFor({ stage: 'F101' })).toBe('Deep Woods');
    expect(mapFor({ stage: 'D101', room: 0 })).toBe('Ancient Cistern 1F');
    expect(mapFor({ stage: 'D101', room: 4 })).toBe('Ancient Cistern B1');
    expect(mapFor({ stage: 'S000' })).toBe("The Goddess's Silent Realm");
    expect(mapFor({ stage: 'S200' })).toBe("Din's Silent Realm");
    expect(mapFor({ stage: 'S100' })).toBe("Farore's Silent Realm");
    expect(mapFor({ stage: 'S300' })).toBe("Nayru's Silent Realm");
    for (let room = 0; room < 9; room++)
        expect(mapFor({ stage: `D003_${room}` })).toBe('Sky Keep');
    expect(mapFor({ stage: 'F201_1', room: 0, layer: 0 })).toBe(
        'Volcano Caves',
    );
    expect(mapFor({ stage: 'F201_1', room: 0, layer: 4 })).toBe(
        'Bokoblin Base Summit',
    );
    expect(mapFor({ stage: 'F202_1' })).toBe('Bokoblin Base Lower Eldin Cave');
    expect(mapFor({ stage: 'F202_3' })).toBe('Lower Eldin Cave');
    expect(mapFor({ stage: 'F201_3' })).toBe('Volcano Summit');
    expect(mapFor({ stage: 'F201_4' })).toBe('Volcano Spring');
    expect(mapFor({ stage: 'D200' })).toBe('Earth Temple');
    expect(mapFor({ stage: 'B200' })).toBe('ET Boss Room');
    expect(mapFor({ stage: 'B210' })).toBe('Earth Spring');
    expect(mapFor({ stage: 'D201_1' })).toBe('Fire Sanctuary 1F');
    expect(mapFor({ stage: 'D201', room: 9 })).toBe('Fire Sanctuary B1');
    expect(mapFor({ stage: 'B201' })).toBe('FS Boss Room');
    expect(mapFor({ stage: 'B201_1' })).toBe('FS Sacred Flame');
    expect(mapFor({ stage: 'F300_5' })).toBe('Hall of Robots');
    expect(mapFor({ stage: 'D301', room: 3 })).toBe('Sandship B1');
    expect(mapFor({ stage: 'D301', room: 9 })).toBe('Sandship B2');
    expect(mapFor({ stage: 'D301' })).toBe('Sandship 1F');
    expect(mapFor({ stage: 'D301_1' })).toBe('Lanayru Province');

    const logic = parseLogic(
        load(fs.readFileSync('testData/sshd-dump.yaml', 'utf8')) as RawLogic,
    );
    const { areaGraph } = logic;
    const routed = parsePack(applyDefaultPackEntrances(tracked, areaGraph));
    const map = (name: string) => routed.maps.find((m) => m.name === name)!;
    const checks = (mapId: string) => mapCheckIds(routed, mapId);
    // The AP rename must not shift neighbouring markers or orphan old packs.
    const resolve = buildSshdApLocationResolver(logic);
    const central =
        '\\Skyloft\\Central Skyloft\\Central Skyloft - Grass Patch ';
    for (const n of [9, 11, 17, 18]) {
        expect(resolve(`Central Skyloft - Grass Patch ${n}`)).toBe(central + n);
    }
    const patch = map('Skyloft').markers.find(
        (marker) =>
            marker.kind === 'checks' &&
            marker.checkIds.includes(central + '10'),
    );
    if (patch?.kind !== 'checks')
        throw new Error('Missing village grass marker');
    for (let i = 0; i <= 43; i++) {
        const suffix = i === 0 ? '' : ` - Blade ${i}`;
        const name = `Skyloft Village - Grass Patch 1${suffix}`;
        const id = central + '10' + suffix;
        expect(logic.checks[id].name).toBe(name);
        expect(resolve(name)).toBe(id);
        expect(resolve(`Central Skyloft - Grass Patch 10${suffix}`)).toBe(id);
        expect(patch.checkIds).toContain(id);
    }
    const skyMarkers = map('Skyloft').markers;
    const patch29 = skyMarkers.find(
        (m) => m.kind === 'checks' && m.checkIds.includes(central + '29'),
    );
    expect(patch29).toMatchObject({
        x: 795,
        y: 230,
        checkIds: [
            central + '29',
            ...Array.from(
                { length: 77 },
                (_, i) => central + '29 - Blade ' + (i + 1),
            ),
        ],
    });
    const sign = resolve('Central Skyloft - Sign 7')!;
    expect(
        skyMarkers.filter(
            (m) => m.kind === 'checks' && m.checkIds.includes(sign),
        ),
    ).toMatchObject([{ x: 908, y: 700 }]);
    const placed = placedChecks(routed);
    expect([...placed].filter((id) => !logic.checks[id])).toEqual([]);
    const unplaced = Object.entries(logic.checks).filter(
        ([id]) => !placed.has(id),
    );
    expect(unplaced).toHaveLength(192);
    expect(
        unplaced.every(([, check]) =>
            /^(Central Skyloft - Grass Patch (5|27|28)|Lanayru Mine - Grass Patch (10|11|18|4[4-7]|49|57|62|63))( - Blade \d+)?$/.test(
                check.name,
            ),
        ),
    ).toBe(true);
    expect(checks('faron')).toHaveLength(5875);
    expect(checks('eldin')).toHaveLength(2497);
    expect(checks('lanayru')).toHaveLength(4440);
    expect(checks('skyloft').length).toBeGreaterThan(795);
    expect(checks('world')).toHaveLength(14723);
    expect(Object.keys(routed.mapParents!)).toHaveLength(82);
    expect(routed.mapParents).toEqual(document.pack.mapParents);
    for (const [child, parent] of [
        ['Isle of Songs', 'Thunderhead'],
        ["Beedle's Airshop", "Beedle's Island"],
        ['Inside the Goddess Statue', 'Skyloft'],
        ['Hall of Robots', 'LMF Boss Room'],
        ['Volcano Caves', 'Volcano Summit'],
    ])
        expect(routed.mapParents?.[map(child).id], child).toBe(map(parent).id);
    expect(map('Faron Woods').markers).toHaveLength(100);
    expect(map('Skyview Temple').markers).toHaveLength(131);
    expect(mapCheckIds(routed, map('Ancient Cistern B1').id)).toHaveLength(4);
    const links = routed.maps.flatMap((m) =>
        m.markers.filter(
            (marker): marker is MapLink & { exitId: string } =>
                marker.kind === 'link' && Boolean(marker.exitId),
        ),
    );
    const arrivals = routed.maps.flatMap((m) => m.entranceIds);
    expect(links).toHaveLength(74);
    expect(new Set(links.map((marker) => marker.exitId)).size).toBe(74);
    expect(arrivals).toHaveLength(187);
    expect(new Set(arrivals).size).toBe(187);
    expect(arrivals.every((id) => areaGraph.entrances[id])).toBe(true);
    for (const house of skyloftArrivalFallbacks) {
        const ids = Object.keys(areaGraph.entrances).filter((id) =>
            areaGraph.entrances[id].short_name.endsWith(` -> ${house}`),
        );
        expect(ids).toHaveLength(1);
        expect(map('Skyloft').entranceIds).toContain(ids[0]);
    }
    for (const [name, count] of [
        ['Bamboo Island', 2],
        ['Isle of Songs', 2],
        ['Inside the Goddess Statue', 1],
    ] as const)
        expect(map(name).entranceIds).toHaveLength(count);
    const statue = map('Inside the Goddess Statue');
    const statueDoor = links.find((link) => link.targetMapId === statue.id);
    expect(map('Skyloft').markers).toContain(statueDoor);
    expect(
        statue.markers.some(
            (link) =>
                link.kind === 'link' &&
                Boolean(link.exitId) &&
                link.targetMapId === 'skyloft',
        ),
    ).toBe(true);
    for (const [source, target] of [
        ['The Sky', 'Bamboo Island'],
        ['Thunderhead', 'Isle of Songs'],
        ['Skyloft', "Beedle's Airshop"],
    ])
        expect(
            map(source).markers.find(
                (link) =>
                    link.kind === 'link' && link.targetMapId === map(target).id,
            ),
        ).not.toHaveProperty('exitId');
    expect(
        map('Knight Academy').markers.some(
            (marker) =>
                marker.kind === 'checks' &&
                marker.checkIds.some((id) =>
                    id.endsWith('Deliver Kikwi to Owlan'),
                ) &&
                marker.note?.includes('Oolo'),
        ),
    ).toBe(true);
    const academy = map('Knight Academy');
    expect(
        academy.entranceIds.map((id) =>
            areaGraph.entrances[id].short_name.split(' -> ').at(-1),
        ),
    ).toEqual(
        expect.arrayContaining([
            'Knight Academy',
            'Knight Academy Lower East Door',
            'Knight Academy Lower West Door',
            'Knight Academy Upper North Door',
            'Knight Academy Upper South Door',
            'Knight Academy Chimney',
        ]),
    );
    const academyLink = map('Skyloft').markers.find(
        (marker) => marker.kind === 'link' && marker.targetMapId === academy.id,
    );
    expect(routed.mapParents?.[academy.id]).toBe('skyloft');
    expect(academyLink).not.toHaveProperty('exitId');
    expect(checks(map('Earth Temple').id)).toHaveLength(174);
    expect(routed.mapParents?.[map('FS Boss Room').id]).toBe(
        map('Fire Sanctuary 1F').id,
    );
    expect(routed.mapParents?.[map('FS Sacred Flame').id]).toBe(
        map('FS Boss Room').id,
    );
    for (const [name, returnMap, count] of [
        ["Farore's Silent Realm", 'Faron Woods', 13],
        ["Nayru's Silent Realm", 'Lanayru Desert', 16],
    ] as const) {
        const realm = map(name);
        const markers = realm.markers.filter(
            (marker) => marker.kind === 'checks',
        );
        expect(markers).toHaveLength(count);
        expect(markers.every((marker) => marker.checkIds.length === 1)).toBe(
            true,
        );
        const exit = links.find(
            (link) =>
                areaGraph.exits[link.exitId].short_name ===
                `${name} -> ${returnMap}`,
        );
        expect(exit?.targetMapId).toBe(map(returnMap).id);
        expect(realm.markers).toContain(exit);
    }
    const nayruBack = map("Nayru's Silent Realm").markers.find(
        (marker) => marker.kind === 'link' && marker.navigation === 'back',
    );
    expect(nayruBack).not.toHaveProperty('exitId');
    for (const link of links) {
        expect(
            linkDestination(
                link,
                routed,
                areaGraph.vanillaConnections[link.exitId],
            ),
            link.label,
        ).toBe(link.targetMapId);
        expect(
            linkDestination(link, routed, undefined),
            link.label,
        ).toBeUndefined();
    }
    for (const [name, parent, count] of [
        ['Sky Keep', 'Skyloft', 284],
        ["The Goddess's Silent Realm", 'Skyloft', 12],
        ["Din's Silent Realm", 'Eldin Volcano', 14],
    ] as const) {
        const target = map(name);
        const source = map(parent);
        expect(mapCheckIds(routed, target.id)).toHaveLength(count);
        expect(
            source.markers.some(
                (marker) =>
                    marker.kind === 'link' &&
                    marker.targetMapId === target.id &&
                    marker.navigation === 'child' &&
                    Boolean(marker.exitId),
            ),
            `Missing linked child: ${name}`,
        ).toBe(true);
        expect(
            target.markers.some(
                (marker) =>
                    marker.kind === 'link' &&
                    marker.targetMapId === source.id &&
                    Boolean(marker.exitId),
            ),
            `Missing return from ${name}`,
        ).toBe(true);
    }
    const door = map('Deep Woods').markers.find(
        (marker) => marker.kind === 'link' && marker.label === 'Skyview Temple',
    );
    if (door?.kind !== 'link' || !door.exitId)
        throw new Error('Missing Skyview door');
    const earthTemple = map('Earth Temple');
    const earthArrival = earthTemple.entranceIds.find(
        (id) =>
            areaGraph.entrances[id].short_name ===
            'Eldin Volcano -> Earth Temple',
    );
    expect(linkDestination(door, routed, earthArrival)).toBe(earthTemple.id);
    const shortcut = map('Faron Province').markers.find(
        (marker) => marker.kind === 'link' && marker.label === 'Skyview Temple',
    );
    expect(shortcut).not.toHaveProperty('exitId');
    expect(
        map('Bazaar').markers.some(
            (marker) => marker.kind === 'link' && marker.exitId,
        ),
    ).toBe(false);
    for (const m of tracked.maps)
        expect(checks(m.id), m.name).toEqual(mapCheckIds(tracked, m.id));
    expect(applyDefaultPackEntrances(routed, areaGraph)).toEqual(routed);
}, 30_000);
