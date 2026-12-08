import type { EntranceDiscovery } from '../archipelago/TrackerTelemetry';
import type { EntrancePool } from '../logic/Entrances';
import type { ExitMapping } from '../logic/Locations';
import type { AreaGraph } from '../logic/Logic';

export function reviewDiscovery(
    entry: EntranceDiscovery,
    all: EntranceDiscovery[],
    exits: Record<string, ExitMapping>,
    pools: Record<string, EntrancePool>,
) {
    const exit = exits[entry.exit];
    if (!exit) return 'Unknown exit';
    if (exit.entrance?.id === entry.entrance) return 'Already mapped';
    if (!exit.canAssign) return 'Read-only connection';
    if (exit.entrance) return 'Conflict with current mapping';
    const pool = pools[exit.rule.pool];
    if (!pool?.entrances.some((arrival) => arrival.id === entry.entrance))
        return 'Invalid destination for this pool';
    if (
        pool.usedEntrancesExcluded &&
        (Object.values(exits).some(
            (other) =>
                other.exit.id !== entry.exit &&
                other.canAssign &&
                other.rule.pool === exit.rule.pool &&
                other.entrance?.id === entry.entrance,
        ) ||
            all.some((other) => {
                const otherExit = exits[other.exit];
                return (
                    other.exit !== entry.exit &&
                    other.entrance === entry.entrance &&
                    (!otherExit ||
                        (otherExit.canAssign &&
                            otherExit.rule.pool === exit.rule.pool))
                );
            }))
    )
        return 'Destination already used or conflicting discoveries';
    return 'Ready';
}

export function reviewRustDiscovery(
    entry: EntranceDiscovery,
    all: EntranceDiscovery[],
    exits: Record<string, ExitMapping>,
    pools: Record<string, EntrancePool>,
    graph: Pick<AreaGraph, 'entranceConnections'>,
) {
    const status = reviewDiscovery(entry, all, exits, pools);
    const rule = exits[entry.exit]?.rule;
    if (status !== 'Ready' || rule?.type !== 'random' || !rule.coupled)
        return status;
    const reverse = Object.values(graph.entranceConnections).find(
        (connection) => connection.entrance === entry.entrance,
    )?.reverse_exit;
    const expected = graph.entranceConnections[entry.exit]?.reverse_entrance;
    if (reverse && expected) {
        const existing = exits[reverse]?.entrance?.id;
        if (existing && existing !== expected)
            return 'Conflict with current return mapping';
        if (
            all.some(
                (other) =>
                    other.exit === reverse && other.entrance !== expected,
            )
        )
            return 'Conflicting return discovery';
    }
    return status;
}
