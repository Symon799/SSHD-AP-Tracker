import { useEffect, useMemo, useState } from 'react';
import { useSelector, useStore } from 'react-redux';
import { Navigate, Route, Routes, useMatch } from 'react-router-dom';
import LoadingStatus from '../additionalComponents/LoadingStatus';
import { useIsApConnected } from '../archipelago/ClientHooks';
import { DragAndDropContext } from '../dragAndDrop/DragAndDrop';
import EntranceTracker from '../entranceTracker/EntranceTracker';
import { loadRemoteLogic } from '../loader/LogicLoader';
import { isLogicLoadedSelector, logicSelector } from '../logic/Selectors';
import { loadLogic } from '../logic/Slice';
import Options from '../options/Options';
import { defaultSettings } from '../permalink/Settings';
import { type RootState, useAppDispatch } from '../store/Store';
import { MakeTooltipsAvailable } from '../tooltips/TooltipHooks';
import { TrackerContents } from '../Tracker';
import { exitsByIdSelector } from '../tracker/Selectors';
import { acceptSettings } from '../tracker/Slice';
import { loadDefaultDocument } from './defaultPack';
import { applyDefaultPackEntrances } from './defaultPackEntrances';
import { loadDocument, useMapDocument } from './documentStore';
import OfflinePreview from './OfflinePreview';
import type { MapDocument } from './pack';
import PackEditor from './PackEditor';
import PackViewer from './PackViewer';

type InitialDocument = {
    document: MapDocument;
    fromDraft: boolean;
    draftError?: string;
};

const previewConnect = '/v2/editor/preview/connect';
const previewPath = '/v2/editor/preview';

function MapTracker({
    document,
    editorPreview = false,
    presetControl,
    syncArchipelago = true,
}: {
    document: MapDocument;
    editorPreview?: boolean;
    presetControl?: React.ReactNode;
    syncArchipelago?: boolean;
}) {
    const [entrancesOpen, setEntrancesOpen] = useState(false);
    const [requestedExit, setRequestedExit] = useState<string>();
    const openEntrances = (exitId?: string) => {
        setRequestedExit(exitId);
        setEntrancesOpen(true);
    };
    const exits = useSelector(exitsByIdSelector);
    const [requestedMap, setRequestedMap] = useState<{ id: string }>();
    const [notice, setNotice] = useState('');
    const goToExit = (id: string) => {
        const entrance = exits[id]?.entrance?.id;
        const target = document.pack.maps.find((map) =>
            map.entranceIds.includes(entrance ?? ''),
        );
        if (target) {
            setRequestedMap({ id: target.id });
            setNotice('');
        } else
            setNotice(
                'This destination has no map placement in the current pack.',
            );
        setEntrancesOpen(false);
    };
    return (
        <MakeTooltipsAvailable>
            <DragAndDropContext>
                <TrackerContents
                    syncArchipelago={syncArchipelago}
                    openTools={() => setEntrancesOpen(true)}
                    renderLayout={
                        <PackViewer
                            document={document}
                            onEntrances={openEntrances}
                            requestedMap={requestedMap}
                            notice={notice}
                            trackingPaused={entrancesOpen}
                            editorPreview={editorPreview}
                            connectPath={
                                editorPreview ? previewConnect : '/v2/connect'
                            }
                            presetControl={presetControl}
                        />
                    }
                />
                <EntranceTracker
                    open={entrancesOpen}
                    onOpenChange={setEntrancesOpen}
                    onGoToExit={goToExit}
                    initialExitId={requestedExit ?? ''}
                    syncArchipelago={syncArchipelago}
                />
            </DragAndDropContext>
        </MakeTooltipsAvailable>
    );
}

function Workspace({ initial }: { initial: InitialDocument }) {
    const { areaGraph } = useSelector(logicSelector);
    const activeDocument = useMemo(
        () =>
            initial.fromDraft
                ? initial.document
                : {
                      ...initial.document,
                      pack: applyDefaultPackEntrances(
                          initial.document.pack,
                          areaGraph,
                      ),
                  },
        [initial, areaGraph],
    );
    const store = useMapDocument(
        activeDocument,
        initial.fromDraft,
        initial.draftError,
    );
    return (
        <MakeTooltipsAvailable>
            <DragAndDropContext>
                <Routes>
                    <Route
                        path="preview/connect"
                        element={<Options trackerPath={previewPath} />}
                    />
                    <Route
                        index
                        element={
                            <PackEditor
                                store={store}
                                loadDefault={async () => {
                                    if (!initial.fromDraft)
                                        return activeDocument;
                                    const next = await loadDefaultDocument();
                                    return {
                                        ...next,
                                        pack: applyDefaultPackEntrances(
                                            next.pack,
                                            areaGraph,
                                        ),
                                    };
                                }}
                            />
                        }
                    />
                    <Route
                        path="preview"
                        element={
                            <OfflinePreview>
                                {(presetControl, preview) => (
                                    <MapTracker
                                        document={store.document}
                                        editorPreview
                                        presetControl={presetControl}
                                        syncArchipelago={!preview}
                                    />
                                )}
                            </OfflinePreview>
                        }
                    />
                    <Route
                        path="*"
                        element={<Navigate to="/v2/editor" replace />}
                    />
                </Routes>
            </DragAndDropContext>
        </MakeTooltipsAvailable>
    );
}

function EditorWorkspace() {
    const connecting = Boolean(useMatch(previewConnect));
    const loaded = useSelector(isLogicLoadedSelector);
    const dispatch = useAppDispatch();
    const store = useStore<RootState>();
    const [error, setError] = useState('');
    const [initial, setInitial] = useState<InitialDocument>();
    useEffect(() => {
        if (connecting || initial) return;
        let active = true;
        const startup = async () => {
            let draftError: string | undefined;
            const draft = await loadDocument().catch((cause: unknown) => {
                draftError = String(cause);
            });
            if (!active) return;
            if (draft) setInitial({ document: draft, fromDraft: true });
            else {
                const document = await loadDefaultDocument();
                if (active)
                    setInitial({ document, fromDraft: false, draftError });
            }
        };
        void startup().catch((cause: unknown) => {
            if (active) setError(String(cause));
        });
        return () => {
            active = false;
        };
    }, [connecting, initial]);
    useEffect(() => {
        if (connecting || loaded) return;
        let active = true;
        loadRemoteLogic({ type: 'localSshd' })
            .then(([logic, options, presets, remoteName]) => {
                if (!active) return;
                dispatch(
                    loadLogic({
                        logic,
                        options,
                        presets,
                        remote: { type: 'localSshd' },
                        remoteName,
                    }),
                );
                dispatch(
                    acceptSettings({
                        settings: {
                            ...defaultSettings(options),
                            ...store.getState().tracker.settings,
                        },
                    }),
                );
            })
            .catch((cause: unknown) => {
                if (active) setError(String(cause));
            });
        return () => {
            active = false;
        };
    }, [connecting, loaded, dispatch, store]);
    if (connecting && (!loaded || !initial))
        return <Options trackerPath={previewPath} />;
    if (!loaded || !initial)
        return (
            <LoadingStatus
                error={Boolean(error)}
                message={
                    error ||
                    (!loaded
                        ? 'Loading SSHD catalogue…'
                        : 'Loading default map pack…')
                }
            />
        );
    return <Workspace initial={initial} />;
}

function PublishedPackTracker() {
    const { areaGraph } = useSelector(logicSelector);
    const [source, setSource] = useState<MapDocument>();
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;
        void loadDefaultDocument().then(
            (document) => {
                if (active) setSource(document);
            },
            (cause: unknown) => {
                if (active) setError(String(cause));
            },
        );
        return () => {
            active = false;
        };
    }, []);
    const document = useMemo(
        () =>
            source && {
                ...source,
                pack: applyDefaultPackEntrances(source.pack, areaGraph),
            },
        [source, areaGraph],
    );
    if (!document)
        return (
            <LoadingStatus
                error={Boolean(error)}
                message={error || 'Loading default map pack…'}
            />
        );
    return <MapTracker document={document} />;
}

function PublicTracker() {
    const connected = useIsApConnected();
    const loaded = useSelector(isLogicLoadedSelector);
    if (!connected || !loaded) return <Navigate to="/v2/connect" replace />;
    return <PublishedPackTracker />;
}

export default function V2App() {
    return (
        <Routes>
            <Route index element={<PublicTracker />} />
            <Route path="connect" element={<Options trackerPath="/v2" />} />
            <Route path="editor/*" element={<EditorWorkspace />} />
            <Route path="*" element={<Navigate to="/v2" replace />} />
        </Routes>
    );
}
