import { Request, Response, Router, RequestHandler } from 'express';
import { ArchiveContent, UserArchive } from './archive.model';

const validTypes = ['look', 'garment', 'designer', 'collection', 'edit'];
const asyncRoute = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

interface ArchiveBoardUpdate {
  id: string;
  name: string;
  itemIds: string[];
}

const normalizeBoards = (value: unknown): ArchiveBoardUpdate[] | null => {
  if (!Array.isArray(value)) return null;
  const ids = new Set<string>();
  const boards: ArchiveBoardUpdate[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
    const board = candidate as Record<string, unknown>;
    if (
      typeof board.id !== 'string'
      || !board.id.trim()
      || board.id.length > 120
      || ids.has(board.id)
      || typeof board.name !== 'string'
      || !board.name.trim()
      || board.name.trim().length > 60
      || !Array.isArray(board.itemIds)
      || board.itemIds.some(itemId => typeof itemId !== 'string')
    ) {
      return null;
    }
    ids.add(board.id);
    boards.push({
      id: board.id,
      name: board.name.trim(),
      itemIds: [...new Set(board.itemIds as string[])],
    });
  }
  return boards;
};

export class ArchiveController {
  applyRoutes(): Router {
    const router = Router();
    router.get('/content', asyncRoute(this.getContent));
    router.get('/state/:userId', asyncRoute(this.getState));
    router.put('/state/:userId', asyncRoute(this.updateState));
    router.post('/state/:userId/migrate', asyncRoute(this.migrateLegacyState));
    router.post('/state/:userId/:list/:itemId', asyncRoute(this.toggleListItem));
    router.post('/state/:userId/looks', asyncRoute(this.saveLook));
    return router;
  }

  private getContent = async (req: Request, res: Response) => {
    const type = String(req.query.type || '');
    if (type && !validTypes.includes(type)) return res.status(400).json({ message: 'Unknown content type.' });
    const query = type ? { type } : {};
    const content = await ArchiveContent.find(query).sort({ type: 1, name: 1 }).lean();
    return res.json(content.map(({ _id, __v, createdAt, updatedAt, ...item }: any) => ({ id: _id, ...item })));
  };

  private getState = async (req: Request, res: Response) => {
    const state = await UserArchive.findById(req.params.userId || 'default').lean();
    return res.json(state || { _id: req.params.userId || 'default', likedIds: [], savedItemIds: [], wardrobeItemIds: [], savedLooks: [], boards: [] });
  };

  private updateState = async (req: Request, res: Response) => {
    const updates: Record<string, unknown> = {};
    for (const key of ['likedIds', 'savedItemIds', 'wardrobeItemIds']) {
      if (Array.isArray(req.body?.[key])) updates[key] = [...new Set((req.body[key] as unknown[]).filter((id): id is string => typeof id === 'string'))];
    }
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'boards')) {
      const boards = normalizeBoards(req.body.boards);
      if (!boards) return res.status(400).json({ message: 'Boards must have unique IDs, names, and item ID lists.' });
      updates.boards = boards;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ message: 'No valid archive state fields provided.' });
    const state = await UserArchive.findByIdAndUpdate(
      req.params.userId || 'default', { $set: updates, $setOnInsert: { _id: req.params.userId || 'default' } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json(state);
  };

  private toggleListItem = async (req: Request, res: Response) => {
    const fieldByList: Record<string, string> = { likes: 'likedIds', saved: 'savedItemIds', wardrobe: 'wardrobeItemIds' };
    const field = fieldByList[req.params.list];
    if (!field) return res.status(404).json({ message: 'Unknown archive list.' });
    const exists = await ArchiveContent.exists({ _id: req.params.itemId });
    if (!exists) return res.status(404).json({ message: 'Archive item not found.' });
    const operator = req.body?.active === false ? '$pull' : '$addToSet';
    const state = await UserArchive.findByIdAndUpdate(
      req.params.userId || 'default', { [operator]: { [field]: req.params.itemId }, $setOnInsert: { _id: req.params.userId || 'default' } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json(state);
  };

  private saveLook = async (req: Request, res: Response) => {
    const ids = Array.isArray(req.body?.itemIds) ? [...new Set(req.body.itemIds.filter((id: unknown) => typeof id === 'string'))] : [];
    if (!ids.length) return res.status(400).json({ message: 'Choose at least one item to save.' });
    const items = await ArchiveContent.find({ _id: { $in: ids } }).lean();
    if (items.length !== ids.length) return res.status(400).json({ message: 'One or more archive items could not be found.' });
    const key = `look-${ids.slice().sort().join('-')}`;
    const look = { key, title: items.map(item => item.name).join(' + '), note: items.map(item => item.type).join(' · '), itemIds: ids, image: items[0].image };
    const state = await UserArchive.findByIdAndUpdate(
      req.params.userId || 'default', { $addToSet: { savedLooks: look }, $setOnInsert: { _id: req.params.userId || 'default' } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json(state);
  };

  private migrateLegacyState = async (req: Request, res: Response) => {
    const userId = req.params.userId || 'default';
    const oldItems = Array.isArray(req.body?.wardrobeItems) ? req.body.wardrobeItems : [];
    const oldLooks = Array.isArray(req.body?.savedLooks) ? req.body.savedLooks : [];
    const legacyItemId = (item: any) => {
      const desktopDefaults: Record<string, string> = {
        'the sunday blazer': 'desktop-sunday-blazer',
        'everyday knit': 'desktop-everyday-knit',
        'the little shoulder bag': 'desktop-shoulder-bag',
        'soft leather loafer': 'desktop-leather-loafer',
        'the longline dress': 'desktop-longline-dress',
        'sculpted acetate frames': 'desktop-acetate-frames',
      };
      const canonical = desktopDefaults[String(item.name || '').toLowerCase()];
      if (canonical) return canonical;
      const source = `${String(item.id ?? 'item')}-${String(item.name || '')}`;
      return `legacy-garment-${source.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
    };
    const records = oldItems.filter((item: any) => item && typeof item.name === 'string' && legacyItemId(item).startsWith('legacy-garment-')).map((item: any) => {
      const category = String(item.category || 'Accessories');
      const name = String(item.name || '').toLowerCase();
      const slot = category === 'Shoes' ? 'shoes'
        : category === 'Bags' ? 'bag'
          : /glass|frame|eyewear/.test(name) ? 'glasses'
            : /dress|gown/.test(name) ? 'dress'
                : /trouser|pants|jeans|skirt/.test(name) ? 'lower'
                  : /coat|jacket|outerwear/.test(name) ? 'outerwear'
                    : category === 'Accessories' ? 'accessory' : 'upper';
      return {
        _id: legacyItemId(item),
        type: 'garment',
        name: item.name,
        designer: String(item.designer || 'Your archive'),
        category,
        slot,
        color: String(item.color || ''),
        price: String(item.price || ''),
        image: String(item.image || ''),
      };
    });
    if (records.length) {
      await ArchiveContent.bulkWrite(records.map((record: any) => ({
        updateOne: { filter: { _id: record._id }, update: { $setOnInsert: record }, upsert: true }
      })));
    }
    const migratedIds = oldItems.filter((item: any) => item && typeof item.name === 'string').map(legacyItemId);
    const savedIds = oldItems.filter((item: any) => item?.saved).map(legacyItemId);
    const validLooks = oldLooks.filter((look: any) => look && typeof look.key === 'string' && typeof look.title === 'string')
      .map((look: any) => ({ ...look, key: look.key.startsWith('legacy-') ? look.key : `legacy-${look.key}` }));
    const state = await UserArchive.findByIdAndUpdate(userId, {
      $addToSet: { wardrobeItemIds: { $each: migratedIds }, savedItemIds: { $each: savedIds }, savedLooks: { $each: validLooks } },
      $set: { legacyMigrationVersion: 1 },
      $setOnInsert: { _id: userId },
    }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
    return res.json(state);
  };
}
