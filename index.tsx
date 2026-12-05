import "./styles.css";

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import * as DataStore from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { copyWithToast, insertTextIntoChatInputBox } from "@utils/discord";
import definePlugin, { OptionType } from "@utils/types";
import { findStoreLazy } from "@webpack";
import { closeModal, Menu, openModal, showToast, useEffect, useMemo, useState } from "@webpack/common";

const DraftStore = findStoreLazy("DraftStore");
const KEY = "SavedTexts_v1";

interface Entry {
    id: string;
    title?: string;
    text: string;
    favorite: boolean;
    createdAt: number;
}



function DataTools() {
    const exportAll = async () => {
        const entries = await loadAll();
        const blob = new Blob(
            [JSON.stringify({ app: "SavedTexts", version: 1, entries }, null, 2)],
            { type: "application/json" }
        );
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `savedtexts-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast({ text: `${entries.length} texts exported`, variant: "success" });
    };

    const importAll = () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,application/json";
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const data = JSON.parse(await file.text());
                const raw = Array.isArray(data) ? data : data?.entries;
                if (!Array.isArray(raw)) throw new Error("Invalid format");

                const list = await loadAll();
                const known = new Set(list.map(e => e.text));
                let added = 0;
                for (const r of raw) {
                    const text = typeof r?.text === "string" ? r.text.trim() : "";
                    if (!text || known.has(text)) continue;
                    known.add(text);
                    list.push({
                        id: crypto.randomUUID(),
                        title: typeof r.title === "string" ? r.title : undefined,
                        text,
                        favorite: !!r.favorite,
                        createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now()
                    });
                    added++;
                }
                await saveAll(list);
                showToast({ text: `${added} texts imported`, variant: "success" });
            } catch {
                showToast({ text: "Import failed: invalid file" } as any);
            }
        };
        input.click();
    };

    return (
        <div className="vc-st-datatools">
            <div className="vc-st-datatools-text">
                Back up your saved texts to a file or load them from one. Texts that already exist are skipped on import.
            </div>
            <div className="vc-st-datatools-buttons">
                <Button size="small" onClick={exportAll}>Export</Button>
                <Button size="small" variant="secondary" onClick={importAll}>Import</Button>
            </div>
        </div>
    );
}

const settings = definePluginSettings({
    showPreview: {
        type: OptionType.BOOLEAN,
        description: "Show message preview in the popup",
        default: true
    },
    dataTools: {
        type: OptionType.COMPONENT,
        component: DataTools
    }
});



async function loadAll(): Promise<Entry[]> {
    return (await DataStore.get<Entry[]>(KEY)) ?? [];
}

async function saveAll(list: Entry[]) {
    await DataStore.set(KEY, list);
}

async function addEntry(raw: string): Promise<boolean> {
    const text = raw.trim();
    if (!text) {
        showToast({ text: "Nothing to save" } as any);
        return false;
    }
    const list = await loadAll();
    if (list.some(e => e.text === text)) {
        showToast({ text: "This text is already saved" } as any);
        return false;
    }

    list.unshift({ id: crypto.randomUUID(), text, favorite: false, createdAt: Date.now() });
    await saveAll(list);
    showToast({ text: "Text saved", variant: "success" });
    return true;
}

function getDraftText(channelId: string): string {
    try {
        const draft = DraftStore.getDraft(channelId, 0);
        if (typeof draft === "string" && draft.trim()) return draft;
    } catch { /* ignore */ }
    return document.querySelector<HTMLElement>('[class*="textArea"] [role="textbox"]')?.innerText ?? "";
}



const BookmarkIcon = ({ className }: { className?: string; }) => (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <path d="M6 2h12a1 1 0 0 1 1 1v19l-7-4-7 4V3a1 1 0 0 1 1-1z" />
    </svg>
);

const StarIcon = ({ filled }: { filled: boolean; }) => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z" />
    </svg>
);

const SearchIcon = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5L21 21" />
    </svg>
);

const GripIcon = () => (
    <svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor">
        <circle cx="4" cy="4" r="1.5" /><circle cx="10" cy="4" r="1.5" />
        <circle cx="4" cy="9" r="1.5" /><circle cx="10" cy="9" r="1.5" />
        <circle cx="4" cy="14" r="1.5" /><circle cx="10" cy="14" r="1.5" />
    </svg>
);

const CloseIcon = () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
    </svg>
);



function SavedModal({ channelId, onClose }: { channelId: string; onClose: () => void; }) {
    const { showPreview } = settings.use(["showPreview"]);

    const [items, setItems] = useState<Entry[]>([]);
    const [query, setQuery] = useState("");
    const [onlyFav, setOnlyFav] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [dragId, setDragId] = useState<string | null>(null);
    const [overId, setOverId] = useState<string | null>(null);

    useEffect(() => {
        loadAll().then(setItems);
    }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, []);

    const update = (next: Entry[]) => {
        setItems(next);
        saveAll(next);
    };

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return items.filter(e =>
            (!onlyFav || e.favorite) &&
            (!q || e.text.toLowerCase().includes(q) || (e.title ?? "").toLowerCase().includes(q))
        );
    }, [items, query, onlyFav]);

    const selected = items.find(e => e.id === selectedId) ?? null;

    const insert = (e: Entry) => {
        insertTextIntoChatInputBox(e.text);
        onClose();
    };

    const toggleFav = (id: string) =>
        update(items.map(e => (e.id === id ? { ...e, favorite: !e.favorite } : e)));

    const setTitle = (id: string, title: string) =>
        update(items.map(e => (e.id === id ? { ...e, title } : e)));

    const remove = (id: string) => {
        update(items.filter(e => e.id !== id));
        if (selectedId === id) setSelectedId(null);
    };


    const moveItem = (fromId: string, toId: string) => {
        if (fromId === toId) return;
        const next = [...items];
        const from = next.findIndex(e => e.id === fromId);
        const to = next.findIndex(e => e.id === toId);
        if (from < 0 || to < 0) return;
        next.splice(to, 0, next.splice(from, 1)[0]);
        update(next);
    };

    const saveDraft = async () => {
        if (await addEntry(getDraftText(channelId))) setItems(await loadAll());
    };

    return (
        <div
            className="vc-st-overlay"

            onMouseDown={e => {
                e.stopPropagation();
                if (e.target === e.currentTarget) onClose();
            }}
            onMouseUp={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
        >
            <div className="vc-st-window" aria-label="Saved Texts">
                <div className="vc-st-header">
                    <h2>Saved Texts</h2>
                    <button className="vc-st-close" title="Close" onClick={onClose}>
                        <CloseIcon />
                    </button>
                </div>

                <div className="vc-st-root">
                    <div className="vc-st-top">
                        <div className="vc-st-search">
                            <SearchIcon />
                            <input
                                placeholder="Search"
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                            />
                            {query && (
                                <button className="vc-st-clear" title="Clear search" onClick={() => setQuery("")}>✕</button>
                            )}
                        </div>
                        <Button size="small" variant="primary" onClick={saveDraft}>
                            <span className="vc-st-btnicon">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                                    <path d="M12 5v14M5 12h14" />
                                </svg>
                                Save current text
                            </span>
                        </Button>
                    </div>

                    <div className="vc-st-layout" data-preview={showPreview}>
                        <div className="vc-st-left">
                            <div className="vc-st-tabs">
                                <Button size="small" variant={!onlyFav ? "primary" : "secondary"} onClick={() => setOnlyFav(false)}>
                                    All
                                </Button>
                                <Button size="small" variant={onlyFav ? "primary" : "secondary"} onClick={() => setOnlyFav(true)}>
                                    Favorites
                                </Button>
                            </div>

                            <div className="vc-st-list">
                                {filtered.length === 0 && (
                                    <div className="vc-st-empty">
                                        {items.length === 0
                                            ? "Nothing saved yet. Right click a message or save the text from your chat box."
                                            : "No results"}
                                    </div>
                                )}
                                {filtered.map(e => {
                                    const flat = e.text.replace(/\s+/g, " ");
                                    return (
                                        <div
                                            key={e.id}
                                            className="vc-st-item"
                                            data-selected={e.id === selectedId}
                                            data-over={overId === e.id && dragId !== e.id}
                                            data-dragging={dragId === e.id}
                                            draggable
                                            onDragStart={ev => {
                                                setDragId(e.id);
                                                ev.dataTransfer.setData("text/plain", e.id);
                                                ev.dataTransfer.effectAllowed = "move";
                                            }}
                                            onDragOver={ev => {
                                                ev.preventDefault();
                                                if (overId !== e.id) setOverId(e.id);
                                            }}
                                            onDrop={ev => {
                                                ev.preventDefault();
                                                if (dragId) moveItem(dragId, e.id);
                                                setDragId(null);
                                                setOverId(null);
                                            }}
                                            onDragEnd={() => {
                                                setDragId(null);
                                                setOverId(null);
                                            }}
                                            onClick={() => setSelectedId(e.id)}
                                            onDoubleClick={() => insert(e)}
                                        >
                                            <span className="vc-st-grip" title="Drag to reorder"><GripIcon /></span>
                                            <div className="vc-st-main">
                                                <span className="vc-st-title">{e.title?.trim() || flat}</span>
                                                {e.title?.trim() && <span className="vc-st-sub">{flat}</span>}
                                            </div>
                                            <button
                                                className="vc-st-star"
                                                data-active={e.favorite}
                                                title="Favorite"
                                                onClick={ev => { ev.stopPropagation(); toggleFav(e.id); }}
                                            >
                                                <StarIcon filled={e.favorite} />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="vc-st-right">
                            <div className="vc-st-label">Title</div>
                            <input
                                className="vc-st-titleinput"
                                disabled={!selected}
                                placeholder={selected ? "Add a title (optional)" : "Select a text on the left"}
                                value={selected?.title ?? ""}
                                onChange={e => selected && setTitle(selected.id, e.target.value)}
                            />

                            {showPreview ? (
                                <>
                                    <div className="vc-st-label">Preview</div>
                                    <pre className="vc-st-preview">
                                        {selected ? selected.text : "Select a text on the left"}
                                    </pre>
                                </>
                            ) : (
                                <div className="vc-st-spacer" />
                            )}

                            <div className="vc-st-actions">
                                <Button size="small" disabled={!selected} onClick={() => selected && insert(selected)}>
                                    Insert
                                </Button>
                                <Button size="small" disabled={!selected} variant="secondary" onClick={() => selected && copyWithToast(selected.text, "Copied")}>
                                    Copy
                                </Button>
                                <Button size="small" disabled={!selected} variant="dangerSecondary" onClick={() => selected && remove(selected.id)}>
                                    Delete
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

function openSavedModal(channelId: string) {
    const key: string = openModal(() => (
        <SavedModal channelId={channelId} onClose={() => closeModal(key)} />
    )) as any;
}



const SavedButton: ChatBarButtonFactory = ({ channel, isMainChat }) => {

    const isGroupDm = (channel as any)?.type === 3;
    if (!isMainChat && !isGroupDm) return null;
    return (
        <ChatBarButton
            tooltip="Saved Texts"
            onClick={() => openSavedModal(channel.id)}
        >
            <BookmarkIcon />
        </ChatBarButton>
    );
};



const messageCtxPatch: NavContextMenuPatchCallback = (children, { message }) => {
    if (!message?.content) return;

    const selection = window.getSelection()?.toString().trim();
    const text = selection || message.content;

    children.push(
        <Menu.MenuSeparator />,
        <Menu.MenuItem
            id="vc-saved-texts-add"
            label={selection ? "Save selection permanently" : "Save text permanently"}
            icon={BookmarkIcon}
            action={() => addEntry(text)}
        />
    );
};

export default definePlugin({
    name: "SavedTexts",
    description: "Popup with saved texts, search, favorites, titles, sorting and preview. Save via right click, the three dots menu or from your chat box.",

    authors: [{ name: "Horror.69", id: 1028382376058962040n }],
    settings,


    contextMenus: {
        "message": messageCtxPatch,
        "message-actions": messageCtxPatch
    },

    chatBarButton: {
        icon: BookmarkIcon,
        render: SavedButton
    }
});