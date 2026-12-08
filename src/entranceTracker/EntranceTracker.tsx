import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import {
    FixedSizeList as List,
    type ListChildComponentProps,
} from 'react-window';
import { Dialog } from '../additionalComponents/Dialog';
import { Select, type SelectValue } from '../additionalComponents/Select';
import { TooltipButton } from '../additionalComponents/Tooltip';
import {
    useIsApConnected,
    useTrackerTelemetry,
} from '../archipelago/ClientHooks';
import { rustEntranceCandidates } from '../archipelago/entranceConnections';
import { formatEntranceName } from '../logic/Entrances';
import { forceSshdManualEntranceTestMode } from '../logic/EntranceTestMode';
import { areaGraphSelector } from '../logic/Selectors';
import type { RootState } from '../store/Store';
import {
    entrancePoolsSelector,
    exitsByIdSelector,
    exitsSelector,
    usedEntrancesSelector,
} from '../tracker/Selectors';
import { mapEntrance } from '../tracker/Slice';
import { mapValues } from '../utils/Collections';
import { useElementSize } from '../utils/React';
import { reviewRustDiscovery } from '../v2/entranceDiscoveries';
import styles from './EntranceTracker.module.css';

function EntranceTracker({
    open,
    onOpenChange,
    onGoToExit,
    initialExitId,
    syncArchipelago = true,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onGoToExit: (exitId: string) => void;
    initialExitId?: string;
    syncArchipelago?: boolean;
}) {
    const dispatch = useDispatch();
    const store = useStore<RootState>();
    const exits = useSelector(exitsSelector);
    const usedEntrances = useSelector(usedEntrancesSelector);
    const entrancePools = useSelector(entrancePoolsSelector);
    const areaGraph = useSelector(areaGraphSelector);
    const savedAutomatic = useSelector(
        (state: RootState) => state.tracker.automaticEntranceMappings,
    );
    const entranceHistory = useSelector(
        (state: RootState) => state.tracker.entranceMappingHistory,
    );
    const connected = useIsApConnected();
    const { rustSpawn, rustDiscoveries } = useTrackerTelemetry();
    const discoveries = useMemo(
        () =>
            open && syncArchipelago && connected
                ? rustEntranceCandidates(areaGraph, {
                      rustSpawn,
                      rustDiscoveries,
                  }).flatMap(({ mapping }) => (mapping ? [mapping] : []))
                : [],
        [
            areaGraph,
            connected,
            open,
            rustDiscoveries,
            rustSpawn,
            syncArchipelago,
        ],
    );
    const automatic = useMemo(() => {
        const byExit = new Map(
            discoveries.map(({ exit, entrance }) => [exit, entrance]),
        );
        // Old tracker saves may only have the original automatic value in the history.
        for (const entry of entranceHistory ?? []) {
            if (entry.source !== 'manual' && entry.next)
                byExit.set(entry.exit, entry.next);
        }
        for (const [exit, entrance] of Object.entries(savedAutomatic ?? {})) {
            if (typeof entrance === 'string') byExit.set(exit, entrance);
        }
        return byExit;
    }, [discoveries, entranceHistory, savedAutomatic]);

    const [exitSearch, setExitSearch] = useState('');
    const [entranceSearch, setEntranceSearch] = useState('');
    const [editingExit, setEditingExit] = useState<string>();
    const [restoreError, setRestoreError] = useState<string>();
    const initialExitName = initialExitId
        ? formatEntranceName(
              exits.find((entry) => entry.exit.id === initialExitId)?.exit
                  .name ?? initialExitId,
          )
        : '';
    useEffect(() => {
        if (!open) {
            setEditingExit(undefined);
            setRestoreError(undefined);
        }
        if (open && initialExitId !== undefined) {
            setExitSearch(initialExitName);
            setEntranceSearch('');
        }
    }, [open, initialExitId, initialExitName]);
    const listViewportRef = useRef<HTMLDivElement | null>(null);
    const listOuterRef = useRef<HTMLDivElement | null>(null);
    const { measuredHeight } = useElementSize(listViewportRef);
    const listHeight =
        measuredHeight ||
        Math.max(120, Math.min(600, window.innerHeight - 240));

    const clearFilters = () => {
        setExitSearch('');
        setEntranceSearch('');
    };

    const entranceOptions: Record<string, SelectValue<string>[]> = useMemo(
        () =>
            mapValues(entrancePools, (poolValue, pool) =>
                poolValue.entrances
                    .filter(
                        (entrance) =>
                            !poolValue.usedEntrancesExcluded ||
                            !usedEntrances[pool].includes(entrance.id),
                    )
                    .map(({ id, name }) => ({
                        value: id,
                        payload: id,
                        label: name,
                    })),
            ),
        [entrancePools, usedEntrances],
    );

    const onEntranceChange = (
        from: string,
        to: string | undefined,
        source?: 'restored-automatic',
    ) => {
        const scrollTop = listOuterRef.current?.scrollTop ?? 0;
        dispatch(mapEntrance({ from, to, source }));
        setEditingExit(undefined);
        setRestoreError(undefined);
        requestAnimationFrame(() => {
            if (listOuterRef.current) {
                listOuterRef.current.scrollTop = scrollTop;
            }
        });
    };

    const restoreAutomatic = (exit: string, entrance: string) => {
        const state = store.getState();
        // Recompute routes without this override so its own inferred return
        // doesn't count as a conflict with the original connection.
        const withoutOverride = {
            ...state,
            tracker: {
                ...state.tracker,
                mappedExits: {
                    ...state.tracker.mappedExits,
                    [exit]: undefined,
                },
            },
        };
        const status = reviewRustDiscovery(
            { exit, entrance },
            discoveries.filter((entry) => entry.exit !== exit),
            exitsByIdSelector(withoutOverride),
            entrancePoolsSelector(state),
            areaGraph,
        );
        if (status === 'Ready')
            onEntranceChange(exit, entrance, 'restored-automatic');
        else
            setRestoreError(
                `Could not restore automatic destination: ${status}.`,
            );
    };

    const entranceLower = entranceSearch.toLowerCase();
    const exitLower = exitSearch.toLowerCase();

    const matches = (name: string, searchString: string) => {
        if (!searchString) {
            return true;
        }
        const fragments = searchString.split(' ');
        return fragments.every((fragment) => name.includes(fragment.trim()));
    };

    const filteredRows = exits.filter((e) => {
        return (
            matches(formatEntranceName(e.exit.name).toLowerCase(), exitLower) &&
            (!entranceSearch ||
                (e.entrance &&
                    matches(
                        formatEntranceName(e.entrance.name).toLowerCase(),
                        entranceLower,
                    )))
        );
    });

    const row = ({ index, style }: ListChildComponentProps) => {
        const exit = filteredRows[index];
        const baseline = exit.canAssign
            ? automatic.get(exit.exit.id)
            : undefined;
        const isAutomatic = Boolean(baseline && baseline === exit.entrance?.id);
        const isEditing = editingExit === exit.exit.id;
        const canEdit = exit.canAssign && (!isAutomatic || isEditing);
        return (
            <div
                key={exit.exit.id}
                style={{
                    ...style,
                    display: 'flex',
                    gap: 4,
                    borderBottom: '1px solid black',
                    alignItems: 'center',
                    padding: '0.5%',
                    filter: !exit.canAssign ? 'opacity(0.5)' : undefined,
                }}
            >
                <div
                    style={{ flex: '1', display: 'flex', alignItems: 'center' }}
                >
                    <span>{formatEntranceName(exit.exit.name)}</span>
                </div>
                <div className={styles.destination}>
                    <div
                        className={`${styles.destinationSelect} ${isAutomatic && !isEditing ? styles.lockedDestination : ''}`}
                        data-testid="entrance-destination"
                    >
                        <Select
                            selectedValue={
                                exit.entrance && {
                                    label: formatEntranceName(
                                        exit.entrance.name,
                                    ),
                                    payload: exit.entrance.id,
                                    value: exit.entrance.id,
                                }
                            }
                            onValueChange={(...args) =>
                                onEntranceChange(exit.exit.id, ...args)
                            }
                            options={
                                canEdit
                                    ? (entranceOptions[exit.rule.pool] ?? [])
                                    : []
                            }
                            label={exit.exit.name}
                            disabled={!canEdit}
                            searchable
                            clearable={!baseline}
                        />
                    </div>
                    {isAutomatic && (
                        <TooltipButton
                            className={`tracker-button ${styles.rowAction}`}
                            tooltip={
                                isEditing
                                    ? 'Cancel override'
                                    : 'Override automatic destination'
                            }
                            onClick={() =>
                                setEditingExit(
                                    isEditing ? undefined : exit.exit.id,
                                )
                            }
                        >
                            <i
                                className={
                                    isEditing
                                        ? 'fas fa-times'
                                        : 'fas fa-pencil-alt'
                                }
                                aria-hidden="true"
                            />
                        </TooltipButton>
                    )}
                    {baseline && !isAutomatic && (
                        <TooltipButton
                            className={`tracker-button ${styles.rowAction}`}
                            tooltip="Restore automatic destination"
                            onClick={() =>
                                restoreAutomatic(exit.exit.id, baseline)
                            }
                        >
                            <i className="fas fa-undo" aria-hidden="true" />
                        </TooltipButton>
                    )}
                    <TooltipButton
                        className={`tracker-button ${styles.rowAction}`}
                        tooltip="Go to destination"
                        aria-label="Go to"
                        disabled={!exit.entrance}
                        onClick={() => {
                            onOpenChange(false);
                            onGoToExit(exit.exit.id);
                        }}
                    >
                        <i
                            className="fas fa-map-marker-alt"
                            aria-hidden="true"
                        />
                    </TooltipButton>
                </div>
            </div>
        );
    };
    return (
        <Dialog
            open={open}
            onOpenChange={onOpenChange}
            title="Entrances"
            wide
            extraWide
            hideFooter
        >
            <div className={styles.entranceDialog}>
                <div className={styles.filters}>
                    <input
                        className="tracker-input"
                        type="search"
                        placeholder="Search exits"
                        onChange={(e) => setExitSearch(e.target.value)}
                        value={exitSearch}
                    />
                    <input
                        className="tracker-input"
                        type="search"
                        placeholder="Search entrances"
                        onChange={(e) => setEntranceSearch(e.target.value)}
                        value={entranceSearch}
                    />
                    <button
                        type="button"
                        className={`tracker-button ${styles.clearFilters}`}
                        onClick={clearFilters}
                    >
                        Clear Filters
                    </button>
                </div>
                {forceSshdManualEntranceTestMode && (
                    <p style={{ margin: '10px 2px 4px', color: '#9a6700' }}>
                        Local entrance test mode: seed settings are ignored.
                    </p>
                )}
                {restoreError && <p role="status">{restoreError}</p>}
                <div className={styles.listViewport} ref={listViewportRef}>
                    {filteredRows.length ? (
                        <List
                            outerRef={listOuterRef}
                            itemCount={filteredRows.length}
                            height={listHeight}
                            width="100%"
                            itemSize={60}
                        >
                            {row}
                        </List>
                    ) : (
                        <p
                            style={{
                                margin: '48px 0',
                                textAlign: 'center',
                                color: '#667085',
                            }}
                        >
                            No entrances match the current filters.
                        </p>
                    )}
                </div>
            </div>
        </Dialog>
    );
}

export default EntranceTracker;
