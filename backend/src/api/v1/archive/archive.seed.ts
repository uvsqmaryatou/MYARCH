import { ArchiveContent, UserArchive, UserOutfit } from './archive.model';

// Canonical development catalog. Stable IDs are shared by the phone, API and mirror.
const content = [
  { _id: 'look-milan-ss25-12', type: 'look', name: 'Look 12', meta: 'Milan · SS25', city: 'Milan', season: 'SS25', designer: 'Miu Miu', image: '/media/4c00d.png', itemIds: ['garment-ivory-blazer', 'garment-navy-trousers', 'garment-strappy-sandal'], description: 'Sculptural ivory tailoring with navy wide-leg trousers.' },
  { _id: 'look-paris-ss25-08', type: 'look', name: 'Look 08', meta: 'Paris · SS25', city: 'Paris', season: 'SS25', designer: 'Jacquemus', image: '/media/0aec7.png', itemIds: ['garment-maison-top', 'garment-sculptural-coat'] },
  { _id: 'look-paris-street-21', type: 'look', name: 'Look 21', meta: 'Paris street style', city: 'Paris', season: 'Street style', designer: 'The Archive', image: '/media/street-style-a.jpg', itemIds: ['garment-sculptural-coat', 'garment-strappy-sandal'] },
  { _id: 'look-milan-street-17', type: 'look', name: 'Look 17', meta: 'Milan street style', city: 'Milan', season: 'Street style', designer: 'The Archive', image: '/media/street-style-b.jpg', itemIds: ['garment-ivory-blazer', 'garment-hunter-boot'] },
  { _id: 'look-copenhagen-ss25-04', type: 'look', name: 'Look 04', meta: 'Copenhagen · SS25', city: 'Copenhagen', season: 'SS25', designer: 'Saint Laurent', image: '/media/c8811.png', itemIds: ['garment-maison-top', 'garment-navy-trousers', 'garment-strappy-sandal'] },
  { _id: 'look-new-york-street-29', type: 'look', name: 'Look 29', meta: 'New York street style', city: 'New York', season: 'Street style', designer: 'The Archive', image: '/media/street-style-c.jpg', itemIds: ['garment-hunter-boot', 'garment-sculptural-coat'] },
  { _id: 'garment-ivory-blazer', type: 'garment', name: 'Ivory blazer', designer: 'Miu Miu', category: 'Clothing', slot: 'upper', color: 'Ivory', price: '$890', image: '/media/c3d31.png' },
  { _id: 'garment-navy-trousers', type: 'garment', name: 'Wide-leg navy trousers', designer: 'Miu Miu', category: 'Clothing', slot: 'lower', color: 'Navy', price: '$620', image: '/media/bee05.png' },
  { _id: 'garment-strappy-sandal', type: 'garment', name: 'Minimal strappy sandal', designer: 'The Archive', category: 'Shoes', slot: 'shoes', color: 'Black', price: '$420', image: '/media/4baf3.png' },
  { _id: 'garment-sculptural-coat', type: 'garment', name: 'Sculptural black coat', designer: 'Acne Studios', category: 'Clothing', slot: 'outerwear', color: 'Black', price: '$1,180', image: '/media/4fee6.png' },
  { _id: 'garment-hunter-boot', type: 'garment', name: 'Hunter red boot', designer: 'Hunter', category: 'Shoes', slot: 'shoes', color: 'Red', price: '$390', image: '/media/3e3f3.png' },
  { _id: 'garment-maison-top', type: 'garment', name: 'Maison Margiela top', designer: 'Maison Margiela', category: 'Clothing', slot: 'upper', color: 'White', price: '$540', image: '/media/f07b2.png' },
  { _id: 'test-fern-ribbed-tee', type: 'garment', name: 'Green Cotton T-Shirt', designer: 'Mossline Studio', category: 'Clothing', slot: 'upper', color: 'Sage green', price: '$68', image: '/media/test-fern-ribbed-tee.svg' },
  { _id: 'test-pistachio-cotton-tee', type: 'garment', name: 'Pistachio T-Shirt', designer: 'Verdant Form', category: 'Clothing', slot: 'upper', color: 'Pistachio green', price: '$54', image: '/media/test-pistachio-cotton-tee.svg' },
  { _id: 'test-forest-pocket-tee', type: 'garment', name: 'Forest Green T-Shirt', designer: 'Fieldnote Goods', category: 'Clothing', slot: 'upper', color: 'Forest green', price: '$62', image: '/media/test-forest-pocket-tee.svg' },
  { _id: 'garment-sand-pleated-trousers', type: 'garment', name: 'Sand Pleated Trousers', designer: 'The Archive Studio', category: 'Clothing', slot: 'lower', color: 'Sand', price: '$145', image: '/media/catalog-sand-pleated-trousers.svg' },
  { _id: 'garment-ink-straight-trousers', type: 'garment', name: 'Ink Straight-Leg Trousers', designer: 'Northline Atelier', category: 'Clothing', slot: 'lower', color: 'Ink', price: '$165', image: '/media/catalog-ink-straight-trousers.svg' },
  { _id: 'garment-olive-cargo-pants', type: 'garment', name: 'Olive Cargo Pants', designer: 'Fieldnote Goods', category: 'Clothing', slot: 'lower', color: 'Olive', price: '$138', image: '/media/catalog-olive-cargo-pants.svg' },
  { _id: 'garment-clay-ribbed-top', type: 'garment', name: 'Clay Ribbed Top', designer: 'Mossline Studio', category: 'Clothing', slot: 'upper', color: 'Clay', price: '$72', image: '/media/catalog-clay-ribbed-top.svg' },
  { _id: 'garment-cream-poplin-blouse', type: 'garment', name: 'Cream Poplin Blouse', designer: 'Atelier Orla', category: 'Clothing', slot: 'upper', color: 'Cream', price: '$118', image: '/media/catalog-cream-poplin-blouse.svg' },
  { _id: 'garment-cocoa-tailored-jacket', type: 'garment', name: 'Cocoa Tailored Jacket', designer: 'The Archive Studio', category: 'Clothing', slot: 'outerwear', color: 'Cocoa', price: '$240', image: '/media/catalog-cocoa-tailored-jacket.svg' },
  { _id: 'garment-cobalt-midi-dress', type: 'garment', name: 'Cobalt Midi Dress', designer: 'Studio Lune', category: 'Clothing', slot: 'dress', color: 'Cobalt', price: '$185', image: '/media/catalog-cobalt-midi-dress.svg' },
  { _id: 'garment-oxblood-loafer', type: 'garment', name: 'Oxblood Leather Loafer', designer: 'The Archive Studio', category: 'Shoes', slot: 'shoes', color: 'Oxblood', price: '$160', image: '/media/catalog-oxblood-loafer.svg' },
  { _id: 'garment-honey-crossbody-bag', type: 'garment', name: 'Honey Crossbody Bag', designer: 'Serein Objects', category: 'Bags', slot: 'bag', color: 'Honey', price: '$130', image: '/media/catalog-honey-crossbody-bag.svg' },
  { _id: 'garment-tortoise-oval-glasses', type: 'garment', name: 'Tortoise Oval Glasses', designer: 'Serein Optical', category: 'Accessories', slot: 'glasses', color: 'Tortoise', price: '$95', image: '/media/catalog-tortoise-oval-glasses.svg' },
  { _id: 'garment-statement-accessory', type: 'garment', name: 'Runway statement accessory', designer: 'The Archive', category: 'Accessories', slot: 'accessory', color: 'Black', price: '—', image: '/media/street-style-b.jpg' },
  { _id: 'desktop-sunday-blazer', type: 'garment', name: 'The Sunday blazer', designer: 'Studio Nicholson', category: 'Clothing', slot: 'upper', color: 'Warm stone', price: '$495', image: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=800&q=85' },
  { _id: 'desktop-everyday-knit', type: 'garment', name: 'Everyday knit', designer: 'Toteme', category: 'Clothing', slot: 'upper', color: 'Soft ivory', price: '$320', image: 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=800&q=85' },
  { _id: 'desktop-shoulder-bag', type: 'garment', name: 'The little shoulder bag', designer: 'Aesther Ekme', category: 'Bags', slot: 'bag', color: 'Espresso', price: '$540', image: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=85' },
  { _id: 'desktop-leather-loafer', type: 'garment', name: 'Soft leather loafer', designer: 'Hereu', category: 'Shoes', slot: 'shoes', color: 'Dark brown', price: '$410', image: 'https://images.unsplash.com/photo-1531310197839-ccf54634509e?auto=format&fit=crop&w=800&q=85' },
  { _id: 'desktop-longline-dress', type: 'garment', name: 'The longline dress', designer: 'Studio Nicholson', category: 'Clothing', slot: 'dress', color: 'Midnight', price: '$620', image: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&q=85' },
  { _id: 'desktop-acetate-frames', type: 'garment', name: 'Sculpted acetate frames', designer: 'Loewe', category: 'Accessories', slot: 'glasses', color: 'Olive tortoise', price: '$390', image: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=85' },
  { _id: 'designer-miu-miu', type: 'designer', name: 'Miu Miu', image: '/media/0aec7.png', lookIds: ['look-milan-ss25-12'] },
  { _id: 'designer-jacquemus', type: 'designer', name: 'Jacquemus', image: '/media/0aec7.png', lookIds: ['look-paris-ss25-08'] },
  { _id: 'designer-saint-laurent', type: 'designer', name: 'Saint Laurent', image: '/media/4c00d.png', lookIds: ['look-copenhagen-ss25-04'] },
  { _id: 'designer-balenciaga', type: 'designer', name: 'Balenciaga', image: '/media/c8811.png', lookIds: [] },
  { _id: 'collection-miu-miu-ss25', type: 'collection', name: 'Miu Miu · SS25', designer: 'Miu Miu', season: 'SS25', lookIds: ['look-milan-ss25-12'], image: '/media/4c00d.png' },
  { _id: 'collection-jacquemus-ss25', type: 'collection', name: 'Jacquemus · SS25', designer: 'Jacquemus', season: 'SS25', lookIds: ['look-paris-ss25-08'], image: '/media/0aec7.png' },
  { _id: 'collection-saint-laurent-ss25', type: 'collection', name: 'Saint Laurent · SS25', designer: 'Saint Laurent', season: 'SS25', lookIds: ['look-copenhagen-ss25-04'], image: '/media/c8811.png' },
  { _id: 'edit-new-tailoring', type: 'edit', name: 'The new tailoring', meta: 'New arrivals · 18 pieces', category: 'new', image: '/media/4c00d.png' },
  { _id: 'edit-statement-outerwear', type: 'edit', name: 'Statement outerwear', meta: 'Trending now · 12 pieces', category: 'trend', image: '/media/4fee6.png' },
  { _id: 'edit-runway-accessories', type: 'edit', name: 'Runway accessories', meta: 'Editor’s selection · 24 pieces', category: 'accessories', image: '/media/street-style-b.jpg' },
  { _id: 'edit-after-dark', type: 'edit', name: 'After-dark dressing', meta: 'Occasionwear · 16 pieces', category: 'evening', image: '/media/street-style-c.jpg' },
];

export async function seedArchiveContent(): Promise<void> {
  await Promise.all(content.map(item => ArchiveContent.updateOne(
    { _id: item._id },
    { $setOnInsert: item },
    { upsert: true }
  )));
  const testShirts = content.filter(item => item._id.startsWith('test-'));
  await Promise.all(testShirts.map(item => ArchiveContent.updateOne(
    { _id: item._id },
    { $set: item }
  )));
  const defaultSlots: Record<string, string> = {
    'garment-ivory-blazer': 'upper', 'garment-navy-trousers': 'lower', 'garment-strappy-sandal': 'shoes',
    'garment-sculptural-coat': 'upper', 'garment-hunter-boot': 'shoes', 'garment-maison-top': 'upper', 'garment-statement-accessory': 'accessory'
  };
  await Promise.all(Object.entries(defaultSlots).map(([id, slot]) => ArchiveContent.updateOne(
    { _id: id, slot: { $exists: false } }, { $set: { slot } }
  )));
  await ArchiveContent.updateOne({ _id: 'garment-sculptural-coat', slot: 'upper' }, { $set: { slot: 'outerwear' } });

  const defaultWardrobeIds = [
    'desktop-sunday-blazer', 'desktop-everyday-knit', 'desktop-shoulder-bag',
    'desktop-leather-loafer', 'desktop-longline-dress', 'desktop-acetate-frames'
  ];
  const savedDefaultIds = ['desktop-sunday-blazer', 'desktop-shoulder-bag', 'desktop-leather-loafer'];
  const defaultProfile = await UserArchive.findById('default').lean();
  if (!defaultProfile?.defaultCatalogVersion) {
    await UserArchive.updateOne(
      { _id: 'default' },
      {
      $addToSet: { wardrobeItemIds: { $each: defaultWardrobeIds }, savedItemIds: { $each: savedDefaultIds } },
      $set: { defaultCatalogVersion: 1 },
      $setOnInsert: { _id: 'default' }
      },
      { upsert: true }
    );
  }

  const starterOutfits = [
    {
      _id: 'starter-outfit-work', userId: 'default', name: 'Work look',
      description: 'A blazer, a structured bag and leather loafers.',
      garmentIds: ['desktop-sunday-blazer', 'desktop-shoulder-bag', 'desktop-leather-loafer'],
      coverImage: 'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=800&q=85',
    },
    {
      _id: 'starter-outfit-casual', userId: 'default', name: 'Casual look',
      description: 'An easy knit with a shoulder bag and leather loafers.',
      garmentIds: ['desktop-everyday-knit', 'desktop-shoulder-bag', 'desktop-leather-loafer'],
      coverImage: 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=800&q=85',
    },
    {
      _id: 'starter-outfit-party', userId: 'default', name: 'Party look',
      description: 'A longline dress with a shoulder bag and leather loafers.',
      garmentIds: ['desktop-longline-dress', 'desktop-shoulder-bag', 'desktop-leather-loafer'],
      coverImage: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&q=85',
    },
  ];
  await Promise.all(starterOutfits.map(outfit => UserOutfit.updateOne(
    { _id: outfit._id, userId: outfit.userId },
    { $setOnInsert: outfit },
    { upsert: true }
  )));

  const starterBoards = starterOutfits.map((outfit, index) => {
    const now = new Date();
    return {
      id: `starter-board-${outfit._id.replace('starter-outfit-', '')}`,
      name: ['Work', 'Casual', 'Party'][index],
      description: `${outfit.name} outfit`,
      coverImage: outfit.coverImage,
      createdAt: now,
      updatedAt: now,
      itemIds: [outfit._id],
      items: [{ entityType: 'outfit' as const, entityId: outfit._id, addedAt: now, position: 0 }],
    };
  });
  const profileWithBoards = await UserArchive.findById('default').select('boards').lean();
  const existingBoardIds = new Set((profileWithBoards?.boards || []).map(board => board.id));
  const missingStarterBoards = starterBoards.filter(board => !existingBoardIds.has(board.id));
  if (missingStarterBoards.length) {
    await UserArchive.updateOne(
      { _id: 'default' },
      { $push: { boards: { $each: missingStarterBoards } }, $setOnInsert: { _id: 'default' } },
      { upsert: true }
    );
  }
}
