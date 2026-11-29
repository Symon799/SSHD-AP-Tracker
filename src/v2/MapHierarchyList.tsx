import {
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type DragEvent,
} from 'react';
import { mapCheckIds } from './editOperations';
import { Icon } from './MapCanvas';
import {
    canPlaceMap,
    mapParents,
    mapsByParent,
    type MapPlacement,
} from './mapHierarchy';
import type { MapPack, PackMap } from './pack';
import styles from './v2.module.css';

export default function MapHierarchyList({
    pack,
    selectedId,
    onSelect,
    onMove,
}: {
    pack: MapPack;
    selectedId: string;
    onSelect: (id: string) => void;
    onMove: (id: string, placement: MapPlacement) => void;
}) {
    const root = pack.maps[0];
    const parents = useMemo(() => mapParents(pack), [pack]);
    const branches = useMemo(
        () => mapsByParent(pack.maps, parents, pack.mapOrder),
        [pack.maps, pack.mapOrder, parents],
    );
    const mapTitles = useMemo(
        () =>
            new Map(
                pack.maps.map((map) => {
                    const markers = map.markers.length;
                    const checks = mapCheckIds(pack, map.id).length;
                    const total = checks
                        .toLocaleString('en-US')
                        .replaceAll(',', ' ');
                    return [
                        map.id,
                        `${markers} ${markers === 1 ? 'marker' : 'markers'} · ${total} ${checks === 1 ? 'check' : 'checks'} total`,
                    ];
                }),
            ),
        [pack],
    );
    const unassigned = (branches.get(undefined) ?? []).filter(
        ({ id }) => id !== root.id,
    );
    const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
    const [dragged, setDragged] = useState<string>();
    const [over, setOver] = useState<{
        rowId: string;
        type: MapPlacement['type'];
    }>();
    const list = useRef<HTMLDivElement>(null);
    const active = useRef<HTMLButtonElement>(null);
    const ancestors = useMemo(() => {
        const ids: string[] = [];
        let id = selectedId;
        while (Object.hasOwn(parents, id)) {
            id = parents[id];
            ids.push(id);
        }
        return ids;
    }, [parents, selectedId]);
    useLayoutEffect(() => {
        setCollapsed((previous) => {
            if (!ancestors.some((id) => previous.has(id))) return previous;
            return new Set(
                [...previous].filter((id) => !ancestors.includes(id)),
            );
        });
    }, [ancestors]);
    useLayoutEffect(() => {
        if (!list.current || !active.current) return;
        const viewport = list.current.getBoundingClientRect();
        const row = active.current.getBoundingClientRect();
        if (row.top < viewport.top)
            list.current.scrollTop -= viewport.top - row.top;
        else if (row.bottom > viewport.bottom)
            list.current.scrollTop += row.bottom - viewport.bottom;
    }, [selectedId, collapsed, parents, pack.mapOrder]);

    const finishDrag = () => {
        setDragged(undefined);
        setOver(undefined);
    };
    const clearRow = (rowId: string) =>
        setOver((current) => (current?.rowId === rowId ? undefined : current));
    const accepts = (id: string, placement: MapPlacement) =>
        canPlaceMap(pack.maps, parents, id, placement);
    const placementAt = (event: DragEvent, mapId: string): MapPlacement => {
        if (mapId !== root.id) {
            const bounds = event.currentTarget.getBoundingClientRect();
            const offset = (event.clientY - bounds.top) / bounds.height;
            if (offset < 0.25) return { type: 'before', sibling: mapId };
            if (offset > 0.75) return { type: 'after', sibling: mapId };
        }
        return { type: 'inside', parent: mapId };
    };
    const dragOver = (
        event: DragEvent,
        rowId: string,
        placement: MapPlacement,
    ) => {
        if (!dragged) return;
        if (!accepts(dragged, placement)) {
            clearRow(rowId);
            return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setOver((current) =>
            current?.rowId === rowId && current.type === placement.type
                ? current
                : { rowId, type: placement.type },
        );
    };
    const drop = (event: DragEvent, placement: MapPlacement) => {
        if (!dragged || !accepts(dragged, placement)) return;
        event.preventDefault();
        if (placement.type === 'inside' && placement.parent) {
            const parent = placement.parent;
            setCollapsed((previous) => {
                const next = new Set(previous);
                next.delete(parent);
                return next;
            });
        }
        onMove(dragged, placement);
        finishDrag();
    };
    const renderBranch = (map: PackMap, depth: number) => {
        const children = branches.get(map.id) ?? [];
        const isCollapsed = collapsed.has(map.id);
        return (
            <div key={map.id}>
                <div
                    className={styles.mapTreeRow}
                    data-map-tree-row={map.id}
                    data-parent-map-id={
                        Object.hasOwn(parents, map.id)
                            ? parents[map.id]
                            : undefined
                    }
                    data-drop-target={
                        over?.rowId === map.id ? over.type : undefined
                    }
                    style={
                        {
                            '--map-tree-indent': `${Math.min(depth, 6) * 8}px`,
                        } as CSSProperties
                    }
                    onDragOver={(event) =>
                        dragOver(event, map.id, placementAt(event, map.id))
                    }
                    onDragLeave={(event) => {
                        const next = event.relatedTarget;
                        if (
                            !(next instanceof Node) ||
                            !event.currentTarget.contains(next)
                        )
                            clearRow(map.id);
                    }}
                    onDrop={(event) => drop(event, placementAt(event, map.id))}
                >
                    {children.length > 0 ? (
                        <button
                            type="button"
                            className={styles.mapTreeToggle}
                            aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${map.name}`}
                            aria-expanded={!isCollapsed}
                            onClick={() => {
                                const next = new Set(collapsed);
                                if (isCollapsed) next.delete(map.id);
                                else next.add(map.id);
                                setCollapsed(next);
                            }}
                        >
                            <Icon
                                name={
                                    isCollapsed
                                        ? 'chevron-right'
                                        : 'chevron-down'
                                }
                            />
                        </button>
                    ) : (
                        <span className={styles.mapTreeToggle} />
                    )}
                    <button
                        type="button"
                        ref={map.id === selectedId ? active : undefined}
                        className={styles.mapTreeMap}
                        aria-label={`Edit ${map.name}`}
                        aria-pressed={map.id === selectedId}
                        title={mapTitles.get(map.id)}
                        draggable={map.id !== root.id}
                        onDragStart={(event) => {
                            event.dataTransfer.setData(
                                'application/x-sshd-map',
                                map.id,
                            );
                            event.dataTransfer.effectAllowed = 'move';
                            setDragged(map.id);
                        }}
                        onDragEnd={finishDrag}
                        onClick={() => onSelect(map.id)}
                    >
                        {map.name}
                    </button>
                </div>
                {!isCollapsed &&
                    children.map((child) => renderBranch(child, depth + 1))}
            </div>
        );
    };
    return (
        <div
            className={`${styles.scroll} ${styles.mapTree}`}
            role="navigation"
            aria-label="Maps"
            ref={list}
        >
            {renderBranch(root, 0)}
            {(unassigned.length > 0 || dragged) && (
                <div
                    className={styles.mapTreeUnassigned}
                    data-drop-target={
                        over?.rowId === '' ? over.type : undefined
                    }
                    onDragOver={(event) =>
                        dragOver(event, '', { type: 'inside' })
                    }
                    onDragLeave={() => clearRow('')}
                    onDrop={(event) => drop(event, { type: 'inside' })}
                >
                    Unassigned
                </div>
            )}
            {unassigned.map((map) => renderBranch(map, 0))}
        </div>
    );
}
