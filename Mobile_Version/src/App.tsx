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
  | "garment"
  | "recommended"
  | "fashion";

const A = "/assets/";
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
const runwayPlaceholder = `${A}runway-placeholder.svg`;
const productPlaceholder = `${A}product-placeholder.svg`;

type MirrorItem = { id: string; name: string; category: string; slot?: string; color: string; image: string; designer?: string; price?: string | number };
type MirrorState = { source?: string; selectedItems: MirrorItem[]; cameraRequested?: boolean; launch?: boolean; updatedAt?: number; outfitIndex?: number };
type ArchiveEntity = { id: string; type: string; name: string; image: string; [key: string]: any };
type ArchiveOutfit = { id: string; name: string; description: string; garmentIds: string[]; coverImage: string; createdAt?: string; updatedAt?: string; legacyKey?: string };
type BoardEntityType = "garment" | "outfit" | "look";
type ArchiveBoardItem = { entityType: BoardEntityType; entityId: string; addedAt?: string; position: number };
type ArchiveBoard = { id: string; name: string; description?: string; coverImage?: string; itemIds: string[]; items: ArchiveBoardItem[] };
type ArchiveUserState = { likedIds: string[]; savedItemIds: string[]; wardrobeItemIds: string[]; savedLooks: any[]; outfits: ArchiveOutfit[]; boards: ArchiveBoard[] };
const emptyUserState: ArchiveUserState = { likedIds: [], savedItemIds: [], wardrobeItemIds: [], savedLooks: [], outfits: [], boards: [] };

function ArchiveImage({ src, alt, product = false, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { product?: boolean }) {
  const fallback = product ? productPlaceholder : runwayPlaceholder;
  return <img {...props} src={src || fallback} alt={alt} onError={(event) => {
    props.onError?.(event);
    if (event.currentTarget.getAttribute("src") !== fallback) event.currentTarget.src = fallback;
  }} />;
}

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
              <ArchiveImage src={look.image} alt={look.name} />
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

function Browse({ go, pieces, openGarment }: { go: (page: Page) => void; pieces: ArchiveEntity[]; openGarment: (item: ArchiveEntity) => void }) {
  const { query, setQuery } = useContext(SearchContext);
  const [category, setCategory] = useState("all");
  const categoryMatches = (item: ArchiveEntity) => {
    if (category === "all") return true;
    const text = `${item.category || ""} ${item.name || ""}`.toLowerCase();
    if (category === "clothing") return /dress|top|shirt|coat|jacket|blazer|trouser|pant|skirt|knit|clothing|apparel/.test(text);
    if (category === "shoe") return /shoe|boot|sandal|heel|sneaker/.test(text);
    if (category === "bag") return /bag|handbag|purse/.test(text);
    return /accessor|jewel|necklace|earring|bracelet|belt|scarf|hat|glass|eyewear/.test(text);
  };
  const visible = pieces.filter(
    (item) =>
      categoryMatches(item) &&
      `${item.name} ${item.meta || ""} ${item.brand || ""} ${item.designer || ""} ${item.category || ""} ${item.description || ""}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <PageShell go={go}>
      <section className="content-page discovery">
        <div className="page-intro">
          <span>DISCOVER</span>
          <h1>BROWSE</h1>
          <p>Browse individual pieces from the shared fashion catalogue.</p>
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
            ["clothing", "Clothing"],
            ["shoe", "Shoes"],
            ["bag", "Bags"],
            ["accessor", "Accessories"],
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
          <h2>{category === "all" ? "FASHION CATALOGUE" : "YOUR SELECTION"}</h2>
          <span>{visible.length} pieces</span>
        </div>
        <div className="editorial-grid">
          {visible.map((item) => (
            <button
              onClick={() => openGarment(item)}
              key={item.id}
            >
              <ArchiveImage src={item.image} alt={item.name} product />
              <strong>{item.name}</strong>
              <span>{item.brand || item.designer} · {item.category}</span>
              {item.price && <span>{item.price}</span>}
            </button>
          ))}
        </div>
        {!visible.length && <p className="empty-state">No catalogue pieces match your search.</p>}
      </section>
    </PageShell>
  );
}

function GarmentDetail({ item, serverUrl, go, selectGarment, toggleLike, saveItem, addToBoard, createOutfit, liked, saved, notify }: {
  item?: ArchiveEntity; serverUrl: string; go: (page: Page) => void; selectGarment: (item: ArchiveEntity) => void;
  toggleLike: (id: string) => void; saveItem: (id: string) => void; addToBoard: (id: string) => void; createOutfit: (id: string) => void; liked: boolean; saved: boolean; notify: (message: string) => void;
}) {
  const [product, setProduct] = useState(item);
  const [refreshMessage, setRefreshMessage] = useState("");
  useEffect(() => {
    setProduct(item);
    if (!item?.externalId || item.source !== "channel3") return;
    let active = true;
    fetch(`${serverUrl}/api/archive/products/${encodeURIComponent(item.externalId)}`)
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 503 ? "Live product refresh needs a backend API key." : "Showing the catalogue copy.");
        return response.json();
      })
      .then(current => { if (active) setProduct({ ...item, ...current, image: current.image?.startsWith("/") ? `${serverUrl}${current.image}` : current.image }); })
      .catch(error => { if (active) setRefreshMessage(error instanceof Error ? error.message : "Showing the catalogue copy."); });
    return () => { active = false; };
  }, [item, serverUrl]);
  if (!product) return <PageShell go={go}><p className="empty-state">Select a catalogue piece to view it.</p></PageShell>;
  return <PageShell go={go}>
    <section className="look-detail garment-detail">
      <div className="hero"><ArchiveImage src={product.image} alt={product.name} product /></div>
      <div className="look-body">
        <small>{product.brand || product.designer || "THE ARCHIVE CATALOGUE"} · {product.category || "FASHION"}</small>
        <h1>{product.name}</h1>
        {product.price && <h3>{product.price}</h3>}
        <p className="description">{product.description || "Catalogue item details."}</p>
        {refreshMessage && <p className="empty-state" role="status">{refreshMessage}</p>}
        {product.productUrl && <p className="description">Retail link may be tracked; The Archive may earn a commission.</p>}
        <div className="text-actions">
          <button onClick={() => { toggleLike(product.id); notify(liked ? "Removed from liked items" : "Added to your archive"); }}>{liked ? "♥ LIKED" : "♡ LIKE"}</button>
          <button onClick={() => { saveItem(product.id); notify(saved ? "Removed from saved pieces" : "Piece saved"); }}>{saved ? "SAVED ✓" : "SAVE PIECE"}</button>
          <button onClick={() => addToBoard(product.id)}>ADD TO A BOARD</button>
          <button onClick={() => createOutfit(product.id)}>CREATE AN OUTFIT</button>
          <button onClick={() => selectGarment(product)}>VIEW ON MIRROR →</button>
        </div>
        {product.productUrl && <a className="primary" href={product.productUrl} target="_blank" rel="noreferrer">VIEW AT RETAILER ↗</a>}
      </div>
    </section>
  </PageShell>;
}

function Recommended({ go, notify, pieces, userState, toggleLike, selectGarment, openGarment }: { go: (page: Page) => void; notify: (s: string) => void; pieces: ArchiveEntity[]; userState: ArchiveUserState; toggleLike: (id: string) => void; selectGarment: (item: ArchiveEntity) => void; openGarment: (item: ArchiveEntity) => void }) {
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
              <button className="product-image" onClick={() => openGarment(item)}>
                <ArchiveImage src={item.image} alt={item.name} product />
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

function FashionWeek({ go, fashionLooks, openLook }: { go: (page: Page) => void; fashionLooks: ArchiveEntity[]; openLook: (look: ArchiveEntity) => void }) {
  const { query } = useContext(SearchContext);
  const [city, setCity] = useState("All cities");
  const [season, setSeason] = useState("All seasons");
  const [year, setYear] = useState("All years");
  const looks = fashionLooks.filter((look) => {
    const cityMatch = city === "All cities" || (look.meta || "").toLowerCase().includes(city.toLowerCase());
    const seasonMatch = season === "All seasons" || look.season === season;
    const yearMatch = year === "All years" || String(look.year) === year;
    return cityMatch && seasonMatch && yearMatch && `${look.name} ${look.meta || ""} ${look.designer || ""}`.toLowerCase().includes(query.toLowerCase());
  });
  const seasons = [...new Set(fashionLooks.map(look => look.season).filter(Boolean))].sort();
  const years = [...new Set(fashionLooks.map(look => String(look.year)).filter(value => value !== "undefined"))].sort((a, b) => Number(b) - Number(a));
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
        <div className="chip-scroll">
          {["All seasons", ...seasons].map(item => <button className={season === item ? "active" : ""} onClick={() => setSeason(item)} key={item}>{item}</button>)}
          {["All years", ...years].map(item => <button className={year === item ? "active" : ""} onClick={() => setYear(item)} key={item}>{item}</button>)}
        </div>
        <div className="catalog-title">
          <h2>LATEST LOOKS</h2>
          <span>{looks.length} looks</span>
        </div>
        <div className="fashion-grid">
          {looks.map((look, index) => (
            <button
              className={index === 0 ? "featured" : ""}
              onClick={() => openLook(look)}
              key={look.id}
            >
              <ArchiveImage src={look.image} alt={`${look.name}, ${look.meta}`} />
              <div>
                {look.source === "vogue-runway-weburl-dataset" && <em className="photo-credit">PHOTO D’ILLUSTRATION · UNSPLASH</em>}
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

function Collections({ go, notify, designers, looks, openLook }: { go: (page: Page) => void; notify: (s: string) => void; designers: ArchiveEntity[]; looks: ArchiveEntity[]; openLook: (look: ArchiveEntity) => void }) {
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
                  if (look) { openLook(look); notify(`${designer.name} collection opened`); }
                }}
              >
                view collection
              </button>
            </div>
            <div className="look-grid">
              {designerLooks.map((look) => (
                <button onClick={() => openLook(look)} key={look.id}>
                  <ArchiveImage src={look.image || designer.image} alt={`${designer.name} ${look.name}`} />
                </button>
              ))}
            </div>
          </article>
        ); })}
      </section>
    </PageShell>
  );
}

function Archive({ go, notify, content, userState, saveBoards, saveOutfit, deleteOutfit, openBoardPicker, startOutfit, openGarment, openArchiveLook, selectMirrorItems }: {
  go: (page: Page) => void; notify: (s: string) => void; content: ArchiveEntity[]; userState: ArchiveUserState;
  saveBoards: (boards: ArchiveBoard[]) => Promise<void>; saveOutfit: (outfit: Partial<ArchiveOutfit> & { name: string; garmentIds: string[] }) => Promise<ArchiveOutfit>;
  deleteOutfit: (id: string) => Promise<void>; openBoardPicker: (type: 'garment' | 'outfit', id: string) => void; startOutfit: (id?: string, outfit?: ArchiveOutfit) => void;
  openGarment: (item: ArchiveEntity) => void; openArchiveLook: (item: ArchiveEntity) => void; selectMirrorItems: (ids: string[]) => void;
}) {
  const [tab, setTab] = useState<'PIECES' | 'OUTFITS' | 'BOARDS' | 'LIKES'>('PIECES');
  const [query, setQuery] = useState('');
  const [boardName, setBoardName] = useState('');
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [activeOutfit, setActiveOutfit] = useState<ArchiveOutfit | null>(null);
  const [showBoardPicker, setShowBoardPicker] = useState(false);
  const [boardSearch, setBoardSearch] = useState('');
  const [pickerType, setPickerType] = useState<'garment' | 'outfit'>('garment');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [touchDragIndex, setTouchDragIndex] = useState<number | null>(null);
  const [editingBoard, setEditingBoard] = useState(false);
  const activeBoard = userState.boards.find(board => board.id === activeBoardId);
  useEffect(() => { if (activeOutfit) setActiveOutfit(userState.outfits.find(outfit => outfit.id === activeOutfit.id) || activeOutfit); }, [userState.outfits]);
  const garments = content.filter(item => item.type === 'garment');
  const likes = content.filter(item => userState.likedIds.includes(item.id));
  const pieces = content.filter(item => item.type === 'garment' && (userState.savedItemIds.includes(item.id) || userState.wardrobeItemIds.includes(item.id)));
  const items = (board: ArchiveBoard) => (board.items?.length ? board.items : (board.itemIds || []).map((entityId, position) => ({ entityType: 'look' as const, entityId, position }))).slice().sort((a, b) => a.position - b.position);
  const boardEntity = (item: ArchiveBoardItem) => item.entityType === 'outfit' ? userState.outfits.find(outfit => outfit.id === item.entityId) : content.find(entry => entry.id === item.entityId);
  const boardItems = activeBoard ? items(activeBoard) : [];
  const createBoard = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = boardName.trim();
    if (!name) return;
    const id = window.crypto?.randomUUID?.() || `board-${Date.now()}`;
    try { await saveBoards([...userState.boards, { id, name, description: '', coverImage: '', itemIds: [], items: [] }]); setBoardName(''); setActiveBoardId(id); notify(`Created “${name}”`); }
    catch { notify('Could not save this board. Check the backend connection.'); }
  };
  const saveBoard = async (updated: ArchiveBoard) => {
    try { await saveBoards(userState.boards.map(board => board.id === updated.id ? updated : board)); }
    catch { notify('Could not update this board. Check the backend connection.'); }
  };
  const removeBoard = async () => {
    if (!activeBoard || !window.confirm(`Delete “${activeBoard.name}”? Its garments and outfits will stay in your archive.`)) return;
    try { await saveBoards(userState.boards.filter(board => board.id !== activeBoard.id)); setActiveBoardId(null); notify('Board deleted'); }
    catch { notify('Could not delete this board.'); }
  };
  const addSelected = async () => {
    if (!activeBoard) return;
    const next = [...boardItems];
    for (const entityId of selectedIds) if (!next.some(item => item.entityType === pickerType && item.entityId === entityId)) next.push({ entityType: pickerType, entityId, addedAt: new Date().toISOString(), position: next.length });
    await saveBoard({ ...activeBoard, items: next, itemIds: next.map(item => item.entityId) });
    setShowBoardPicker(false); setSelectedIds([]); notify(`${selectedIds.length} item(s) added to board`);
  };
  const removeBoardItem = (item: ArchiveBoardItem) => { if (activeBoard) void saveBoard({ ...activeBoard, items: boardItems.filter(entry => !(entry.entityType === item.entityType && entry.entityId === item.entityId)).map((entry, position) => ({ ...entry, position })), itemIds: boardItems.filter(entry => !(entry.entityType === item.entityType && entry.entityId === item.entityId)).map(entry => entry.entityId) }); };
  const reorder = (source: number, target: number) => {
    if (!activeBoard || source === target) return;
    const next = [...boardItems]; const [moved] = next.splice(source, 1); next.splice(target, 0, moved);
    void saveBoard({ ...activeBoard, items: next.map((item, position) => ({ ...item, position })), itemIds: next.map(item => item.entityId) });
  };
  const filteredGarments = garments.filter(item => `${item.name} ${item.designer || ''} ${item.category || ''}`.toLowerCase().includes(boardSearch.toLowerCase()));
  const filteredOutfits = userState.outfits.filter(item => `${item.name} ${item.description}`.toLowerCase().includes(boardSearch.toLowerCase()));
  const saveOutfitEdits = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!activeOutfit) return;
    const form = new FormData(event.currentTarget);
    try { const saved = await saveOutfit({ ...activeOutfit, name: String(form.get('name') || ''), description: String(form.get('description') || ''), coverImage: String(form.get('coverImage') || ''), garmentIds: activeOutfit.garmentIds }); setActiveOutfit(saved); notify('Outfit updated'); }
    catch { notify('Could not update this outfit.'); }
  };
  const deleteActiveOutfit = async () => { if (!activeOutfit || !window.confirm(`Delete “${activeOutfit.name}”? The garments will stay in your archive.`)) return; await deleteOutfit(activeOutfit.id); setActiveOutfit(null); notify('Outfit deleted'); };
  const outfitGarments = activeOutfit?.garmentIds.map(id => garments.find(item => item.id === id)).filter(Boolean) as ArchiveEntity[] || [];
  const searchFilter = (item: ArchiveEntity) => item.name.toLowerCase().includes(query.toLowerCase());
  return <PageShell go={go}><section className="content-page archive curated-archive">
    <div className="title-row"><h1>MY ARCHIVE</h1><span>{pieces.length} pieces · {userState.outfits.length} outfits · {userState.boards.length} boards</span></div>
    <label className="search"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search your archive" /></label>
    {activeOutfit ? <section className="archive-detail-panel">
      <button className="archive-back" onClick={() => setActiveOutfit(null)}>← MY OUTFITS</button>
      <div className="section-row"><h2>{activeOutfit.name}</h2><span>{outfitGarments.length} garments</span></div>
      <div className="group-grid">{outfitGarments.map(item => <button className="group-card" key={item.id} onClick={() => openGarment(item)}><ArchiveImage src={item.image} alt={item.name} product /><strong>{item.name}</strong><span>{item.designer}</span></button>)}</div>
      <form className="curation-edit-form" onSubmit={saveOutfitEdits}><label>NAME<input name="name" defaultValue={activeOutfit.name} maxLength={100} required /></label><label>DESCRIPTION<textarea name="description" defaultValue={activeOutfit.description} maxLength={1000} /></label><label>COVER IMAGE URL<input name="coverImage" defaultValue={activeOutfit.coverImage} /></label><div className="text-actions"><button type="submit">SAVE CHANGES</button><button type="button" onClick={() => startOutfit(undefined, activeOutfit)}>EDIT GARMENTS</button><button type="button" onClick={() => openBoardPicker('outfit', activeOutfit.id)}>ADD TO BOARDS</button><button type="button" onClick={() => selectMirrorItems(activeOutfit.garmentIds)}>SEND TO MIRROR</button><button type="button" onClick={() => void deleteActiveOutfit()}>DELETE OUTFIT</button></div></form>
    </section> : activeBoard ? <section className="archive-board-detail">
      <button className="archive-back" onClick={() => { setActiveBoardId(null); setEditingBoard(false); }}>← MY BOARDS</button>
      {editingBoard ? <form className="curation-edit-form" onSubmit={event => { event.preventDefault(); if (!activeBoard) return; const form = new FormData(event.currentTarget); void saveBoard({ ...activeBoard, name: String(form.get('name') || activeBoard.name), description: String(form.get('description') || ''), coverImage: String(form.get('coverImage') || activeBoard.coverImage || '') }); setEditingBoard(false); }}><label>BOARD NAME<input name="name" defaultValue={activeBoard.name} maxLength={60} required /></label><label>DESCRIPTION<textarea name="description" defaultValue={activeBoard.description} maxLength={500} /></label><label>COVER IMAGE URL<input name="coverImage" defaultValue={activeBoard.coverImage || ''} /></label><button type="submit">SAVE BOARD</button></form> : <><div className="section-row board-detail-heading"><div><h2>{activeBoard.name}</h2><span>{boardItems.length} items</span><p>{activeBoard.description}</p></div><div><button onClick={() => setEditingBoard(true)}>EDIT BOARD</button><button onClick={removeBoard}>DELETE BOARD</button><button onClick={() => { setBoardSearch(''); setSelectedIds([]); setShowBoardPicker(true); }}>+ ADD ITEMS</button></div></div>
      <div className="group-grid board-editorial-grid">{boardItems.map((item, index) => { const entity = boardEntity(item); if (!entity) return null; return <article className="group-card board-item-card" key={`${item.entityType}:${item.entityId}`} draggable onTouchStart={() => setTouchDragIndex(index)} onTouchEnd={() => { if (touchDragIndex !== null) reorder(touchDragIndex, index); setTouchDragIndex(null); }} onDragStart={event => event.dataTransfer.setData('text/plain', String(index))} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); reorder(Number(event.dataTransfer.getData('text/plain')), index); }}><button className="board-item-open" onClick={() => item.entityType === 'outfit' ? setActiveOutfit(entity as ArchiveOutfit) : item.entityType === 'garment' ? openGarment(entity as ArchiveEntity) : openArchiveLook(entity as ArchiveEntity)}><ArchiveImage src={item.entityType === 'outfit' ? (entity as ArchiveOutfit).coverImage : (entity as ArchiveEntity).image} alt={entity.name} product={item.entityType === 'garment'} /><strong>{entity.name}</strong><span>{item.entityType.toUpperCase()} · {item.entityType === 'outfit' ? `${(entity as ArchiveOutfit).garmentIds.length} garments` : (entity as ArchiveEntity).designer || 'THE ARCHIVE'}</span></button><button className="remove-board-item" onClick={() => removeBoardItem(item)}>REMOVE FROM BOARD</button></article>; })}</div>
      {boardItems.length === 0 && <p className="empty-state">Your board is ready. Add garments or outfits to start curating.</p>}</>}
    </section> : <>
      <div className="tabs archive-tabs">{(['PIECES','OUTFITS','BOARDS','LIKES'] as const).map(item => <button className={tab === item ? 'active' : ''} onClick={() => setTab(item)} key={item}>MY {item}</button>)}</div>
      {tab === 'PIECES' && <><div className="section-row"><h2>MY PIECES</h2><span>{pieces.length} pieces</span></div><div className="group-grid">{pieces.filter(searchFilter).map(item => <button className="group-card" key={item.id} onClick={() => openGarment(item)}><ArchiveImage src={item.image} alt={item.name} product /><strong>{item.name}</strong><span>{item.designer || item.brand} · {item.category}</span></button>)}</div>{!pieces.length && <p className="empty-state">Save garments to start your personal archive.</p>}</>}
      {tab === 'OUTFITS' && <><div className="section-row"><h2>MY OUTFITS</h2><button onClick={() => startOutfit()}>+ CREATE OUTFIT</button></div><div className="group-grid">{userState.outfits.filter(item => item.name.toLowerCase().includes(query.toLowerCase())).map(outfit => <button className="group-card" key={outfit.id} onClick={() => setActiveOutfit(outfit)}><ArchiveImage src={outfit.coverImage || garments.find(item => item.id === outfit.garmentIds[0])?.image || ''} alt={outfit.name} /><strong>{outfit.name}</strong><span>{outfit.garmentIds.length} garments · {outfit.createdAt ? new Date(outfit.createdAt).toLocaleDateString() : 'Saved outfit'}</span></button>)}</div>{!userState.outfits.length && <p className="empty-state">Create an outfit from your garments. It will stay separate from your boards.</p>}</>}
      {tab === 'BOARDS' && <><div className="section-row"><h2>MY BOARDS</h2><span>{userState.boards.length} boards</span></div><form className="board-create-form" onSubmit={createBoard}><input value={boardName} onChange={event => setBoardName(event.target.value)} maxLength={60} placeholder="Name your new board" aria-label="New board name" /><button type="submit" disabled={!boardName.trim()}>CREATE BOARD</button></form><div className="archive-board-grid">{userState.boards.map(board => <button className="archive-board-card" type="button" onClick={() => setActiveBoardId(board.id)} key={board.id}><div className="archive-board-cover">{board.coverImage ? <ArchiveImage src={board.coverImage} alt={board.name} /> : items(board).slice(0, 4).map(entry => { const entity = boardEntity(entry); return entity ? <ArchiveImage key={`${entry.entityType}:${entry.entityId}`} src={entry.entityType === 'outfit' ? (entity as ArchiveOutfit).coverImage : (entity as ArchiveEntity).image} alt="" product={entry.entityType === 'garment'} /> : null; })}{!items(board).length && <span className="archive-board-empty-cover">YOUR BOARD</span>}</div><strong>{board.name}</strong><span>{items(board).length} items · {items(board).slice(0, 3).map(item => item.entityType).join(' / ') || 'EMPTY BOARD'}</span></button>)}</div>{!userState.boards.length && <p className="empty-state">Create a board to organize garments and outfits.</p>}</>}
      {tab === 'LIKES' && <><div className="section-row"><h2>MY LIKES</h2><span>{likes.length} pieces</span></div><div className="group-grid">{likes.filter(searchFilter).map(item => <button className="group-card" key={item.id} onClick={() => item.type === 'garment' ? openGarment(item) : openArchiveLook(item)}><ArchiveImage src={item.image} alt={item.name} product={item.type === 'garment'} /><strong>{item.name}</strong><span>{item.type.toUpperCase()} · {item.designer || 'THE ARCHIVE'}</span></button>)}</div></>}
    </>}
    {showBoardPicker && activeBoard && <div className="board-picker-overlay"><section className="board-picker" role="dialog" aria-modal="true" aria-label={`Add items to ${activeBoard.name}`}><div className="board-picker-header"><div><span>ADD ITEMS TO</span><strong>{activeBoard.name}</strong></div><button onClick={() => setShowBoardPicker(false)} aria-label="Close picker">×</button></div><div className="tabs"><button className={pickerType === 'garment' ? 'active' : ''} onClick={() => { setPickerType('garment'); setSelectedIds([]); }}>GARMENTS</button><button className={pickerType === 'outfit' ? 'active' : ''} onClick={() => { setPickerType('outfit'); setSelectedIds([]); }}>OUTFITS</button></div><label className="search"><span>⌕</span><input value={boardSearch} onChange={event => setBoardSearch(event.target.value)} placeholder={`Search ${pickerType}s`} /></label><div className="board-picker-grid">{(pickerType === 'garment' ? filteredGarments : filteredOutfits).map(entity => { const id = entity.id; const selected = selectedIds.includes(id); const already = boardItems.some(item => item.entityType === pickerType && item.entityId === id); const image = pickerType === 'outfit' ? (entity as ArchiveOutfit).coverImage : (entity as ArchiveEntity).image; return <button className={`board-picker-item ${selected ? 'selected' : ''}`} key={id} disabled={already} onClick={() => setSelectedIds(old => selected ? old.filter(entry => entry !== id) : [...old, id])}><ArchiveImage src={image} alt={entity.name} product={pickerType === 'garment'} /><strong>{entity.name}</strong><span>{already ? 'ALREADY ADDED' : selected ? 'SELECTED' : pickerType.toUpperCase()}</span></button>; })}</div><button className="primary" disabled={!selectedIds.length} onClick={() => void addSelected()}>ADD {selectedIds.length || ''} ITEMS</button></section></div>}
  </section></PageShell>;
}

function AddToBoardModal({ type, entityId, userState, saveBoards, close, notify }: { type: 'garment' | 'outfit'; entityId: string; userState: ArchiveUserState; saveBoards: (boards: ArchiveBoard[]) => Promise<void>; close: () => void; notify: (s: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newName.trim();
    const boards = [...userState.boards];
    if (name) boards.push({ id: window.crypto?.randomUUID?.() || `board-${Date.now()}`, name, description: '', itemIds: [], items: [] });
    const targets = boards.filter(board => selected.includes(board.id) || (!!name && board.name === name && board.id === boards[boards.length - 1].id));
    if (!targets.length) return;
    const next = boards.map(board => targets.some(target => target.id === board.id) && !board.items?.some(item => item.entityType === type && item.entityId === entityId)
      ? { ...board, items: [...(board.items || []), { entityType: type, entityId, addedAt: new Date().toISOString(), position: board.items?.length || 0 }], itemIds: [...new Set([...(board.itemIds || []), entityId])] } : board);
    try { await saveBoards(next); close(); notify('Saved to selected board(s)'); }
    catch { notify('Could not update your boards. Check the backend connection.'); }
  };
  return <div className="board-picker-overlay"><form className="board-picker add-board-modal" role="dialog" aria-modal="true" onSubmit={add}><div className="board-picker-header"><div><span>ORGANIZE THIS {type.toUpperCase()}</span><strong>ADD TO A BOARD</strong></div><button type="button" onClick={close} aria-label="Close">×</button></div><div className="add-board-list">{userState.boards.map(board => <label key={board.id}><input type="checkbox" checked={selected.includes(board.id)} onChange={event => setSelected(ids => event.target.checked ? [...ids, board.id] : ids.filter(id => id !== board.id))} /><span><strong>{board.name}</strong><small>{board.items?.length || board.itemIds?.length || 0} items</small></span><ArchiveImage src={board.coverImage || ''} alt="" /></label>)}{!userState.boards.length && <p className="empty-state">Create your first board here.</p>}</div><label className="create-board-inline">NEW BOARD<input value={newName} onChange={event => setNewName(event.target.value)} maxLength={60} placeholder="e.g. Parisian tailoring" /></label><button className="primary" type="submit" disabled={!selected.length && !newName.trim()}>SAVE TO BOARD</button></form></div>;
}

function OutfitBuilder({ garments, initialGarmentId, outfit, saveOutfit, close, notify }: { garments: ArchiveEntity[]; initialGarmentId?: string; outfit?: ArchiveOutfit; saveOutfit: (value: Partial<ArchiveOutfit> & { name: string; garmentIds: string[] }) => Promise<ArchiveOutfit>; close: () => void; notify: (s: string) => void }) {
  const [name, setName] = useState(outfit?.name || '');
  const [description, setDescription] = useState(outfit?.description || '');
  const [selectedIds, setSelectedIds] = useState<string[]>(outfit?.garmentIds || (initialGarmentId ? [initialGarmentId] : []));
  const [search, setSearch] = useState('');
  const selected = selectedIds.map(id => garments.find(item => item.id === id)).filter(Boolean) as ArchiveEntity[];
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try { await saveOutfit({ ...(outfit || {}), name: name.trim(), description, garmentIds: selectedIds, coverImage: outfit?.coverImage || selected[0]?.image || '' }); close(); notify(outfit ? 'Outfit updated' : 'Outfit saved to My Outfits'); }
    catch { notify('Could not save this outfit. Check the backend connection.'); }
  };
  const visible = garments.filter(item => `${item.name} ${item.designer || ''} ${item.category || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="board-picker-overlay"><form className="board-picker outfit-builder" role="dialog" aria-modal="true" onSubmit={submit}><div className="board-picker-header"><div><span>{outfit ? 'EDIT YOUR LOOK' : 'STYLE YOUR PIECES'}</span><strong>{outfit ? 'EDIT OUTFIT' : 'CREATE AN OUTFIT'}</strong></div><button type="button" onClick={close}>×</button></div><label className="create-board-inline">OUTFIT NAME<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Name this outfit" /></label><label className="create-board-inline">DESCRIPTION<textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={1000} placeholder="Add a note about this look" /></label><div className="outfit-composition">{selected.map(item => <article key={item.id}><ArchiveImage src={item.image} alt={item.name} product /><strong>{item.name}</strong><button type="button" onClick={() => setSelectedIds(ids => ids.filter(id => id !== item.id))}>REMOVE</button></article>)}{!selected.length && <p>Select at least one garment below.</p>}</div><label className="search"><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Add garments" /></label><div className="board-picker-grid">{visible.map(item => <button type="button" className={`board-picker-item ${selectedIds.includes(item.id) ? 'selected' : ''}`} key={item.id} onClick={() => setSelectedIds(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id])}><ArchiveImage src={item.image} alt={item.name} product /><strong>{item.name}</strong><span>{selectedIds.includes(item.id) ? 'SELECTED' : 'ADD PIECE'}</span></button>)}</div><button className="primary" type="submit" disabled={!name.trim() || !selectedIds.length}>SAVE OUTFIT</button></form></div>;
}

function Look({ go, notify, look, garments, selectLook, saveItem, toggleLike, liked, serverUrl, openGarment }: { go: (page: Page) => void; notify: (s: string) => void; look?: ArchiveEntity; garments: ArchiveEntity[]; selectLook: (look: ArchiveEntity) => void; saveItem: (id: string) => void; toggleLike: (id: string) => void; liked: boolean; serverUrl: string; openGarment: (item: ArchiveEntity) => void }) {
  const [linkedPieces, setLinkedPieces] = useState<ArchiveEntity[]>([]);
  useEffect(() => {
    let active = true;
    if (!look?.id || look.source !== "vogue-runway-weburl-dataset") {
      setLinkedPieces(garments.filter(item => look?.itemIds?.includes(item.id)));
      return () => { active = false; };
    }
    fetch(`${serverUrl}/api/archive/runway-looks/${encodeURIComponent(look.id)}/garments`)
      .then(response => response.ok ? response.json() : [])
      .then(rows => { if (active) setLinkedPieces(rows.map((row: any) => row.garment).filter(Boolean).map((item: ArchiveEntity) => ({ ...item, image: item.image?.startsWith("/") ? `${serverUrl}${item.image}` : item.image }))); })
      .catch(() => { if (active) setLinkedPieces([]); });
    return () => { active = false; };
  }, [look, garments, serverUrl]);
  return (
    <PageShell go={go}>
      <section className="look-detail">
        <div className="hero">
          <ArchiveImage src={look?.image || runwayPlaceholder} alt={look?.name || "Runway ensemble"} />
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
          {look?.source === "vogue-runway-weburl-dataset" && <p className="description">Photo d’illustration Unsplash, pas la photo originale du défilé. <a href={look.imageCreditUrl} target="_blank" rel="noreferrer">Crédit photo ↗</a></p>}
          <h3>GARMENTS IN THIS LOOK</h3>
          <div className="garment-list">
            {linkedPieces.map((item) => (
              <button className="garment runway-garment-link" key={item.id} onClick={() => openGarment(item)}>
                <ArchiveImage src={item.image} alt={item.name} product />
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.designer} · {item.category}</span>
                </div>
                <button onClick={() => { saveItem(item.id); notify(`${item.name} saved`); }}>♡</button>
              </button>
            ))}
            {!linkedPieces.length && <p className="empty-state">No garments are explicitly linked to this look yet.</p>}
          </div>
          <div className="text-actions">
            {look && <button onClick={() => { toggleLike(look.id); notify(liked ? 'Removed from likes' : 'Added to My Likes'); }}>{liked ? '♥ LIKED' : '♡ LIKE LOOK'}</button>}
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
          <ArchiveImage
            className="mirror-preview"
            src={selectedOutfit?.image || runwayPlaceholder}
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
              <ArchiveImage src={item.image} alt={item.name} />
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
                <ArchiveImage src={piece.image} alt={piece.name} product />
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
                  <ArchiveImage src={piece.image} alt={piece.name} product />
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
              {outfits.slice(0, 3).map(look => <button key={look.id} onClick={() => { selectLook(look); notify(`${look.name} sent to mirror`); }}><ArchiveImage src={look.image} alt={look.name} /><span><strong>{look.name}</strong><small>{look.meta}</small></span><i>＋</i></button>)}
              {allPieces.slice(0, 4).map((piece, index) => <button key={piece.id} onClick={() => togglePiece(index)}><ArchiveImage src={piece.image} alt={piece.name} product /><span><strong>{piece.name}</strong><small>{piece.designer}</small></span><i>＋</i></button>)}
            </div>
          </section>
        )}
      </section>
      {mirrorPreviewOpen && (
        <div className="phone-mirror-overlay" role="dialog" aria-modal="true" aria-label="Smart mirror preview on this phone">
          <div className="phone-mirror-preview">
            <header><span>THE ARCHIVE · SMART MIRROR</span><button onClick={() => setMirrorPreviewOpen(false)} aria-label="Close preview">×</button></header>
            <div className="phone-mirror-canvas"><ArchiveImage src={selectedOutfit?.image || runwayPlaceholder} alt={selectedOutfit?.name || "Mirror look preview"} /><div><small>YOUR LOOK</small><h2>{selectedOutfit?.name || "Your wardrobe, reimagined."}</h2><span>{syncedItems.length} pieces selected</span></div></div>
            <div className="phone-preview-pieces">{syncedItems.length ? syncedItems.map(item => <article key={item.id}><ArchiveImage src={item.image} alt={item.name} product /><span><strong>{item.name}</strong><small>{item.category} · {item.color}</small></span></article>) : <p>No pieces selected. Choose a suggestion on the Mirror screen.</p>}</div>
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
              <ArchiveImage src={item.image} alt={item.name} product />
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

function Wardrobe({ go, notify, items, userState, toggleWardrobe, openGarment }: { go: (page: Page) => void; notify: (s: string) => void; items: ArchiveEntity[]; userState: ArchiveUserState; toggleWardrobe: (id: string) => void; openGarment: (item: ArchiveEntity) => void }) {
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
              <button onClick={() => openGarment(item)}>
                <ArchiveImage src={item.image} alt={item.name} product />
              </button>
              <div>
                <button onClick={() => openGarment(item)}><strong>{item.name}</strong></button>
                <span>↗</span>
              </div>
              <button className="send" onClick={() => { toggleWardrobe(item.id); notify(`${item.name} removed from wardrobe`); }}>
                Remove from wardrobe <span>×</span>
              </button>
            </article>
          ))}
          {items.filter(item => !userState.wardrobeItemIds.includes(item.id)).map(item => (
            <article className="piece-card" key={`available-${item.id}`}>
              <button onClick={() => openGarment(item)}><ArchiveImage src={item.image} alt={item.name} product /></button>
              <div><button onClick={() => openGarment(item)}><strong>{item.name}</strong></button><span>↗</span></div>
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
  const fallbackServerUrl = import.meta.env.VITE_BACKEND_URL || `http://${window.location.hostname}:8080`;
  const [userId] = useState(() => localStorage.getItem("the-archive-user-id") || "default");
  const [socket, setSocket] = useState<any>(null);
  const [connected, setConnected] = useState(false);
  const [mirrorState, setMirrorState] = useState<MirrorState>({ selectedItems: [] });
  const [selectedGarment, setSelectedGarment] = useState<ArchiveEntity>();
  const [selectedLook, setSelectedLook] = useState<ArchiveEntity>();
  const [content, setContent] = useState<ArchiveEntity[]>([]);
  const [archiveState, setArchiveState] = useState<ArchiveUserState>(emptyUserState);
  const [catalogError, setCatalogError] = useState("");
  const [boardPickerTarget, setBoardPickerTarget] = useState<{ type: 'garment' | 'outfit'; id: string } | null>(null);
  const [outfitBuilder, setOutfitBuilder] = useState<{ seed?: string; outfit?: ArchiveOutfit } | null>(null);
  const setServerUrl = (url: string) => { setServerUrlValue(url); localStorage.setItem("archive-mirror-server", url); };
  useEffect(() => {
    let active = true;
    const fetchArchive = async (baseUrl: string) => {
      const [contentResponse, stateResponse] = await Promise.all([
        fetch(`${baseUrl}/api/archive/content`),
        fetch(`${baseUrl}/api/archive/state/${encodeURIComponent(userId)}`),
      ]);
      if (!contentResponse.ok || !stateResponse.ok) throw new Error("The shared archive could not be loaded.");
      return { entries: await contentResponse.json(), state: await stateResponse.json() };
    };
    const load = async () => {
      try {
        let response: { entries: ArchiveEntity[]; state: ArchiveUserState };
        let connectedUrl = serverUrl;
        try {
          response = await fetchArchive(serverUrl);
        } catch (error) {
          if (serverUrl.replace(/\/$/, "") === fallbackServerUrl.replace(/\/$/, "")) throw error;
          response = await fetchArchive(fallbackServerUrl);
          connectedUrl = fallbackServerUrl;
        }
        if (!active) return;
        if (connectedUrl !== serverUrl) setServerUrl(connectedUrl);
        setContent(response.entries.map((entry: ArchiveEntity) => ({ ...entry, image: entry.image?.startsWith("/") ? `${connectedUrl}${entry.image}` : entry.image })));
        setArchiveState({ ...emptyUserState, ...response.state });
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
      connection.on("archive:state", (state: ArchiveUserState) => setArchiveState(current => ({ ...emptyUserState, ...state, outfits: state.outfits || current.outfits })));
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
      setArchiveState({ ...emptyUserState, ...saved, outfits: saved.outfits || archiveState.outfits });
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
  const saveOutfit = async (value: Partial<ArchiveOutfit> & { name: string; garmentIds: string[] }): Promise<ArchiveOutfit> => {
    const editing = Boolean(value.id);
    const endpoint = `${serverUrl}/api/archive/state/${encodeURIComponent(userId)}/outfits${editing ? `/${encodeURIComponent(value.id!)}` : ''}`;
    const response = await fetch(endpoint, { method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
    if (!response.ok) throw new Error('Could not save this outfit.');
    const outfit: ArchiveOutfit = await response.json();
    setArchiveState(state => ({ ...state, outfits: editing ? state.outfits.map(item => item.id === outfit.id ? outfit : item) : [outfit, ...state.outfits] }));
    return outfit;
  };
  const deleteOutfit = async (id: string) => {
    const response = await fetch(`${serverUrl}/api/archive/state/${encodeURIComponent(userId)}/outfits/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Could not delete this outfit.');
    setArchiveState(state => ({ ...state, outfits: state.outfits.filter(item => item.id !== id), boards: state.boards.map(board => ({ ...board, items: (board.items || []).filter(item => !(item.entityType === 'outfit' && item.entityId === id)), itemIds: (board.itemIds || []).filter(itemId => itemId !== id) })) }));
  };
  const saveBoards = async (boards: ArchiveBoard[]) => updateArchiveState({ ...archiveState, boards });
  const selectMirrorItems = (ids: string[]) => {
    const selected = ids.map(id => content.find(item => item.id === id)).filter(Boolean).map((item: any) => ({ id: item.id, name: item.name, category: String(item.category || 'clothing').toLowerCase(), slot: item.slot, color: item.color || '', image: item.image, designer: item.designer || '', price: item.price }));
    const next = { ...mirrorState, source: 'mobile', selectedItems: selected, cameraRequested: true, launch: true, updatedAt: Date.now() };
    publishMirrorState(next); setMirrorState(next); go('mirror');
  };
  const selectGarment = (item: ArchiveEntity) => {
    const selectedItem: MirrorItem = { id: item.id, name: item.name, category: String(item.category || "clothing").toLowerCase(), slot: item.slot, color: item.color || "", image: item.image, designer: item.designer || "", price: item.price };
    const current = mirrorState.selectedItems || [];
    const next = [...current.filter(selected => !selectedItem.slot || selected.slot !== selectedItem.slot), selectedItem];
    publishMirrorState({ ...mirrorState, source: "mobile", selectedItems: next, cameraRequested: true, launch: true });
    setMirrorState({ ...mirrorState, source: "mobile", selectedItems: next, updatedAt: Date.now() });
    go("mirror");
  };
  const openGarment = (item: ArchiveEntity) => { setSelectedGarment(item); go("garment"); };
  const openLook = (look: ArchiveEntity) => { setSelectedLook(look); go("look"); };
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
          {page === "browse" && <Browse go={go} pieces={garments} openGarment={openGarment} />}
          {page === "garment" && <GarmentDetail item={selectedGarment} serverUrl={serverUrl} go={go} selectGarment={selectGarment} toggleLike={(id) => toggleArchiveList("likedIds", id)} saveItem={saveItem} addToBoard={(id) => setBoardPickerTarget({ type: 'garment', id })} createOutfit={(id) => setOutfitBuilder({ seed: id })} liked={!!selectedGarment && archiveState.likedIds.includes(selectedGarment.id)} saved={!!selectedGarment && archiveState.savedItemIds.includes(selectedGarment.id)} notify={notify} />}
          {page === "recommended" && <Recommended {...props} pieces={garments} userState={archiveState} toggleLike={(id) => toggleArchiveList("likedIds", id)} selectGarment={selectGarment} openGarment={openGarment} />}
          {page === "fashion" && <FashionWeek go={go} fashionLooks={looks} openLook={openLook} />}
          {page === "collections" && <Collections {...props} designers={designers} looks={looks} openLook={openLook} />}
          {page === "archive" && <Archive {...props} content={content} userState={archiveState} saveBoards={saveBoards} saveOutfit={saveOutfit} deleteOutfit={deleteOutfit} openBoardPicker={(type, id) => setBoardPickerTarget({ type, id })} startOutfit={(id, outfit) => setOutfitBuilder({ seed: id, outfit })} openGarment={openGarment} openArchiveLook={openLook} selectMirrorItems={selectMirrorItems} />}
          {page === "look" && <Look {...props} look={selectedLook || looks[0]} garments={garments} selectLook={selectLook} saveItem={saveItem} toggleLike={(id) => toggleArchiveList('likedIds', id)} liked={!!selectedLook && archiveState.likedIds.includes(selectedLook.id)} serverUrl={serverUrl} openGarment={openGarment} />}
          {page === "mirror" && <Mirror {...props} mirrorState={mirrorState} publishMirrorState={publishMirrorState} sendMirrorCommand={sendMirrorCommand} connected={connected} serverUrl={serverUrl} setServerUrl={setServerUrl} looks={looks} garments={garments} selectLook={selectLook} saveCurrentLook={saveCurrentLook} />}
          {page === "scan" && <Scan go={go} garments={garments} addToWardrobe={addToWardrobe} />}
          {page === "profile" && <Profile {...props} />}
          {page === "wardrobe" && <Wardrobe {...props} items={garments} userState={archiveState} toggleWardrobe={(id) => toggleArchiveList("wardrobeItemIds", id)} openGarment={openGarment} />}
          {boardPickerTarget && <AddToBoardModal type={boardPickerTarget.type} entityId={boardPickerTarget.id} userState={archiveState} saveBoards={saveBoards} close={() => setBoardPickerTarget(null)} notify={notify} />}
          {outfitBuilder && <OutfitBuilder garments={garments} initialGarmentId={outfitBuilder.seed} outfit={outfitBuilder.outfit} saveOutfit={saveOutfit} close={() => setOutfitBuilder(null)} notify={notify} />}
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
