import http from 'node:http';
import { WebSocketServer } from 'ws';
import {
    vegetationFixture,
    vegetationLocations,
} from './vegetation-fixture.mjs';

const port = Number(process.env.MOCK_AP_PORT ?? 38281);
const game = 'Skyward Sword HD';
const checkedLocationId = 1001;
const secondLocationId = 1002;
const thirdLocationId = 1003;
const progressiveSwordId = 2001;
const statueUnlockId = 2002;
const progressiveLoftwingId = 2003;
const featureLocationIds = [1004, 1005, 1006, 1007];
const firstCubeId = 1006;
const secondCubeId = 1008;
const loftwingScenarios = {
    'Loftwing Player': { start: 0, received: 1 },
    'Spiral Charge Player': { start: 0, received: 2 },
    'Starting Loftwing Player': { start: 1, received: 1 },
    'Starting Spiral Charge Player': { start: 1, received: 2 },
};

const gamePackage = {
    checksum: 'sshd-e2e-fixture-v5',
    item_name_to_id: {
        'Progressive Sword': progressiveSwordId,
        'Sealed Grounds Statue Unlock': statueUnlockId,
        'Progressive Loftwing': progressiveLoftwingId,
    },
    location_name_to_id: {
        ...vegetationLocations,
        "Knight Academy - Fledge's Gift": checkedLocationId,
        'Knight Academy - Item from Cawlin': secondLocationId,
        'Upper Skyloft - Ring Knight Academy Bell': thirdLocationId,
        'Sealed Grounds - Sealed Grounds Bird Statue': 1004,
        'Deep Woods - Deep Woods Bird Statue': 1005,
        'Deep Woods - Goddess Cube Near Goron': firstCubeId,
        'Deep Woods - Goddess Cube in front of Temple': secondCubeId,
        'Lumpy Pumpkin - Goddess Chest near Gossip Stone': 1007,
    },
};

const roomInfo = {
    cmd: 'RoomInfo',
    version: { class: 'Version', major: 0, minor: 6, build: 0 },
    generator_version: { class: 'Version', major: 0, minor: 6, build: 0 },
    tags: ['AP'],
    password: false,
    permissions: { release: 0, collect: 0, remaining: 0, hint: 0 },
    hint_cost: 0,
    location_check_points: 1,
    games: [game],
    datapackage_checksums: { [game]: gamePackage.checksum },
    seed_name: 'SSHD-E2E-SEED',
    time: Math.floor(Date.now() / 1000),
};

const slotData = {
    location_to_item_map: {
        [checkedLocationId]: progressiveSwordId,
        [secondLocationId]: progressiveSwordId,
        [thirdLocationId]: progressiveSwordId,
    },
    option_empty_unrequired_dungeons: 0,
    option_required_dungeon_count: 0,
    option_triforce_required: 0,
};

const send = (socket, ...packets) => {
    socket.send(JSON.stringify(packets));
};

const server = http.createServer((request, response) => {
    if (request.url === '/health') {
        response.writeHead(200, { 'content-type': 'text/plain' });
        response.end('ok');
        return;
    }

    response.writeHead(404);
    response.end();
});

const webSocketServer = new WebSocketServer({ server });
const rustEntranceStorage = new Map();

webSocketServer.on('connection', (socket) => {
    let featureMode = false;
    let loftwingMode;
    let vegetation;
    let authenticated = false;
    let itemsSent = false;
    let telemetrySequence = 0;
    let rustLocation;
    let rustEntrancePrefix;
    let rustKey;
    const notifyKeys = new Set();
    send(socket, roomInfo);

    socket.on('message', (rawMessage) => {
        const packets = JSON.parse(rawMessage.toString());

        for (const packet of packets) {
            if (packet.cmd === 'Connect') {
                rustKey = `sshd_rs_${roomInfo.seed_name}_${packet.name}_tracker_location`;
                featureMode = packet.name === 'Feature Player';
                const cubeMode = packet.name === 'Cube Player';
                if (packet.name.startsWith('Rust Entrance Player')) {
                    rustEntrancePrefix = `sshd_rs_${roomInfo.seed_name}_${packet.name}_entrance_`;
                    const key = `${rustEntrancePrefix}discoveries`;
                    if (!rustEntranceStorage.has(key))
                        rustEntranceStorage.set(key, {
                            'Deep Woods -> Skyview Entry':
                                'Near Temple Entrance -> Earth Temple First Room',
                        });
                }
                loftwingMode = loftwingScenarios[packet.name];
                vegetation = vegetationFixture(packet.name);
                authenticated = true;
                if (packet.name === 'Rust Player')
                    rustLocation = {
                        stage: 'F100',
                        stage_name: 'Faron Woods',
                        room: 0,
                        layer: 0,
                        entrance: 0,
                    };
                if (packet.name === 'Rust Entrance Player Demo')
                    rustLocation = {
                        stage: 'F101',
                        room: 0,
                        layer: 0,
                        entrance: 0,
                    };
                send(socket, {
                    cmd: 'Connected',
                    team: 0,
                    slot: 1,
                    players: [
                        {
                            team: 0,
                            slot: 1,
                            alias:
                                packet.name === 'Rust Player'
                                    ? 'Renamed Rust Player'
                                    : packet.name,
                            name: packet.name,
                        },
                        {
                            team: 0,
                            slot: 2,
                            alias: 'Fixture Friend',
                            name: 'Fixture Friend',
                        },
                    ],
                    missing_locations: [
                        secondLocationId,
                        thirdLocationId,
                        ...(featureMode ? featureLocationIds : []),
                        ...(cubeMode ? [secondCubeId] : []),
                        ...(vegetation?.ids ?? []),
                    ].filter((id) => !vegetation?.checked.includes(id)),
                    checked_locations: vegetation?.checked ?? [
                        checkedLocationId,
                        ...(cubeMode ? [firstCubeId] : []),
                    ],
                    slot_data: vegetation
                        ? {
                              ...slotData,
                              ...(packet.name === 'Entrance Player'
                                  ? {
                                        option_randomize_dungeons: 1,
                                        option_randomize_trials: 1,
                                    }
                                  : {}),
                              option_grass_shuffle:
                                  vegetation.mode === 'bundles' ? 1 : 2,
                              option_tree_shuffle: 1,
                              option_sign_shuffle: 1,
                              option_custom_starting_items: {
                                  'Progressive Sword': 1,
                                  'Emerald Tablet': 1,
                                  'Ruby Tablet': 1,
                                  'Amber Tablet': 1,
                              },
                              location_to_item_map: {
                                  ...slotData.location_to_item_map,
                                  ...Object.fromEntries(
                                      vegetation.ids.map((id) => [
                                          id,
                                          progressiveSwordId,
                                      ]),
                                  ),
                              },
                          }
                        : featureMode
                          ? {
                                ...slotData,
                                option_bird_statues_give_items: 1,
                                option_bird_statues_need_unlock: 1,
                                option_decouple_goddess_cubes_and_chests: 1,
                                option_goddess_chest_unlock: 2,
                                option_custom_starting_items: {
                                    'Deep Woods Statue Unlock': 1,
                                },
                                location_to_item_map: {
                                    ...slotData.location_to_item_map,
                                    ...Object.fromEntries(
                                        featureLocationIds.map((id) => [
                                            id,
                                            progressiveSwordId,
                                        ]),
                                    ),
                                },
                            }
                          : loftwingMode
                            ? {
                                  ...slotData,
                                  option_randomize_loftwing: loftwingMode.start,
                                  option_custom_starting_items:
                                      loftwingMode.start
                                          ? { 'Progressive Loftwing': 1 }
                                          : {},
                              }
                            : cubeMode
                              ? {
                                    ...slotData,
                                    option_decouple_goddess_cubes_and_chests: 1,
                                    option_goddess_chest_shuffle: 1,
                                    option_goddess_chest_unlock: 1,
                                }
                              : rustEntrancePrefix
                                ? {
                                      ...slotData,
                                      option_random_starting_spawn: 1,
                                      option_randomize_dungeons: 1,
                                      entrance_start_spawn:
                                          'Great Tree Interior Underwater -> Faron Woods',
                                  }
                                : slotData,
                    slot_info: {
                        1: {
                            name: packet.name,
                            game,
                            type: 1,
                            group_members: [],
                        },
                        2: {
                            name: 'Fixture Friend',
                            game,
                            type: 1,
                            group_members: [],
                        },
                    },
                    hint_points: 0,
                });
            } else if (packet.cmd === 'GetDataPackage') {
                send(socket, {
                    cmd: 'DataPackage',
                    data: { games: { [game]: gamePackage } },
                });
                // The library may request the package before authentication.
                // Real AP servers only deliver inventory after Connected.
                if (!authenticated || itemsSent) continue;
                itemsSent = true;
                send(socket, {
                    cmd: 'ReceivedItems',
                    index: 0,
                    items: [
                        ...Array.from(
                            { length: loftwingMode?.received ?? 0 },
                            (_, index) => ({
                                item: progressiveLoftwingId,
                                location:
                                    loftwingMode.start && index === 0
                                        ? -2
                                        : 3100 + index,
                                player:
                                    loftwingMode.start && index === 0 ? 0 : 2,
                                flags: 1,
                            }),
                        ),
                        ...(featureMode
                            ? [
                                  {
                                      item: statueUnlockId,
                                      location: 3001,
                                      player: 2,
                                      flags: 1,
                                  },
                              ]
                            : []),
                        {
                            item: progressiveSwordId,
                            location: secondLocationId,
                            player: 2,
                            flags: 1,
                        },
                    ],
                });
            } else if (packet.cmd === 'Say' && packet.text === '!demo-cube') {
                send(socket, {
                    cmd: 'RoomUpdate',
                    checked_locations: [secondCubeId],
                });
            } else if (
                packet.cmd === 'Say' &&
                rustEntrancePrefix &&
                packet.text === '!demo-auto-entrance'
            ) {
                const key = `${rustEntrancePrefix}discoveries`;
                const value = {
                    ...rustEntranceStorage.get(key),
                    'Top of LMF -> LMF First Room':
                        'Top of LMF -> LMF First Room',
                    'unnamed:F100:0:1': 'unnamed:D100:0:0',
                };
                rustEntranceStorage.set(key, value);
                if (notifyKeys.has(key))
                    send(socket, {
                        cmd: 'SetReply',
                        key,
                        value,
                    });
            } else if (
                packet.cmd === 'Say' &&
                vegetation &&
                ['!demo-check', '!demo-sign'].includes(packet.text)
            ) {
                const candidates =
                    packet.text === '!demo-sign'
                        ? vegetation.centralSignIds
                        : vegetation.centralGrassIds;
                const id = candidates.find(
                    (candidate) => !vegetation.checked.includes(candidate),
                );
                if (id !== undefined) {
                    vegetation.checked.push(id);
                    send(socket, {
                        cmd: 'RoomUpdate',
                        checked_locations: [...vegetation.checked],
                    });
                }
            } else if (
                packet.cmd === 'Say' &&
                packet.text.startsWith('!demo-')
            ) {
                const [command, stage = 'F100', room, layer] =
                    packet.text.split(/\s+/);
                const telemetry = {
                    version: 1,
                    seed: roomInfo.seed_name,
                    team: 0,
                    slot: command === '!demo-other-stage' ? 2 : 1,
                    sequence:
                        command === '!demo-old-stage' ? 0 : ++telemetrySequence,
                };
                if (
                    command === '!demo-rust-stage' ||
                    command === '!demo-rust-clear'
                ) {
                    rustLocation =
                        command === '!demo-rust-clear'
                            ? null
                            : {
                                  stage,
                                  stage_name: 'Demo area',
                                  ...(room !== undefined
                                      ? { room: Number(room) }
                                      : {}),
                                  ...(layer !== undefined
                                      ? { layer: Number(layer) }
                                      : {}),
                              };
                    if (notifyKeys.has(rustKey))
                        send(socket, {
                            cmd: 'SetReply',
                            key: rustKey,
                            value: rustLocation,
                            original_value: null,
                        });
                    continue;
                }
                if (
                    [
                        '!demo-stage',
                        '!demo-loading',
                        '!demo-other-stage',
                        '!demo-old-stage',
                    ].includes(command)
                ) {
                    telemetry.location = {
                        stage,
                        ...(room !== undefined ? { room: Number(room) } : {}),
                        ...(layer !== undefined
                            ? { layer: Number(layer) }
                            : {}),
                        loading: command === '!demo-loading',
                    };
                } else if (command === '!demo-discover') {
                    telemetry.discoveries = [
                        {
                            exit: '\\Faron\\Deep Woods\\Exit to Skyview Entry',
                            entrance:
                                '\\Earth Temple\\Earth Temple First Room\\Entrance from Near Temple Entrance',
                        },
                    ];
                } else continue;
                send(socket, {
                    cmd: 'Bounced',
                    data: { sshd_tracker: telemetry },
                });
            } else if (packet.cmd === 'SetNotify') {
                for (const key of packet.keys) notifyKeys.add(key);
            } else if (packet.cmd === 'Get') {
                send(socket, {
                    cmd: 'Retrieved',
                    keys: {
                        ...(packet.keys.includes(rustKey) &&
                        rustLocation !== undefined
                            ? { [rustKey]: rustLocation }
                            : {}),
                        ...(rustEntrancePrefix &&
                        packet.keys.includes(`${rustEntrancePrefix}discoveries`)
                            ? {
                                  [`${rustEntrancePrefix}discoveries`]:
                                      rustEntranceStorage.get(
                                          `${rustEntrancePrefix}discoveries`,
                                      ),
                              }
                            : {}),
                        ...(rustEntrancePrefix &&
                        packet.keys.includes(`${rustEntrancePrefix}start_spawn`)
                            ? { [`${rustEntrancePrefix}start_spawn`]: null }
                            : {}),
                    },
                });
            } else if (packet.cmd === 'LocationScouts') {
                send(socket, {
                    cmd: 'LocationInfo',
                    locations: [],
                });
            }
        }
    });
});

server.listen(port, '127.0.0.1', () => {
    console.log(`Mock Archipelago server listening on 127.0.0.1:${port}`);
});

const shutdown = () => {
    webSocketServer.close();
    server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
