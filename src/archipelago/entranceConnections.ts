import type { AreaGraph } from '../logic/Logic';
import type { EntranceDiscovery, TelemetrySnapshot } from './TrackerTelemetry';

const spawnConnection = "Link's Spawn -> Knight Academy";

export function rustEntranceCandidates(
    graph: Pick<AreaGraph, 'entranceConnections'>,
    {
        rustSpawn,
        rustDiscoveries,
    }: Pick<TelemetrySnapshot, 'rustSpawn' | 'rustDiscoveries'>,
) {
    // The dump generator builds these IDs from the original connection strings,
    // not from display aliases (which aren't necessarily unique).
    const connections = new Map<
        string,
        { exit: string; entrance: string } | null
    >();
    for (const [exit, { entrance }] of Object.entries(
        graph.entranceConnections,
    )) {
        const parts = exit.split('\\');
        const source = parts.at(-2);
        const destination = parts.at(-1);
        if (!source || !destination?.startsWith('Exit to ')) continue;
        const name = `${source} -> ${destination.slice('Exit to '.length)}`;
        connections.set(
            name,
            connections.has(name) ? null : { exit, entrance },
        );
    }
    const entries = [
        ...(rustSpawn ? [{ exit: spawnConnection, entrance: rustSpawn }] : []),
        ...(rustDiscoveries ?? []).filter(
            ({ exit }) => exit !== spawnConnection,
        ),
    ];
    return entries.map((raw) => {
        const exit = connections.get(raw.exit)?.exit;
        const entrance = connections.get(raw.entrance)?.entrance;
        const mapping: EntranceDiscovery | undefined =
            exit && entrance ? { exit, entrance } : undefined;
        return {
            raw,
            mapping,
            kind:
                raw.exit === spawnConnection
                    ? ('spawn' as const)
                    : ('discovery' as const),
        };
    });
}
