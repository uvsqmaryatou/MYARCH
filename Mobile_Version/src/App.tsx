import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";

declare global {
  interface Window { io?: (url: string, options: Record<string, unknown>) => any; }
}

type Page =
  | "home"
  | "collections"
  | "archive"
  | "look"
  | "mirror"
  | "scan"
  | "profile"
  | "wardrobe"
  | "browse"
  | "recommended"
  | "fashion";

const A = "/assets/";
const runway = `${A}4c00d.png`;
const modelA = `${A}0aec7.png`;
const modelB = `${A}c8811.png`;
const boots = `${A}3e3f3.png`;
const coat = `${A}4fee6.png`;
const top = `${A}f07b2.png`;
const blazer = `${A}c3d31.png`;
const trousers = `${A}bee05.png`;
const sandals = `${A}4baf3.png`;
const streetA = `${A}street-style-a.jpg`;
const streetB = `${A}street-style-b.jpg`;
const streetC = `${A}street-style-c.jpg`;

type MirrorItem = { id: string; name: string; category: string; slot?: string; color: string; image: string; designer?: string; price?: string | number };
type MirrorState = { source?: string; selectedItems: MirrorItem[]; cameraRequested?: boolean; launch?: boolean; updatedAt?: number; outfitIndex?: number };
type ArchiveEntity = { id: string; type: string; name: string; image: string; [key: string]: any };
type ArchiveBoard = { id: string; name: string; itemIds: string[] };
type ArchiveUserState = { likedIds: string[]; savedItemIds: string[]; wardrobeItemIds: string[]; savedLooks: any[]; boards: ArchiveBoard[] };
const emptyUserState: ArchiveUserState = { likedIds: [], savedItemIds: [], wardrobeItemIds: [], savedLooks: [], boards: [] };

const SearchContext = createContext({
  query: "",
  setQuery: (_value: string) => {},
  search: (_value: string) => {},
});

const NavigationContext = createContext({
  back: () => {},
  canGoBack: false,
});

function Header({ go }: { go: (page: Page) => void }) {
  const { query, setQuery, search } = useContext(SearchContext);
  const { back, canGoBack } = useContext(NavigationContext);
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const isScrolled = window.scrollY > 36;
      setScrolled(isScrolled);
      if (!isScrolled) setSearchOpen(false);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    search(query);
    setSearchOpen(false);
  };

  return (
    <header className={`app-header ${scrolled ? "is-scrolled" : ""}`}>
      <div className="header-main">
        <div className="header-identity">
          {canGoBack && (
            <button className="back-icon" onClick={back} aria-label="Go back">
              ←
            </button>
          )}
          <button className="brand" onClick={() => go("home")}>
            THE ARCHIVE
          </button>
        </div>
        <nav className="header-actions" aria-label="Navigation">
          {scrolled && (
            <button
              className="search-icon"
              onClick={() => setSearchOpen((open) => !open)}
              aria-label="Open search"
              aria-expanded={searchOpen}
            />
          )}
          <button className="heart" onClick={() => go("archive")} aria-label="My archive">
            ♡
          </button>
          <button className="profile-icon" onClick={() => go("profile")} aria-label="User profile">
            <span />
          </button>
        </nav>
      </div>
      <form className="header-search" onSubmit={submitSearch}>
        <span aria-hidden="true">⌕</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search looks, pieces, designers"
          aria-label="Search the archive"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
            ×
          </button>
        )}
      </form>
      {scrolled && searchOpen && (
        <form className="floating-search" onSubmit={submitSearch}>
          <span aria-hidden="true">⌕</span>
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search looks, pieces, designers"
            aria-label="Search the archive"
          />
          <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">
            ×
          </button>
        </form>
      )}
    </header>
  );
}

function PageShell({ go, children }: { go: (page: Page) => void; children: React.ReactNode }) {
  return (
    <>
      <Header go={go} />
      <main>{children}</main>
    </>
  );
}

function Home({ go, looks, selectLook }: { go: (page: Page) => void; looks: ArchiveEntity[]; selectLook: (look: ArchiveEntity) => void }) {
  const links: [string, string, Page][] = [
    ["01", "Browse", "browse"],
    ["02", "Designers collections", "collections"],
    ["03", "Based on your liking", "recommended"],
    ["04", "Latest Fashion week collection", "fashion"],
  ];
  const features = looks.slice(0, 3);
  return (
    <PageShell go={go}>
      <section className="home">
        <div className="eyebrow">YOUR DAILY EDIT</div>
        <div className="home-heading">
          <h1>CONTENT FOR YOU</h1>
          <span>Swipe to explore</span>
        </div>
        <div className="home-carousel" aria-label="Featured edits">
          {features.map((look) => (
            <button className="feature-card" onClick={() => { selectLook(look); go("mirror"); }} key={look.id}>
              <img src={look.image} alt="" />
              <span>{look.meta || "THE RUNWAY EDIT"}</span>
              <strong>{look.name}</strong>
              <i>Explore now&nbsp; →</i>
            </button>
          ))}
        </div>
        <h2 className="home-menu-title">EXPLORE THE ARCHIVE</h2>
        <div className="home-links">
          {links.map(([number, label, page], i) => (
            <button
              key={number}
              className={`home-link home-link-${i + 1}`}
              onClick={() => go(page)}
            >
              <span className="home-number">{number}</span>
              <span className="home-label">{label}</span>
              <span className="home-arrow">↗</span>
            </button>
          ))}
        </div>
      </section>
    </PageShell>
  );
}

function Browse({ go, pieces }: { go: (page: Page) => void; pieces: ArchiveEntity[] }) {
  const { query, setQuery } = useContext(SearchContext);
  const [category, setCategory] = useState("all");
  const visible = pieces.filter(
    (item) =>
      (category === "all" || item.category === category) &&
      `${item.name} ${item.meta}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <PageShell go={go}>
      <section className="content-page discovery">
        <div className="page-intro">
          <span>DISCOVER</span>
          <h1>BROWSE</h1>
          <p>Explore what is new, trending and selected by The Archive.</p>
        </div>
        <label className="catalog-search">
          <span>⌕</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="What are you looking for?"
          />
        </label>
        <div className="chip-scroll">
          {[
            ["all", "All"],
            ["new", "New arrivals"],
            ["trend", "Trends"],
            ["accessories", "Accessories"],
            ["evening", "Occasion"],
          ].map(([value, label]) => (
            <button
              className={category === value ? "active" : ""}
              onClick={() => setCategory(value)}
              key={value}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="catalog-title">
          <h2>{category === "all" ? "CURATED CATEGORIES" : "YOUR SELECTION"}</h2>
          <span>{visible.length} edits</span>
        </div>
        <div className="editorial-grid">
          {visible.map((item) => (
            <button
              onClick={() => go(item.category === "trend" ? "recommended" : "fashion")}
              key={item.id}
            >
              <img src={item.image} alt="" />
              <strong>{item.name}</strong>
              <span>{item.meta}</span>
            </button>
          ))}
        </div>
        {!visible.length && <p className="empty-state">No edit matches your search.</p>}
      </section>
    </PageShell>
  );
}

function Recommended({ go, notify, pieces, userState, toggleLike, selectGarment }: { go: (page: Page) => void; notify: (s: string) => void; pieces: ArchiveEntity[]; userState: ArchiveUserState; toggleLike: (id: string) => void; selectGarment: (item: ArchiveEntity) => void }) {
  const { query } = useContext(SearchContext);
  const visible = pieces.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <PageShell go={go}>
      <section className="content-page selection-page">
        <div className="page-intro">
          <span>PERSONALISED FOR YOU</span>
          <h1>BASED ON YOUR LIKING</h1>
          <p>Selected from your saved looks, preferred cuts and colour palette.</p>
        </div>
        <div className="taste-banner">
          <div>
            <b>YOUR TASTE PROFILE</b>
            <span>Tailored · Minimal · Monochrome</span>
          </div>
          <button onClick={() => go("profile")}>View profile</button>
        </div>
        <div className="catalog-title">
          <h2>RECOMMENDED PIECES</h2>
          <span>{visible.length} pieces</span>
        </div>
        <div className="product-grid">
          {visible.map((item) => (
            <article key={item.id}>
              <button className="product-image" onClick={() => go("look")}>
                <img src={item.image} alt={item.name} />
                <span>{userState.likedIds.includes(item.id) ? "SAVED" : "FOR YOU"}</span>
              </button>
              <div>
                <strong>{item.name}</strong>
                <button aria-label={`Like ${item.name}`} onClick={() => { toggleLike(item.id); notify(`${item.name} updated`); }}>{userState.likedIds.includes(item.id) ? "♥" : "♡"}</button>
              </div>
              <small>{item.designer} · {item.color}</small>
              <button onClick={() => selectGarment(item)}>ADD TO MIRROR →</button>
            </article>
          ))}
        </div>
      </section>
    </PageShell>
  );
}

function FashionWeek({ go, fashionLooks, selectLook }: { go: (page: Page) => void; fashionLooks: ArchiveEntity[]; selectLook: (look: ArchiveEntity) => void }) {
  const { query } = useContext(SearchContext);
  const [city, setCity] = useState("All cities");
  const looks = fashionLooks.filter((look) => {
    const cityMatch = city === "All cities" || (look.meta || "").toLowerCase().includes(city.toLowerCase());
    return cityMatch && `${look.name} ${look.meta || ""}`.toLowerCase().includes(query.toLowerCase());
  });
  return (
    <PageShell go={go}>
      <section className="content-page fashion-page">
        <div className="page-intro">
          <span>THE RUNWAY REPORT</span>
          <h1>LATEST FASHION WEEK</h1>
          <p>Key looks and defining pieces from the latest international collections.</p>
        </div>
        <div className="chip-scroll">
          {["All cities", "Paris", "Milan", "Copenhagen", "New York"].map((item) => (
            <button
              className={city === item ? "active" : ""}
              onClick={() => setCity(item)}
              key={item}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="catalog-title">
          <h2>LATEST LOOKS</h2>
          <span>{looks.length} looks</span>
        </div>
        <div className="fashion-grid">
          {looks.map((look, index) => (
            <button
              className={index === 0 ? "featured" : ""}
              onClick={() => { selectLook(look); go("mirror"); }}
              key={look.id}
            >
              <img src={look.image} alt={`${look.name}, ${look.meta}`} />
              <div>
                <span>{look.meta}</span>
                <strong>{look.name}</strong>
                <i>VIEW LOOK →</i>
              </div>
            </button>
          ))}
        </div>
      </section>
    </PageShell>
  );
}

function Collections({ go, notify, designers, looks, selectLook }: { go: (page: Page) => void; notify: (s: string) => void; designers: ArchiveEntity[]; looks: ArchiveEntity[]; selectLook: (look: ArchiveEntity) => void }) {
  return (
    <PageShell go={go}>
      <section className="content-page collections">
        <h1>DESIGNERS COLLECTIONS</h1>
        {designers.map((designer) => {
          const designerLooks = looks.filter((look) => look.designer === designer.name);
          return (
          <article className="designer-row" key={designer.name}>
            <div className="section-row">
              <h2>{designer.name}</h2>
              <button
                onClick={() => {
                  const look = designerLooks[0];
                  if (look) { selectLook(look); notify(`${designer.name} sent to mirror`); go("mirror"); }
                }}
              >
                send to mirror
              </button>
            </div>
            <div className="look-grid">
              {designerLooks.map((look) => (
                <button onClick={() => { selectLook(look); go("mirror"); }} key={look.id}>
                  <img src={look.image || designer.image} alt={`${designer.name} ${look.name}`} />
                </button>
              ))}
            </div>
          </article>
        ); })}
      </section>
    </PageShell>
  );
}

function Archive({ go, notify, content, userState, saveBoards }: { go: (page: Page) => void; notify: (s: string) => void; content: ArchiveEntity[]; userState: ArchiveUserState; saveBoards: (boards: ArchiveBoard[]) => Promise<void> }) {
  const [tab, setTab] = useState("PERSONAL");
  const [query, setQuery] = useState("");
  const [boardName, setBoardName] = useState("");
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [showBoardPicker, setShowBoardPicker] = useState(false);
  const [boardSearch, setBoardSearch] = useState("");
  const savedItems = content.filter(item => userState.savedItemIds.includes(item.id) || userState.wardrobeItemIds.includes(item.id));
  const likedItems = content.filter(item => userState.likedIds.includes(item.id));
  const visible = useMemo(() => (tab === "PERSONAL" ? savedItems : tab === "BRANDS" ? content.filter(item => item.type === "designer") : content.filter(item => item.type === "collection" || item.type === "look")).filter(item => item.name.toLowerCase().includes(query.toLowerCase())), [tab, savedItems, content, query]);
  const activeBoard = userState.boards.find(board => board.id === activeBoardId);
  const boardItems = activeBoard ? content.filter(item => activeBoard.itemIds.includes(item.id)) : [];
  const availableBoardItems = activeBoard
    ? content.filter(item =>
      !activeBoard.itemIds.includes(item.id)
      && `${item.name} ${item.type} ${item.designer || ""}`.toLowerCase().includes(boardSearch.toLowerCase())
    )
    : [];
  const createBoard = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = boardName.trim();
    if (!name) return;
    const id = window.crypto?.randomUUID?.() || `board-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      await saveBoards([...userState.boards, { id, name, itemIds: [] }]);
      setBoardName("");
      setActiveBoardId(id);
      notify(`Created "${name}"`);
    } catch {
      notify("Could not save your board. Check the backend connection.");
    }
  };
  const addItemToBoard = async (itemId: string) => {
    if (!activeBoard) return;
    const boards = userState.boards.map(board => board.id === activeBoard.id
      ? { ...board, itemIds: [...new Set([...board.itemIds, itemId])] }
      : board);
    try {
      await saveBoards(boards);
      notify("Added to board");
    } catch {
      notify("Could not update this board. Check the backend connection.");
    }
  };
  const removeItemFromBoard = async (itemId: string) => {
    if (!activeBoard) return;
    const boards = userState.boards.map(board => board.id === activeBoard.id
      ? { ...board, itemIds: board.itemIds.filter(id => id !== itemId) }
      : board);
    try {
      await saveBoards(boards);
      notify("Removed from board");
    } catch {
      notify("Could not update this board. Check the backend connection.");
    }
  };
  return (
    <PageShell go={go}>
      <section className="content-page archive">
        <div className="title-row">
          <h1>MY ARCHIVE</h1>
          <button onClick={() => notify("Filters ready")}>filter</button>
        </div>
        <label className="search">
          <span>⌕</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search archive"
          />
        </label>
        <div className="tabs">
          {["PERSONAL", "BRANDS", "COLLECTIONS"].map((item) => (
            <button
              className={tab === item ? "active" : ""}
              onClick={() => { setTab(item); setActiveBoardId(null); setShowBoardPicker(false); }}
              key={item}
            >
              {item}
            </button>
          ))}
        </div>
        {tab === "PERSONAL" && activeBoard ? (
          <section className="archive-board-detail">
            <div className="section-row board-detail-heading">
              <div><button type="button" onClick={() => setActiveBoardId(null)}>← MY BOARDS</button><h2>{activeBoard.name}</h2><span>{boardItems.length} items</span></div>
              <button type="button" onClick={() => { setBoardSearch(""); setShowBoardPicker(true); }}>+ ADD ITEMS</button>
            </div>
            <div className="group-grid">
              {boardItems.map(item => (
                <article className="group-card board-item-card" key={item.id}>
                  <img src={item.image} alt="" />
                  <strong>{item.name}</strong>
                  <span>{item.designer || item.type}</span>
                  <button type="button" onClick={() => void removeItemFromBoard(item.id)}>REMOVE</button>
                </article>
              ))}
            </div>
            {boardItems.length === 0 && <p className="empty-state">This board is empty. Add pieces, looks, or collections to get started.</p>}
          </section>
        ) : (
          <>
            {tab === "PERSONAL" && (
              <>
                <div className="section-row"><h2>YOUR BOARDS</h2><span>{userState.boards.length} boards</span></div>
                <form className="board-create-form" onSubmit={createBoard}>
                  <input value={boardName} onChange={event => setBoardName(event.target.value)} maxLength={60} placeholder="Name your new board" aria-label="New board name" />
                  <button type="submit" disabled={!boardName.trim()}>CREATE BOARD</button>
                </form>
                {userState.boards.length > 0 && (
                  <div className="archive-board-grid">
                    {userState.boards.map(board => {
                      const cover = content.find(item => board.itemIds.includes(item.id));
                      return (
                        <button className="archive-board-card" type="button" onClick={() => setActiveBoardId(board.id)} key={board.id}>
                          {cover ? <img src={cover.image} alt="" /> : <span className="archive-board-empty-cover">YOUR BOARD</span>}
                          <strong>{board.name}</strong>
                          <span>{board.itemIds.length} items</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="section-row"><h2>SAVED PIECES & OUTFITS</h2><span>{visible.length + userState.savedLooks.length} items</span></div>
                <div className="group-grid">
                  {visible.map((item) => (
                    <button className="group-card" onClick={() => item.type === "garment" ? go("wardrobe") : go("mirror")} key={item.id}>
                      <img src={item.image} alt="" />
                      <strong>{item.name}</strong>
                      <span>{item.designer || item.type}</span>
                    </button>
                  ))}
                  {userState.savedLooks.map((look: any) => <button className="group-card" onClick={() => go("mirror")} key={look.key}><img src={look.image} alt="" /><strong>{look.title}</strong><span>Saved outfit</span></button>)}
                </div>
                <div className="section-row"><h2>LIKED</h2><span>{likedItems.length} pieces</span></div>
                <div className="group-grid">{likedItems.map(item => <article className="group-card" key={`liked-${item.id}`}><img src={item.image} alt="" /><strong>{item.name}</strong><span>Liked</span></article>)}</div>
              </>
            )}
            {tab !== "PERSONAL" && (
              <>
                <div className="section-row">
                  <h2>{tab === "BRANDS" ? "DESIGNERS" : "COLLECTIONS"}</h2>
                  <span>{visible.length} items</span>
                </div>
                <div className="group-grid">
                  {visible.map((item) => (
                    <button className="group-card" onClick={() => item.type === "garment" ? go("wardrobe") : go("mirror")} key={item.id}>
                      <img src={item.image} alt="" />
                      <strong>{item.name}</strong>
                      <span>{item.designer || item.type}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {showBoardPicker && activeBoard && (
          <div className="board-picker-overlay">
            <section className="board-picker" role="dialog" aria-modal="true" aria-label={`Add items to ${activeBoard.name}`}>
              <div className="board-picker-header">
                <div><span>ADD TO BOARD</span><strong>{activeBoard.name}</strong></div>
                <button type="button" onClick={() => setShowBoardPicker(false)} aria-label="Close board item picker">×</button>
              </div>
              <label className="search">
                <span>⌕</span>
                <input value={boardSearch} onChange={event => setBoardSearch(event.target.value)} placeholder="Search anything in The Archive" aria-label="Search items to add" />
              </label>
              <div className="board-picker-grid">
                {availableBoardItems.map(item => (
                  <article className="board-picker-item" key={item.id}>
                    <img src={item.image} alt="" />
                    <strong>{item.name}</strong>
                    <span>{item.designer || item.type}</span>
                    <button type="button" onClick={() => void addItemToBoard(item.id)}>ADD</button>
                  </article>
                ))}
              </div>
              {availableBoardItems.length === 0 && <p className="empty-state">No matching items to add.</p>}
            </section>
          </div>
        )}
      </section>
    </PageShell>
  );
}

function Look({ go, notify, look, garments, selectLook, saveItem }: { go: (page: Page) => void; notify: (s: string) => void; look?: ArchiveEntity; garments: ArchiveEntity[]; selectLook: (look: ArchiveEntity) => void; saveItem: (id: string) => void }) {
  const pieces = garments.filter(item => look?.itemIds?.includes(item.id));
  return (
    <PageShell go={go}>
      <section className="look-detail">
        <div className="hero">
          <img src={look?.image || runway} alt={look?.name || "Runway ensemble"} />
        </div>
        <div className="look-body">
          <small>RUNWAY ARCHIVE — COLLECTION STUDY</small>
          <h1>{look?.name || "Runway selection"}</h1>
          <button className="primary" onClick={() => { if (look) selectLook(look); go("mirror"); }}>
            SEND TO MIRROR
          </button>
          <p className="description">
            {look?.description || `${look?.designer || "The Archive"} · ${look?.meta || "Selected runway look"}.`}
          </p>
          <h3>GARMENTS IN THIS LOOK</h3>
          <div className="garment-list">
            {pieces.map((item) => (
              <div className="garment" key={item.id}>
                <img src={item.image} alt="" />
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.designer} · {item.category}</span>
                </div>
                <button onClick={() => { saveItem(item.id); notify(`${item.name} saved`); }}>♡</button>
              </div>
            ))}
          </div>
          <div className="text-actions">
            <button onClick={() => { if (look) saveItem(look.id); notify("Look added to your archive"); }}>add to my archive</button>
            <button onClick={() => go("collections")}>see full collection</button>
            <button onClick={() => go("mirror")}>try it on</button>
          </div>
        </div>
      </section>
    </PageShell>
  );
}

function Mirror({ go, notify, mirrorState, publishMirrorState, sendMirrorCommand, connected, serverUrl, setServerUrl, looks, garments, selectLook, saveCurrentLook }: {
  go: (page: Page) => void;
  notify: (s: string) => void;
  mirrorState: MirrorState;
  publishMirrorState: (state: MirrorState) => void;
  sendMirrorCommand: (text: string) => void;
  connected: boolean;
  serverUrl: string;
  setServerUrl: (url: string) => void;
  looks: ArchiveEntity[];
  garments: ArchiveEntity[];
  selectLook: (look: ArchiveEntity) => void;
  saveCurrentLook: (itemIds: string[]) => Promise<void>;
}) {
  const outfits = looks;
  const allPieces = garments;
  const [outfit, setOutfit] = useState(0);
  const [piecePickerOpen, setPiecePickerOpen] = useState(true);
  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState("Voice control is off.");
  const [lastVoiceTranscript, setLastVoiceTranscript] = useState("");
  const [commandText, setCommandText] = useState("");
  const [mirrorPreviewOpen, setMirrorPreviewOpen] = useState(false);
  const [serverAddress, setServerAddress] = useState(serverUrl);
  const recognitionRef = useRef<any>(null);
  const commandInputRef = useRef<HTMLInputElement>(null);
  const listeningRef = useRef(false);
  const wakeWordExpiresAt = useRef(0);
  const selectedOutfit = outfits[outfit] || outfits[0];
  const syncedItems = mirrorState.selectedItems || [];
  useEffect(() => {
    if (!mirrorState.updatedAt) return;
    if (mirrorState.outfitIndex !== undefined) setOutfit(mirrorState.outfitIndex);
  }, [mirrorState.updatedAt]);
  useEffect(() => () => {
    listeningRef.current = false;
    wakeWordExpiresAt.current = 0;
    recognitionRef.current?.stop();
  }, []);
  const asMobileItem = (index: number): MirrorItem => { const piece = allPieces[index]; return { id: piece.id, name: piece.name, category: String(piece.category || "clothing").toLowerCase(), slot: piece.slot, color: piece.color || "", image: piece.image, designer: piece.designer || "", price: piece.price }; };
  const publishSelectedItems = (items: MirrorItem[], nextOutfit = outfit, launch = true) => {
    publishMirrorState({ ...mirrorState, source: "mobile", selectedItems: items, cameraRequested: launch, launch, outfitIndex: nextOutfit });
  };
  const togglePiece = (index: number) => {
    const item = asMobileItem(index);
    const alreadySelected = syncedItems.some((selected) => selected.id === item.id);
    const next = alreadySelected
      ? syncedItems.filter((selected) => selected.id !== item.id)
      : [...syncedItems.filter(selected => !item.slot || selected.slot !== item.slot), item];
    publishSelectedItems(next);
  };

  const removeSelectedItem = (item: MirrorItem) => {
    publishSelectedItems(syncedItems.filter((selected) => selected.id !== item.id));
  };

  const getCommandAfterWakeWord = (text: string): string | null => {
    const normalized = text.toLowerCase().replace(/[.,!?;:]/g, " ").replace(/\s+/g, " ").trim();
    const match = normalized.match(/\b(?:hey )?(?:mirror|mira|miroir|mirroir|miror)\b(?: (.*))?/);
    if (match) {
      const command = (match[1] || "").trim();
      if (command) wakeWordExpiresAt.current = 0;
      return command;
    }
    if (Date.now() <= wakeWordExpiresAt.current) {
      wakeWordExpiresAt.current = 0;
      return text.trim();
    }
    return null;
  };

  const startVoice = () => {
    if (!connected) { setVoiceMessage("Connect to the shared backend first."); return; }
    if (!window.isSecureContext) {
      setVoiceMessage("Use the microphone key on your phone keyboard to dictate a command here.");
      commandInputRef.current?.focus();
      return;
    }
    const Speech = (window as Window & { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition
      ?? (window as Window & { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!Speech) { setVoiceMessage("Voice recognition is not supported in this browser."); return; }
    if (listening) { listeningRef.current = false; recognitionRef.current?.stop(); setListening(false); wakeWordExpiresAt.current = 0; setVoiceMessage("Voice control stopped."); return; }
    const recognition = new Speech();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.onresult = (event: any) => {
      const firstChangedResult = Number.isInteger(event.resultIndex)
        ? event.resultIndex
        : Math.max(0, event.results.length - 1);
      for (let index = firstChangedResult; index < event.results.length; index += 1) {
        const text = event.results[index]?.[0]?.transcript?.trim();
        if (!text) continue;
        setLastVoiceTranscript(text);
        const command = getCommandAfterWakeWord(text);
        if (command === null) { setVoiceMessage(`Heard “${text}”. Start with “mirror”, for example “mirror add the frames”.`); continue; }
        if (!command) { wakeWordExpiresAt.current = Date.now() + 5000; setVoiceMessage("Wake word heard. Say your command now."); continue; }
        wakeWordExpiresAt.current = 0;
        sendMirrorCommand(command);
        setVoiceMessage(`Sent to desktop: “${command}”`);
      }
    };
    recognition.onerror = (event: any) => {
      if (event.error === "no-speech" && listeningRef.current) { setVoiceMessage("I did not hear a command. Start with “mirror” when ready."); return; }
      listeningRef.current = false;
      setListening(false);
      setVoiceMessage("Could not access voice recognition. Check microphone permission.");
    };
    recognition.onend = () => {
      if (!listeningRef.current) { setListening(false); return; }
      window.setTimeout(() => {
        if (!listeningRef.current) return;
        try {
          recognition.start();
          setListening(true);
          setVoiceMessage("Listening in English. Start each command with “mirror”.");
        } catch {
          listeningRef.current = false;
          setListening(false);
          setVoiceMessage("Voice recognition stopped. Start it again to continue.");
        }
      }, 250);
    };
    recognitionRef.current = recognition;
    try {
      listeningRef.current = true;
      recognition.start();
      setListening(true);
      setVoiceMessage("Listening in English. Start each command with “mirror”.");
    } catch {
      listeningRef.current = false;
      setListening(false);
      setVoiceMessage("Could not start the microphone. Use your phone keyboard’s microphone in the command box below.");
    }
  };

  const submitVoiceCommand = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = commandText.trim();
    if (!text) return;
    if (!connected) { setVoiceMessage("Connect to the shared backend first."); return; }
    const command = getCommandAfterWakeWord(text);
    if (command === null) { setVoiceMessage("Start each command with “mirror”, for example “mirror add the frames”."); return; }
    if (!command) { setVoiceMessage("Add a command after the wake word “mirror”."); return; }
    sendMirrorCommand(command);
    setVoiceMessage(`Command sent to mirror: “${command}”`);
    setCommandText("");
  };

  return (
    <PageShell go={go}>
      <div className="connected">
        <i />
        {connected ? "Shared mirror connected — live sync" : "Connecting to shared mirror…"}
      </div>
      <section className="content-page mirror">
        <div className="mirror-heading">
          <div>
            <small>MIRROR COMMAND</small>
            <h1>LIVE OUTFIT</h1>
          </div>
          <span><i /> {connected ? "CONNECTED" : "CONNECTING"}</span>
        </div>
        <label className="catalog-search" style={{ marginBottom: 16 }}>
          <span>SERVER</span>
          <input value={serverAddress} onChange={(event) => setServerAddress(event.target.value)} aria-label="Shared backend address" />
        </label>
        <div className="mirror-actions">
          <button onClick={() => setServerUrl(serverAddress.trim().replace(/\/$/, ""))}>CONNECT TO SERVER</button>
        </div>
        <p className="empty-state">Desktop camera: {mirrorState.cameraRequested ? "requested / active" : "off"}</p>
        <p className="empty-state">Use the computer’s LAN IP and backend port (usually 8080), for example http://192.168.1.20:8080.</p>
        <div className="mirror-actions">
          <button className="primary" disabled={!connected || !syncedItems.length} onClick={() => { publishSelectedItems(syncedItems, outfit, true); notify("Mirror launched on desktop"); }}>LAUNCH DESKTOP MIRROR</button>
          <button disabled={!connected || !mirrorState.cameraRequested} onClick={() => { publishMirrorState({ ...mirrorState, source: "mobile", cameraRequested: false, launch: false }); notify("Desktop mirror stopped"); }}>STOP MIRROR</button>
          <button disabled={!connected} onClick={() => { if (listening) recognitionRef.current?.stop(); else startVoice(); }}>{listening ? "STOP VOICE" : "VOICE CONTROL"}</button>
          <button disabled={!connected} onClick={() => publishSelectedItems([], outfit, false)}>RESET LOOK</button>
        </div>
        <p className="empty-state" aria-live="polite">{voiceMessage}</p>
        {lastVoiceTranscript && <p className="empty-state">Heard: “{lastVoiceTranscript}”</p>}
        <form className="mirror-command-entry" onSubmit={submitVoiceCommand}>
          <label htmlFor="mirror-voice-command">Start a spoken or typed command with “mirror”</label>
          <div><input ref={commandInputRef} id="mirror-voice-command" value={commandText} onChange={event => setCommandText(event.target.value)} placeholder="Mirror, add the Sunday blazer…" /><button type="submit" disabled={!connected || !commandText.trim()}>SEND</button></div>
        </form>
        <button className="mirror-phone-preview-button" onClick={() => setMirrorPreviewOpen(true)}>PREVIEW MIRROR ON THIS PHONE</button>
        <div className="mirror-stage">
          <img
            className="mirror-preview"
            src={selectedOutfit?.image || runway}
            alt={`${selectedOutfit?.name || "Selected look"}, displayed on mirror`}
          />
          <div className="mirror-stage-label">
            <span>PREVIEW ON MIRROR</span>
            <strong>{selectedOutfit?.name || "Select a look on your phone"}</strong>
            <small>{selectedOutfit?.meta || "The Archive Smart Mirror"}</small>
          </div>
        </div>

        <div className="mirror-section-title">
          <h2>CHANGE OUTFIT</h2>
          <span>
            {Math.min(outfit + 1, outfits.length)} / {outfits.length}
          </span>
        </div>
        <div className="outfit-switcher">
          {outfits.map((item, index) => (
            <button
              className={outfit === index ? "active" : ""}
              onClick={() => { setOutfit(index); selectLook(item); notify(`${item.name} sent to mirror`); }}
              key={item.id}
            >
              <img src={item.image} alt="" />
              <span>{item.name}</span>
            </button>
          ))}
        </div>

        <div className="mirror-section-title">
          <h2>PIECES YOU ARE WEARING</h2>
          <span>{syncedItems.length} active</span>
        </div>
        <div className="active-pieces">
          {syncedItems.map((item) => {
            const index = allPieces.findIndex((piece) => piece.id === item.id);
            const piece = index >= 0 ? allPieces[index] : { name: item.name, image: "" };
            return (
              <article key={piece.name}>
                {piece.image && <img src={piece.image} alt="" />}
                <span>{piece.name}</span>
                <button onClick={() => index >= 0 ? togglePiece(index) : removeSelectedItem(item)} aria-label={`Remove ${piece.name}`}>
                  ×
                </button>
              </article>
            );
          })}
          <button className="mirror-add-piece" onClick={() => setPiecePickerOpen((open) => !open)}>
            <b>＋</b>
            <span>{piecePickerOpen ? "Close item list" : "Browse individual pieces"}</span>
          </button>
        </div>

        {piecePickerOpen && (
          <div className="piece-picker">
            <div>
              <strong>INDIVIDUAL PIECES</strong>
              <span>Tap any item to try it on</span>
            </div>
            <div>
              {allPieces.map((piece, index) => (
                <button
                  className={syncedItems.some((item) => item.id === piece.id) ? "active" : ""}
                  onClick={() => togglePiece(index)}
                  key={piece.id}
                >
                  <img src={piece.image} alt="" />
                  <span>{piece.name}</span>
                  <i>{syncedItems.some((item) => item.id === piece.id) ? "✓" : "+"}</i>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mirror-actions">
          <button disabled={!connected || !syncedItems.length} onClick={() => { void saveCurrentLook(syncedItems.map(item => item.id)).then(() => notify("Outfit saved to My Archive")).catch(() => setVoiceMessage("Could not save this outfit. Check the backend connection.")); }}>SAVE OUTFIT</button>
          <button className="primary" disabled={!connected} onClick={() => { publishSelectedItems(syncedItems); notify("Mirror updated across devices"); }}>
            UPDATE MIRROR
          </button>
        </div>
        {syncedItems.length === 0 && (outfits.length > 0 || allPieces.length > 0) && (
          <section className="mirror-suggestions" aria-label="Suggested looks to send to the mirror">
            <div><small>YOUR LOOK IS CLEAR</small><h2>Start with a suggestion</h2><p>Choose a complete look or add a piece to begin again.</p></div>
            <div className="mirror-suggestion-grid">
              {outfits.slice(0, 3).map(look => <button key={look.id} onClick={() => { selectLook(look); notify(`${look.name} sent to mirror`); }}><img src={look.image} alt="" /><span><strong>{look.name}</strong><small>{look.meta}</small></span><i>＋</i></button>)}
              {allPieces.slice(0, 4).map((piece, index) => <button key={piece.id} onClick={() => togglePiece(index)}><img src={piece.image} alt="" /><span><strong>{piece.name}</strong><small>{piece.designer}</small></span><i>＋</i></button>)}
            </div>
          </section>
        )}
      </section>
      {mirrorPreviewOpen && (
        <div className="phone-mirror-overlay" role="dialog" aria-modal="true" aria-label="Smart mirror preview on this phone">
          <div className="phone-mirror-preview">
            <header><span>THE ARCHIVE · SMART MIRROR</span><button onClick={() => setMirrorPreviewOpen(false)} aria-label="Close preview">×</button></header>
            <div className="phone-mirror-canvas"><img src={selectedOutfit?.image || runway} alt={selectedOutfit?.name || "Mirror look preview"} /><div><small>YOUR LOOK</small><h2>{selectedOutfit?.name || "Your wardrobe, reimagined."}</h2><span>{syncedItems.length} pieces selected</span></div></div>
            <div className="phone-preview-pieces">{syncedItems.length ? syncedItems.map(item => <article key={item.id}><img src={item.image} alt="" /><span><strong>{item.name}</strong><small>{item.category} · {item.color}</small></span></article>) : <p>No pieces selected. Choose a suggestion on the Mirror screen.</p>}</div>
            <button className="phone-preview-send" disabled={!connected || !syncedItems.length} onClick={() => { publishSelectedItems(syncedItems, outfit, true); setMirrorPreviewOpen(false); notify("Look sent to desktop mirror"); }}>SEND LOOK TO DESKTOP MIRROR</button>
          </div>
        </div>
      )}
    </PageShell>
  );
}

function Scan({ go, garments, addToWardrobe }: { go: (page: Page) => void; garments: ArchiveEntity[]; addToWardrobe: (id: string) => void }) {
  return (
    <PageShell go={go}>
      <section className="scan">
        <h1>ADD TO YOUR WARDROBE</h1>
        <p>Choose pieces from the shared Archive catalog.</p>
        <div className="wardrobe-grid">
          {garments.map(item => (
            <article className="piece-card" key={item.id}>
              <img src={item.image} alt={item.name} />
              <div><strong>{item.name}</strong><span>{item.designer} · {item.category}</span></div>
              <button className="send" onClick={() => { addToWardrobe(item.id); go("wardrobe"); }}>ADD TO WARDROBE <span>＋</span></button>
            </article>
          ))}
        </div>
      </section>
    </PageShell>
  );
}

const profileSections = [
  {
    title: "MORPHOLOGY",
    rows: [
      ["Height", "172 cm"],
      ["Bust", "88 cm"],
      ["Waist", "64 cm"],
      ["Hips", "92 cm"],
      ["Fit preference", "Tailored"],
    ],
  },
  {
    title: "PREFERRED BRANDS",
    rows: [
      ["Miu Miu", "12 looks"],
      ["Jacquemus", "9 looks"],
      ["Saint Laurent", "8 looks"],
      ["Balenciaga", "7 looks"],
    ],
  },
  {
    title: "PREFERRED SILHOUETTES",
    rows: [
      ["Tailored blazers", "High"],
      ["Wide-leg trousers", "High"],
      ["Sculptural outerwear", "Medium"],
      ["Minimalist heels", "Medium"],
    ],
  },
  {
    title: "MIRROR SYNC",
    rows: [
      ["Last sync", "2 min ago"],
      ["Active outfits", "3"],
      ["Archive size", "128 items"],
    ],
  },
];

function Profile({ go, notify }: { go: (page: Page) => void; notify: (s: string) => void }) {
  return (
    <PageShell go={go}>
      <section className="content-page profile">
        <h1>USER PROFILE</h1>
        <div className="profile-stack">
          {profileSections.slice(0, 2).map((s) => (
            <ProfileBlock key={s.title} {...s} />
          ))}
          <div className="profile-block colors">
            <h3>PREFERRED COLORS</h3>
            {[
              ["1", "Black", "34%", "#000"],
              ["2", "Ivory", "24%", "#f0ebdb"],
              ["3", "Navy", "21%", "#1a243b"],
              ["4", "Beige", "21%", "#b8a385"],
            ].map(([n, color, percent, bg]) => (
              <div key={color}>
                <b style={{ background: bg, color: n === "1" || n === "3" ? "#fff" : "#000" }}>
                  {n}
                </b>
                <span>{color}</span>
                <small>{percent}</small>
              </div>
            ))}
          </div>
          {profileSections.slice(2).map((s) => (
            <ProfileBlock key={s.title} {...s} />
          ))}
        </div>
        <button className="primary" onClick={() => notify("Profile editing enabled")}>
          EDIT PROFILE
        </button>
      </section>
    </PageShell>
  );
}

function ProfileBlock({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <div className="profile-block">
      <h3>{title}</h3>
      {rows.map(([a, b]) => (
        <div key={a}>
          <span>{a}</span>
          <strong>{b}</strong>
        </div>
      ))}
    </div>
  );
}

function Wardrobe({ go, notify, items, userState, toggleWardrobe }: { go: (page: Page) => void; notify: (s: string) => void; items: ArchiveEntity[]; userState: ArchiveUserState; toggleWardrobe: (id: string) => void }) {
  const wardrobe = items.filter(item => userState.wardrobeItemIds.includes(item.id));
  return (
    <PageShell go={go}>
      <section className="content-page wardrobe">
        <button className="back" onClick={() => go("archive")}>
          ← &nbsp; My Archive
        </button>
        <small>PERSONAL GROUP</small>
        <div className="title-row">
          <h1>MY WARDROBE</h1>
          <span>{wardrobe.length} Items</span>
        </div>
        <div className="wardrobe-tools">
          <div>
          <button onClick={() => notify("Wardrobe sorted")}>↕ &nbsp; Sort</button>
            <button onClick={() => notify("Wardrobe filters ready")}>☷ &nbsp; Filter</button>
          </div>
          <button onClick={() => notify("Group management opened")}>Manage&nbsp; •••</button>
        </div>
        <div className="wardrobe-grid">
          {wardrobe.map((item) => (
            <article className="piece-card" key={item.id}>
              <button onClick={() => notify(`${item.name} selected`)}>
                <img src={item.image} alt={item.name} />
              </button>
              <div>
                <strong>{item.name}</strong>
                <span>↗</span>
              </div>
              <button className="send" onClick={() => { toggleWardrobe(item.id); notify(`${item.name} removed from wardrobe`); }}>
                Remove from wardrobe <span>×</span>
              </button>
            </article>
          ))}
          {items.filter(item => !userState.wardrobeItemIds.includes(item.id)).map(item => (
            <article className="piece-card" key={`available-${item.id}`}>
              <button onClick={() => notify(`${item.name} selected`)}><img src={item.image} alt={item.name} /></button>
              <div><strong>{item.name}</strong><span>↗</span></div>
              <button className="send" onClick={() => { toggleWardrobe(item.id); notify(`${item.name} added to wardrobe`); }}>Add to wardrobe <span>＋</span></button>
            </article>
          ))}
          <button className="add-piece" onClick={() => go("scan")}>
            <b>＋</b>
            <strong>Add pieces</strong>
            <span>
              Add from archive
              <br />
              or camera
            </span>
          </button>
        </div>
      </section>
    </PageShell>
  );
}

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [history, setHistory] = useState<Page[]>([]);
  const [toast, setToast] = useState("");
  const [query, setQuery] = useState("");
  const [serverUrl, setServerUrlValue] = useState(() => localStorage.getItem("archive-mirror-server") || import.meta.env.VITE_BACKEND_URL || `http://${window.location.hostname}:8080`);
  const [userId] = useState(() => localStorage.getItem("the-archive-user-id") || "default");
  const [socket, setSocket] = useState<any>(null);
  const [connected, setConnected] = useState(false);
  const [mirrorState, setMirrorState] = useState<MirrorState>({ selectedItems: [] });
  const [content, setContent] = useState<ArchiveEntity[]>([]);
  const [archiveState, setArchiveState] = useState<ArchiveUserState>(emptyUserState);
  const [catalogError, setCatalogError] = useState("");
  const setServerUrl = (url: string) => { setServerUrlValue(url); localStorage.setItem("archive-mirror-server", url); };
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [contentResponse, stateResponse] = await Promise.all([
          fetch(`${serverUrl}/api/archive/content`),
          fetch(`${serverUrl}/api/archive/state/${encodeURIComponent(userId)}`),
        ]);
        if (!contentResponse.ok || !stateResponse.ok) throw new Error("The shared archive could not be loaded.");
        const entries = await contentResponse.json();
        const state = await stateResponse.json();
        if (!active) return;
        setContent(entries.map((entry: ArchiveEntity) => ({ ...entry, image: entry.image?.startsWith("/") ? `${serverUrl}${entry.image}` : entry.image })));
        setArchiveState({ ...emptyUserState, ...state });
        setCatalogError("");
      } catch {
        if (active) setCatalogError("Shared archive unavailable. Check the backend address and connection.");
      }
    };
    void load();
    return () => { active = false; };
  }, [serverUrl, userId]);
  useEffect(() => {
    let active = true;
    let connection: any = null;
    const clientScript = document.createElement("script");
    clientScript.src = `${serverUrl.replace(/\/$/, "")}/socket.io/socket.io.js`;
    clientScript.async = true;
    clientScript.onload = () => {
      if (!active || !window.io) return;
      connection = window.io(serverUrl, { path: "/socket.io", reconnection: true });
      setSocket(connection);
      connection.on("connect", () => { setConnected(true); connection.emit("client:event", { event: "mirror:join", data: {} }); });
      connection.on("disconnect", () => setConnected(false));
      connection.on("connect_error", () => setConnected(false));
      connection.on("mirror:state", (state: MirrorState) => setMirrorState(state));
      connection.on("archive:state", (state: ArchiveUserState) => setArchiveState({ ...emptyUserState, ...state }));
    };
    clientScript.onerror = () => setConnected(false);
    document.head.appendChild(clientScript);
    return () => { active = false; connection?.disconnect(); clientScript.remove(); setSocket(null); setConnected(false); };
  }, [serverUrl]);
  const publishMirrorState = (state: MirrorState) => socket?.emit("client:event", { event: "mirror:state:update", data: state });
  const sendMirrorCommand = (text: string) => socket?.emit("client:event", { event: "mirror:command", data: { text } });
  const updateArchiveState = async (next: ArchiveUserState) => {
    const previous = archiveState;
    setArchiveState(next);
    try {
      const response = await fetch(`${serverUrl}/api/archive/state/${encodeURIComponent(userId)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (!response.ok) throw new Error("Could not update the shared archive.");
      const saved = await response.json();
      setArchiveState({ ...emptyUserState, ...saved });
      socket?.emit("client:event", { event: "archive:state:update", data: { userId, state: saved } });
    } catch (error) {
      setArchiveState(current => current === next ? previous : current);
      throw error;
    }
  };
  const toggleArchiveList = (field: "likedIds" | "savedItemIds" | "wardrobeItemIds", id: string) => {
    const current = archiveState[field];
    const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id];
    void updateArchiveState({ ...archiveState, [field]: next }).catch(() => setCatalogError("Your changes could not be saved. Check the backend connection."));
  };
  const saveItem = (id: string) => toggleArchiveList("savedItemIds", id);
  const addToWardrobe = (id: string) => {
    if (archiveState.wardrobeItemIds.includes(id)) return;
    void updateArchiveState({ ...archiveState, wardrobeItemIds: [...archiveState.wardrobeItemIds, id] }).catch(() => setCatalogError("Your changes could not be saved. Check the backend connection."));
  };
  const selectLook = (look: ArchiveEntity) => {
    const selected = (look.itemIds || []).map((id: string) => content.find(item => item.id === id)).filter(Boolean).map((item: ArchiveEntity) => ({ id: item.id, name: item.name, category: String(item.category || "clothing").toLowerCase(), slot: item.slot, color: item.color || "", image: item.image, designer: item.designer || "", price: item.price }));
    const outfitIndex = content.filter(item => item.type === "look").findIndex(item => item.id === look.id);
    publishMirrorState({ ...mirrorState, source: "mobile", selectedItems: selected, cameraRequested: true, launch: true, outfitIndex });
    setMirrorState({ ...mirrorState, source: "mobile", selectedItems: selected, updatedAt: Date.now(), outfitIndex });
  };
  const saveCurrentLook = async (ids: string[]) => {
    if (!ids.length) return;
    const response = await fetch(`${serverUrl}/api/archive/state/${encodeURIComponent(userId)}/looks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemIds: ids }) });
    if (!response.ok) throw new Error("Could not save this outfit.");
    const saved = await response.json();
    setArchiveState({ ...emptyUserState, ...saved });
  };
  const selectGarment = (item: ArchiveEntity) => {
    const selectedItem: MirrorItem = { id: item.id, name: item.name, category: String(item.category || "clothing").toLowerCase(), slot: item.slot, color: item.color || "", image: item.image, designer: item.designer || "", price: item.price };
    const current = mirrorState.selectedItems || [];
    const next = [...current.filter(selected => !selectedItem.slot || selected.slot !== selectedItem.slot), selectedItem];
    publishMirrorState({ ...mirrorState, source: "mobile", selectedItems: next, cameraRequested: true, launch: true });
    setMirrorState({ ...mirrorState, source: "mobile", selectedItems: next, updatedAt: Date.now() });
    go("mirror");
  };
  const go = (next: Page) => {
    if (next === page) return;
    setHistory((items) => [...items, page]);
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const back = () => {
    setHistory((items) => {
      const previous = items.at(-1);
      if (!previous) return items;
      setPage(previous);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return items.slice(0, -1);
    });
  };
  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  };
  const props = { go, notify };
  const garments = content.filter(item => item.type === "garment");
  const looks = content.filter(item => item.type === "look");
  const designers = content.filter(item => item.type === "designer");
  const edits = content.filter(item => item.type === "edit");
  const search = (value: string) => {
    setQuery(value);
    go("browse");
  };
  return (
    <SearchContext.Provider value={{ query, setQuery, search }}>
      <NavigationContext.Provider value={{ back, canGoBack: history.length > 0 }}>
        <div className="app">
          {page === "home" && <Home go={go} looks={looks} selectLook={selectLook} />}
          {catalogError && <p className="empty-state" role="status">{catalogError}</p>}
          {page === "browse" && <Browse go={go} pieces={edits} />}
          {page === "recommended" && <Recommended {...props} pieces={garments} userState={archiveState} toggleLike={(id) => toggleArchiveList("likedIds", id)} selectGarment={selectGarment} />}
          {page === "fashion" && <FashionWeek go={go} fashionLooks={looks} selectLook={selectLook} />}
          {page === "collections" && <Collections {...props} designers={designers} looks={looks} selectLook={selectLook} />}
          {page === "archive" && <Archive {...props} content={content} userState={archiveState} saveBoards={async (boards) => updateArchiveState({ ...archiveState, boards })} />}
          {page === "look" && <Look {...props} look={looks[0]} garments={garments} selectLook={selectLook} saveItem={saveItem} />}
          {page === "mirror" && <Mirror {...props} mirrorState={mirrorState} publishMirrorState={publishMirrorState} sendMirrorCommand={sendMirrorCommand} connected={connected} serverUrl={serverUrl} setServerUrl={setServerUrl} looks={looks} garments={garments} selectLook={selectLook} saveCurrentLook={saveCurrentLook} />}
          {page === "scan" && <Scan go={go} garments={garments} addToWardrobe={addToWardrobe} />}
          {page === "profile" && <Profile {...props} />}
          {page === "wardrobe" && <Wardrobe {...props} items={garments} userState={archiveState} toggleWardrobe={(id) => toggleArchiveList("wardrobeItemIds", id)} />}
          {toast && (
            <div className="toast" role="status">
              {toast}
            </div>
          )}
        </div>
      </NavigationContext.Provider>
    </SearchContext.Provider>
  );
}
