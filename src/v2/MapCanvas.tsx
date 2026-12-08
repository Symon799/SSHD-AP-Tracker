import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type MouseEvent,
    type PointerEvent,
    type ReactNode,
} from 'react';
import { TooltipButton } from '../additionalComponents/Tooltip';
import { useElementSize } from '../utils/React';
import {
    markerSelectionBounds,
    positionTransferredMarkers,
    transformMarkers,
    type ResizeDirection,
} from './editOperations';
import MapRangeControl from './MapRangeControl';
import {
    CHECK_MARKER_SCALE,
    COMPLETED_MARKER_SCALE,
    MAX_MARKER_PERCENT,
    MIN_MARKER_PERCENT,
    markerDisplayScale,
    markerMetrics,
} from './markerSizing';
import {
    markerEra,
    type MapDocument,
    type MapMarker,
    type MapPack,
    type MarkerStatus,
    type PackMap,
} from './pack';
import styles from './v2.module.css';

const emptyStates: Record<string, MarkerStatus> = {};
const emptyCounts: Record<string, number> = {};
const emptyBatch: ReadonlySet<string> = new Set();
const MIN_ZOOM = 1;
const MAX_ZOOM = 10;
const MARKER_SIZE_PREFERENCE = 'sshd-v2:marker-size-percent';
const MARKER_DRAG_DELAY = 85;
const resizeHandles = [
    { x: -1, y: -1, side: 'top left', cursor: 'nwse' },
    { x: 0, y: -1, side: 'top', cursor: 'ns' },
    { x: 1, y: -1, side: 'top right', cursor: 'nesw' },
    { x: 1, y: 0, side: 'right', cursor: 'ew' },
    { x: 1, y: 1, side: 'bottom right', cursor: 'nwse' },
    { x: 0, y: 1, side: 'bottom', cursor: 'ns' },
    { x: -1, y: 1, side: 'bottom left', cursor: 'nesw' },
    { x: -1, y: 0, side: 'left', cursor: 'ew' },
] as const satisfies readonly (ResizeDirection & {
    side: string;
    cursor: string;
})[];
const clampZoom = (value: number) =>
    Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));

export function Icon({ name }: { name: string }) {
    return <i className={`fas fa-${name}`} aria-hidden="true" />;
}

export default function MapCanvas({
    map,
    images,
    selected,
    onSelect,
    onMove,
    onPlace,
    onHover,
    onLeave,
    onViewportChange,
    onDropCheck,
    onNavigateLink,
    onBackgroundClick,
    navigation,
    beforeZoom,
    markerTitles,
    checkEras,
    onTransformChecks,
    batchSelection,
    onBatchChange,
    onMarkerMenu,
    transferPreview,
    onCancelTransfer,
    states = emptyStates,
    counts = emptyCounts,
}: {
    map: PackMap;
    images: MapDocument['images'];
    selected?: string;
    onSelect: (marker: MapMarker, anchor?: DOMRect) => void;
    onNavigateLink?: (marker: Extract<MapMarker, { kind: 'link' }>) => void;
    onMove?: (id: string, x: number, y: number, mergeTarget?: string) => void;
    onPlace?: (x: number, y: number) => void;
    onBackgroundClick?: () => void;
    navigation?: ReactNode;
    beforeZoom?: ReactNode;
    markerTitles?: Record<string, string>;
    checkEras?: MapPack['checkEras'];
    onTransformChecks?: (next: PackMap) => void;
    batchSelection?: ReadonlySet<string>;
    onBatchChange?: (ids: Set<string> | undefined) => void;
    onMarkerMenu?: (
        event: MouseEvent<HTMLElement>,
        ids: ReadonlySet<string>,
        position: { x: number; y: number },
        isBatch: boolean,
    ) => void;
    transferPreview?: readonly MapMarker[];
    onCancelTransfer?: () => void;
    onHover?: (marker: MapMarker, anchor: DOMRect) => void;
    onLeave?: () => void;
    onViewportChange?: () => void;
    onDropCheck?: (
        payload: string,
        x: number,
        y: number,
        targetId?: string,
    ) => void;
    states?: Record<string, MarkerStatus>;
    counts?: Record<string, number>;
}) {
    const viewport = useRef<HTMLDivElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const { measuredWidth, measuredHeight } = useElementSize(viewport);
    const [zoom, setZoom] = useState(1);
    const [markerPercent, setMarkerPercent] = useState(() => {
        try {
            const value = Number(localStorage.getItem(MARKER_SIZE_PREFERENCE));
            if (
                Number.isInteger(value) &&
                value >= MIN_MARKER_PERCENT &&
                value <= MAX_MARKER_PERCENT
            )
                return value;
        } catch {
            /* Optional preference. */
        }
        return MAX_MARKER_PERCENT;
    });
    const zoomRef = useRef(1);
    const zoomAnchor = useRef<
        | {
              x: number;
              y: number;
              clientX: number;
              clientY: number;
          }
        | undefined
    >(undefined);
    const viewportChanged = useRef(onViewportChange);
    viewportChanged.current = onViewportChange;
    const [dropTarget, setDropTarget] = useState<string>();
    useEffect(() => {
        const element = viewport.current;
        if (!element) return;
        const wheel = (event: WheelEvent) => {
            event.preventDefault();
            const next = clampZoom(
                zoomRef.current * Math.exp(-event.deltaY * 0.0015),
            );
            if (next === zoomRef.current || !stage.current) return;
            viewportChanged.current?.();
            const before = stage.current.getBoundingClientRect();
            zoomAnchor.current = {
                x: (event.clientX - before.left) / before.width,
                y: (event.clientY - before.top) / before.height,
                clientX: event.clientX,
                clientY: event.clientY,
            };
            zoomRef.current = next;
            setZoom(next);
        };
        element.addEventListener('wheel', wheel, { passive: false });
        return () => {
            element.removeEventListener('wheel', wheel);
        };
    }, []);
    useLayoutEffect(() => {
        const anchor = zoomAnchor.current;
        zoomAnchor.current = undefined;
        if (!anchor || !stage.current || !viewport.current) return;
        // Measure the committed map size before painting, not in an earlier wheel frame.
        const after = stage.current.getBoundingClientRect();
        viewport.current.scrollLeft +=
            after.left + anchor.x * after.width - anchor.clientX;
        viewport.current.scrollTop +=
            after.top + anchor.y * after.height - anchor.clientY;
    }, [zoom]);
    const changeZoom = (value: number, center = false) => {
        zoomAnchor.current = undefined;
        const next = clampZoom(value);
        if (
            center &&
            next !== zoomRef.current &&
            viewport.current &&
            stage.current
        ) {
            const view = viewport.current.getBoundingClientRect();
            const before = stage.current.getBoundingClientRect();
            const clientX = view.left + viewport.current.clientWidth / 2;
            const clientY = view.top + viewport.current.clientHeight / 2;
            zoomAnchor.current = {
                x: (clientX - before.left) / before.width,
                y: (clientY - before.top) / before.height,
                clientX,
                clientY,
            };
        }
        zoomRef.current = next;
        setZoom(next);
        viewportChanged.current?.();
    };
    const [preview, setPreview] = useState<{
        id: string;
        x: number;
        y: number;
    }>();
    const batchMode = Boolean(batchSelection);
    const batchIds = batchSelection ?? emptyBatch;
    const [transferPoint, setTransferPoint] = useState<{
        x: number;
        y: number;
    }>();
    const transferGhosts =
        transferPreview &&
        positionTransferredMarkers(
            transferPreview,
            map,
            transferPoint?.x ?? map.width / 2,
            transferPoint?.y ?? map.height / 2,
        );
    const [marquee, setMarquee] = useState<{
        x: number;
        y: number;
        width: number;
        height: number;
    }>();
    type TransformPreview = {
        x: number;
        y: number;
        resize?: ResizeDirection;
    };
    const [offset, setOffset] = useState<TransformPreview>();
    const previewFrame = useRef<number>(0);
    const pendingOffset = useRef<TransformPreview | undefined>(undefined);
    const queueOffset = (next: TransformPreview) => {
        pendingOffset.current = next;
        if (!previewFrame.current) {
            previewFrame.current = requestAnimationFrame(() => {
                previewFrame.current = 0;
                setOffset(pendingOffset.current);
            });
        }
    };
    const resetOffset = () => {
        cancelAnimationFrame(previewFrame.current);
        previewFrame.current = 0;
        pendingOffset.current = undefined;
        setOffset(undefined);
    };
    useEffect(() => () => cancelAnimationFrame(previewFrame.current), []);
    const selectionFrame = useRef<HTMLDivElement>(null);
    const markerScale = markerDisplayScale(measuredWidth, measuredHeight, zoom);
    const framePadding =
        markerMetrics(markerScale, 0, markerPercent).size / 2 + 8;
    const skipBatchClick = useRef(false);
    const batchCount = map.markers.filter((marker) =>
        batchIds.has(marker.id),
    ).length;
    const displayedMap = offset
        ? transformMarkers(map, batchIds, offset.x, offset.y, offset.resize)
        : map;
    const selectionBounds =
        batchMode && !onPlace
            ? markerSelectionBounds(displayedMap, batchIds)
            : undefined;
    const transform = (dx: number, dy: number, resize?: ResizeDirection) => {
        const next = transformMarkers(map, batchIds, dx, dy, resize);
        if (next !== map) onTransformChecks?.(next);
    };
    const drag = useRef<
        | {
              id?: string;
              resize?: ResizeDirection;
              insideSelection: boolean;
              startedAt: number;
              x: number;
              y: number;
              left: number;
              top: number;
              moved: boolean;
          }
        | undefined
    >(undefined);
    const fit = Math.max(
        0.05,
        Math.min(
            (measuredWidth - 48) / map.width,
            (measuredHeight - 48) / map.height,
        ),
    );
    const point = (event: Pick<MouseEvent, 'clientX' | 'clientY'>) => {
        const bounds = stage.current!.getBoundingClientRect();
        return {
            x: Math.round(
                Math.max(
                    0,
                    Math.min(
                        map.width,
                        ((event.clientX - bounds.left) / bounds.width) *
                            map.width,
                    ),
                ),
            ),
            y: Math.round(
                Math.max(
                    0,
                    Math.min(
                        map.height,
                        ((event.clientY - bounds.top) / bounds.height) *
                            map.height,
                    ),
                ),
            ),
        };
    };
    const showMarkerMenu = (
        event: MouseEvent<HTMLElement>,
        marker?: MapMarker,
    ) => {
        if (!onMarkerMenu || onPlace) return;
        event.stopPropagation();
        const frame = selectionFrame.current?.getBoundingClientRect();
        const isBatch =
            batchMode &&
            (marker
                ? batchIds.has(marker.id)
                : Boolean(
                      frame &&
                          event.clientX >= frame.left &&
                          event.clientX <= frame.right &&
                          event.clientY >= frame.top &&
                          event.clientY <= frame.bottom,
                  ));
        onMarkerMenu(
            event,
            isBatch ? batchIds : marker ? new Set([marker.id]) : emptyBatch,
            point(event),
            isBatch,
        );
    };
    const begin = (
        event: PointerEvent,
        id?: string,
        resize?: ResizeDirection,
    ) => {
        if (event.button !== 0) return;
        if (id && !onMove) return;
        skipBatchClick.current = false;
        viewportChanged.current?.();
        event.stopPropagation();
        const element = viewport.current!;
        const frame = selectionFrame.current?.getBoundingClientRect();
        const insideSelection = Boolean(
            frame &&
                event.clientX >= frame.left &&
                event.clientX <= frame.right &&
                event.clientY >= frame.top &&
                event.clientY <= frame.bottom,
        );
        if (insideSelection && !id) event.preventDefault();
        drag.current = {
            id,
            resize,
            insideSelection,
            startedAt: event.timeStamp,
            x: event.clientX,
            y: event.clientY,
            left: element.scrollLeft,
            top: element.scrollTop,
            moved: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
        const current = drag.current;
        if (!current) return;
        const distance = Math.hypot(
            current.x - event.clientX,
            current.y - event.clientY,
        );
        if (
            distance > 3 &&
            (!current.id ||
                event.timeStamp - current.startedAt >= MARKER_DRAG_DELAY)
        )
            current.moved = true;
        if (current.resize) {
            if (current.moved)
                queueOffset({
                    x: (event.clientX - current.x) / (fit * zoom),
                    y: (event.clientY - current.y) / (fit * zoom),
                    resize: current.resize,
                });
            return;
        }
        if (batchMode && !onPlace) {
            if (!current.moved) return;
            if (current.insideSelection) {
                queueOffset({
                    x: (event.clientX - current.x) / (fit * zoom),
                    y: (event.clientY - current.y) / (fit * zoom),
                });
            } else if (!current.id) {
                const bounds = stage.current!.getBoundingClientRect();
                setMarquee({
                    x: Math.min(current.x, event.clientX) - bounds.left,
                    y: Math.min(current.y, event.clientY) - bounds.top,
                    width: Math.abs(event.clientX - current.x),
                    height: Math.abs(event.clientY - current.y),
                });
            }
            return;
        }
        if (current.id) {
            if (!current.moved) return;
            setPreview({ id: current.id, ...point(event) });
            const source = map.markers.find(
                (marker) => marker.id === current.id,
            );
            setDropTarget(
                source?.kind === 'checks'
                    ? closestMarker(event.clientX, event.clientY, current.id)
                    : undefined,
            );
        } else {
            viewport.current!.scrollLeft =
                current.left - event.clientX + current.x;
            viewport.current!.scrollTop =
                current.top - event.clientY + current.y;
        }
    };
    const closestMarker = (x: number, y: number, exclude?: string) =>
        map.markers.find((marker) => {
            if (marker.kind !== 'checks' || marker.id === exclude) return false;
            const button = stage.current?.querySelector(
                `[data-marker-id="${marker.id}"]`,
            );
            const bounds = button?.getBoundingClientRect();
            return (
                bounds &&
                Math.hypot(
                    bounds.x + bounds.width / 2 - x,
                    bounds.y + bounds.height / 2 - y,
                ) < 20
            );
        })?.id;
    const end = (event: PointerEvent) => {
        const current = drag.current;
        if (!current) return;
        const moved =
            current.moved ||
            (!current.id &&
                Math.hypot(
                    current.x - event.clientX,
                    current.y - event.clientY,
                ) > 3);
        if (current.resize) {
            if (moved)
                transform(
                    (event.clientX - current.x) / (fit * zoom),
                    (event.clientY - current.y) / (fit * zoom),
                    current.resize,
                );
        } else if (batchMode && !onPlace) {
            skipBatchClick.current = moved;
            if (current.insideSelection) {
                if (moved)
                    transform(
                        (event.clientX - current.x) / (fit * zoom),
                        (event.clientY - current.y) / (fit * zoom),
                    );
            } else if (!current.id) {
                const bounds = stage.current!.getBoundingClientRect();
                const ids = map.markers
                    .filter((marker) => {
                        const x =
                            bounds.left + (marker.x / map.width) * bounds.width;
                        const y =
                            bounds.top +
                            (marker.y / map.height) * bounds.height;
                        return (
                            moved &&
                            x >= Math.min(current.x, event.clientX) &&
                            x <= Math.max(current.x, event.clientX) &&
                            y >= Math.min(current.y, event.clientY) &&
                            y <= Math.max(current.y, event.clientY)
                        );
                    })
                    .map((marker) => marker.id);
                onBatchChange?.(new Set(ids));
            }
        } else if (current.id && moved) {
            const position = point(event);
            const source = map.markers.find(
                (marker) => marker.id === current.id,
            );
            onMove?.(
                current.id,
                position.x,
                position.y,
                source?.kind === 'checks'
                    ? closestMarker(event.clientX, event.clientY, current.id)
                    : undefined,
            );
        } else if (!current.id && !moved) {
            if (!onPlace) onBackgroundClick?.();
            const bounds = stage.current!.getBoundingClientRect();
            if (
                event.clientX >= bounds.left &&
                event.clientX <= bounds.right &&
                event.clientY >= bounds.top &&
                event.clientY <= bounds.bottom
            ) {
                const position = point(event);
                onPlace?.(position.x, position.y);
            }
        }
        drag.current = undefined;
        setPreview(undefined);
        setDropTarget(undefined);
        setMarquee(undefined);
        resetOffset();
    };
    return (
        <section className={styles.canvas} aria-label={`Map: ${map.name}`}>
            <div
                className={styles.mapToolbar}
                data-centered-title={navigation ? true : undefined}
            >
                {navigation}
                <h2 title={navigation ? map.name : undefined}>{map.name}</h2>
                <div className={styles.actions}>
                    {onTransformChecks && (
                        <TooltipButton
                            type="button"
                            aria-label="Select map markers"
                            tooltip="Select map markers"
                            aria-pressed={batchMode && !onPlace}
                            disabled={Boolean(onPlace)}
                            onClick={() => {
                                if (!batchMode) onBackgroundClick?.();
                                onBatchChange?.(
                                    batchMode ? undefined : new Set(),
                                );
                            }}
                        >
                            <Icon name="object-group" />
                        </TooltipButton>
                    )}
                    {batchMode && !onPlace && (
                        <output
                            className={styles.selectionCount}
                            aria-label="Selected map markers"
                        >
                            {batchCount} {batchCount > 1 ? 'markers' : 'marker'}{' '}
                            selected
                        </output>
                    )}
                    {transferPreview && (
                        <>
                            <TooltipButton
                                type="button"
                                tooltip="Place at map center"
                                aria-label="Place at map center"
                                onClick={() =>
                                    onPlace?.(map.width / 2, map.height / 2)
                                }
                            >
                                <Icon name="check" />
                            </TooltipButton>
                            <TooltipButton
                                type="button"
                                tooltip="Cancel move"
                                aria-label="Cancel move"
                                onClick={onCancelTransfer}
                            >
                                <Icon name="times" />
                            </TooltipButton>
                        </>
                    )}
                    {beforeZoom}
                    <MapRangeControl
                        label="Marker size"
                        sliderLabel="Marker size percentage"
                        value={markerPercent}
                        min={MIN_MARKER_PERCENT}
                        max={MAX_MARKER_PERCENT}
                        onChange={(value) => {
                            setMarkerPercent(value);
                            viewportChanged.current?.();
                            try {
                                localStorage.setItem(
                                    MARKER_SIZE_PREFERENCE,
                                    String(value),
                                );
                            } catch {
                                /* Optional preference. */
                            }
                        }}
                    >
                        <Icon name="expand-arrows-alt" />
                    </MapRangeControl>
                    <MapRangeControl
                        label="Map zoom"
                        sliderLabel="Zoom level"
                        value={Math.round(zoom * 100)}
                        min={MIN_ZOOM * 100}
                        max={MAX_ZOOM * 100}
                        onChange={(value) => changeZoom(value / 100, true)}
                    >
                        <span className={styles.mapZoomValue}>
                            {Math.round(zoom * 100)}%
                        </span>
                    </MapRangeControl>
                    <TooltipButton
                        type="button"
                        tooltip="Fit map"
                        aria-label="Fit map"
                        onClick={() => {
                            changeZoom(1);
                            if (viewport.current)
                                viewport.current.scrollTo(0, 0);
                        }}
                    >
                        <Icon name="expand" />
                    </TooltipButton>
                </div>
            </div>
            <div className={styles.canvasArea}>
                <div
                    className={`${styles.viewport} ${batchMode && !onPlace ? styles.marqueeMode : ''} ${transferPreview ? styles.transferActive : ''}`}
                    ref={viewport}
                    data-testid="map-viewport"
                    onDragOver={(event) => {
                        if (
                            !transferPreview &&
                            onDropCheck &&
                            event.dataTransfer.types.includes(
                                'application/x-sshd-check',
                            )
                        )
                            event.preventDefault();
                    }}
                    onDrop={(event) => {
                        const payload = event.dataTransfer.getData(
                            'application/x-sshd-check',
                        );
                        if (transferPreview || !payload || !onDropCheck) return;
                        event.preventDefault();
                        const bounds = stage.current!.getBoundingClientRect();
                        onDropCheck(
                            payload,
                            Math.max(
                                0,
                                Math.min(
                                    map.width,
                                    ((event.clientX - bounds.left) /
                                        bounds.width) *
                                        map.width,
                                ),
                            ),
                            Math.max(
                                0,
                                Math.min(
                                    map.height,
                                    ((event.clientY - bounds.top) /
                                        bounds.height) *
                                        map.height,
                                ),
                            ),
                            closestMarker(event.clientX, event.clientY),
                        );
                    }}
                    onPointerDown={(event) => begin(event)}
                    onPointerMove={(event) => {
                        if (transferPreview && !drag.current && stage.current) {
                            const bounds =
                                stage.current.getBoundingClientRect();
                            if (
                                event.clientX >= bounds.left &&
                                event.clientX <= bounds.right &&
                                event.clientY >= bounds.top &&
                                event.clientY <= bounds.bottom
                            )
                                setTransferPoint(point(event));
                        }
                        move(event);
                    }}
                    onPointerUp={end}
                    onPointerCancel={() => {
                        drag.current = undefined;
                        setPreview(undefined);
                        setMarquee(undefined);
                        resetOffset();
                        setDropTarget(undefined);
                    }}
                >
                    <div
                        className={styles.stage}
                        ref={stage}
                        data-testid="map-stage"
                        onContextMenu={
                            onMarkerMenu
                                ? (event) => showMarkerMenu(event)
                                : undefined
                        }
                        style={{
                            width: map.width * fit * zoom,
                            height: map.height * fit * zoom,
                        }}
                    >
                        <img
                            src={images[map.image]}
                            alt={map.name}
                            draggable={false}
                        />
                        {transferGhosts?.map((marker) => {
                            const size = markerMetrics(
                                markerScale,
                                0,
                                markerPercent,
                                marker.kind === 'checks'
                                    ? CHECK_MARKER_SCALE
                                    : 1,
                            ).size;
                            return (
                                <span
                                    key={marker.id}
                                    aria-hidden="true"
                                    data-transfer-marker={marker.id}
                                    className={`${styles.marker} ${styles.transferGhost} ${marker.kind === 'link' ? styles.linkMarker : ''}`}
                                    style={{
                                        left: `${(marker.x / map.width) * 100}%`,
                                        top: `${(marker.y / map.height) * 100}%`,
                                        width: size,
                                        height: size,
                                        minHeight: size,
                                    }}
                                >
                                    {marker.kind === 'link' && (
                                        <Icon name="arrow-right" />
                                    )}
                                </span>
                            );
                        })}
                        {marquee && (
                            <div
                                className={styles.marquee}
                                style={{
                                    left: marquee.x,
                                    top: marquee.y,
                                    width: marquee.width,
                                    height: marquee.height,
                                }}
                            />
                        )}
                        {selectionBounds && !marquee && (
                            <div
                                className={`${styles.marquee} ${styles.selectionFrame}`}
                                ref={selectionFrame}
                                data-testid="map-selection-frame"
                                style={{
                                    left:
                                        selectionBounds.left * fit * zoom -
                                        framePadding,
                                    top:
                                        selectionBounds.top * fit * zoom -
                                        framePadding,
                                    width:
                                        (selectionBounds.right -
                                            selectionBounds.left) *
                                            fit *
                                            zoom +
                                        framePadding * 2,
                                    height:
                                        (selectionBounds.bottom -
                                            selectionBounds.top) *
                                            fit *
                                            zoom +
                                        framePadding * 2,
                                }}
                            >
                                {batchCount > 1 &&
                                    resizeHandles.map((handle) => {
                                        const label = `Resize selection: ${handle.side}`;
                                        return (
                                            <button
                                                key={handle.side}
                                                type="button"
                                                className={styles.resizeHandle}
                                                aria-label={label}
                                                title={label}
                                                style={{
                                                    left: `${(handle.x + 1) * 50}%`,
                                                    top: `${(handle.y + 1) * 50}%`,
                                                    cursor: `${handle.cursor}-resize`,
                                                }}
                                                onPointerDown={(event) =>
                                                    begin(
                                                        event,
                                                        undefined,
                                                        handle,
                                                    )
                                                }
                                                onKeyDown={(event) => {
                                                    const x =
                                                        handle.x === 0
                                                            ? 0
                                                            : event.key ===
                                                                'ArrowRight'
                                                              ? 1
                                                              : event.key ===
                                                                  'ArrowLeft'
                                                                ? -1
                                                                : 0;
                                                    const y =
                                                        handle.y === 0
                                                            ? 0
                                                            : event.key ===
                                                                'ArrowDown'
                                                              ? 1
                                                              : event.key ===
                                                                  'ArrowUp'
                                                                ? -1
                                                                : 0;
                                                    if (!x && !y) return;
                                                    event.preventDefault();
                                                    const step =
                                                        (event.shiftKey
                                                            ? 10
                                                            : 1) /
                                                        (fit * zoom);
                                                    transform(
                                                        x * step,
                                                        y * step,
                                                        handle,
                                                    );
                                                }}
                                            />
                                        );
                                    })}
                            </div>
                        )}
                        {displayedMap.markers.map((marker) => {
                            const batchSelected =
                                batchMode &&
                                !onPlace &&
                                batchIds.has(marker.id);
                            const era =
                                marker.kind === 'checks'
                                    ? markerEra(checkEras, marker.checkIds)
                                    : undefined;
                            const metrics = markerMetrics(
                                markerScale,
                                marker.kind === 'checks'
                                    ? (counts[marker.id] ??
                                          marker.checkIds.length)
                                    : 0,
                                markerPercent,
                                marker.kind === 'checks'
                                    ? CHECK_MARKER_SCALE
                                    : 1,
                            );
                            const completed =
                                marker.kind === 'checks' &&
                                states[marker.id] === 'done';
                            const size = completed
                                ? metrics.size * COMPLETED_MARKER_SCALE
                                : metrics.size;
                            const showCount =
                                marker.kind === 'checks' && !completed;
                            return states[marker.id] === 'empty' ? null : (
                                <button
                                    type="button"
                                    key={marker.id}
                                    className={`${styles.marker} ${marker.kind === 'link' ? styles.linkMarker : ''} ${selected === marker.id ? styles.selectedMarker : ''} ${dropTarget === marker.id ? styles.dropTarget : ''}`}
                                    data-status={
                                        states[marker.id] ?? 'available'
                                    }
                                    data-marker-id={marker.id}
                                    data-check-era={era}
                                    data-batch-selected={
                                        batchSelected || undefined
                                    }
                                    data-count-visible={showCount}
                                    aria-label={marker.label}
                                    tabIndex={transferPreview ? -1 : undefined}
                                    onDoubleClick={(event) => {
                                        if (
                                            !batchMode &&
                                            !transferPreview &&
                                            marker.kind === 'link' &&
                                            onNavigateLink
                                        ) {
                                            event.stopPropagation();
                                            onNavigateLink(marker);
                                        }
                                    }}
                                    onContextMenu={(event) => {
                                        if (onMarkerMenu) {
                                            showMarkerMenu(event, marker);
                                        } else if (
                                            !batchMode &&
                                            !transferPreview &&
                                            marker.kind === 'link' &&
                                            onNavigateLink
                                        ) {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            onNavigateLink(marker);
                                        }
                                    }}
                                    aria-pressed={
                                        batchMode && !onPlace
                                            ? batchSelected
                                            : selected === marker.id
                                    }
                                    title={
                                        onHover
                                            ? undefined
                                            : (markerTitles?.[marker.id] ??
                                              `${marker.label}${counts[marker.id] !== undefined ? ` · ${counts[marker.id]} remaining` : ''}`)
                                    }
                                    onPointerEnter={(event) => {
                                        if (!drag.current)
                                            onHover?.(
                                                marker,
                                                event.currentTarget.getBoundingClientRect(),
                                            );
                                    }}
                                    onPointerLeave={onLeave}
                                    onFocus={(event) =>
                                        onHover?.(
                                            marker,
                                            event.currentTarget.getBoundingClientRect(),
                                        )
                                    }
                                    onBlur={onLeave}
                                    style={{
                                        width: size,
                                        height: size,
                                        minHeight: size,
                                        fontSize:
                                            marker.kind === 'link'
                                                ? Math.max(
                                                      4,
                                                      metrics.size * 0.45,
                                                  )
                                                : metrics.fontSize,
                                        borderWidth: size < 18 ? 1 : 2,
                                        borderRadius:
                                            marker.kind === 'link'
                                                ? '50%'
                                                : Math.min(5, size * 0.18),
                                        left: `${((preview?.id === marker.id ? preview.x : marker.x) / map.width) * 100}%`,
                                        top: `${((preview?.id === marker.id ? preview.y : marker.y) / map.height) * 100}%`,
                                    }}
                                    onPointerDown={(event) => {
                                        event.stopPropagation();
                                        begin(event, marker.id);
                                    }}
                                    onPointerMove={(event) => {
                                        event.stopPropagation();
                                        move(event);
                                    }}
                                    onPointerUp={(event) => {
                                        event.stopPropagation();
                                        end(event);
                                    }}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        if (batchMode && !onPlace) {
                                            if (
                                                !skipBatchClick.current ||
                                                event.detail === 0
                                            ) {
                                                const next = new Set(batchIds);
                                                if (next.has(marker.id))
                                                    next.delete(marker.id);
                                                else next.add(marker.id);
                                                onBatchChange?.(next);
                                            }
                                            return;
                                        }
                                        if (transferPreview) return;
                                        onSelect(
                                            marker,
                                            event.currentTarget.getBoundingClientRect(),
                                        );
                                    }}
                                >
                                    {marker.kind === 'link' ? (
                                        <Icon name="arrow-right" />
                                    ) : showCount ? (
                                        metrics.label
                                    ) : null}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}
