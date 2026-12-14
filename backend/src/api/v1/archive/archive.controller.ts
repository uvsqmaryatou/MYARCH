import { Request, Response, Router, RequestHandler } from 'express';
import { createHash, randomUUID } from 'crypto';
import { ArchiveContent, LookGarmentAssociation, UserArchive, UserOutfit } from './archive.model';
import { fetchChannel3Product } from './importers/channel3.importer';

const validTypes = ['look', 'garment', 'designer', 'collection', 'edit'];
const asyncRoute = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

interface ArchiveBoardUpdate {
  id: string;
  name: string;
  itemIds: string[];
  description?: string;
  coverImage?: string;
  createdAt: Date;
  updatedAt: Date;
  items: { entityType: 'garment' | 'outfit' | 'look'; entityId: string; addedAt: Date; position: number }[];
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
      || (!Array.isArray(board.items) && !Array.isArray(board.itemIds))
    ) {
      return null;
    }
    ids.add(board.id);
    const rawItems = Array.isArray(board.items) ? board.items : (board.itemIds as string[]).map((entityId, position) => ({ entityType: 'look', entityId, position }));
    const unique = new Set<string>();
    const items = rawItems.map((raw: any, position) => {
      if (!raw || typeof raw !== 'object') return null;
      const entityType = raw?.entityType;
      if (!['garment', 'outfit', 'look'].includes(entityType) || typeof raw.entityId !== 'string' || !raw.entityId.trim()) return null;
      const key = `${entityType}:${raw.entityId}`;
      if (unique.has(key)) return null;
      unique.add(key);
      const addedAt = raw.addedAt && Number.isFinite(Date.parse(raw.addedAt)) ? new Date(raw.addedAt) : new Date();
      return { entityType, entityId: raw.entityId, addedAt, position: Number.isInteger(raw.position) ? raw.position : position };
    });
    if (items.some(item => item === null)) return null;
    boards.push({
      id: board.id,
      name: board.name.trim(),
      description: typeof board.description === 'string' ? board.description.slice(0, 500) : '',
      coverImage: typeof board.coverImage === 'string' ? board.coverImage.slice(0, 2000) : '',
      createdAt: board.createdAt && Number.isFinite(Date.parse(String(board.createdAt))) ? new Date(String(board.createdAt)) : new Date(),
      updatedAt: new Date(),
      items: items as ArchiveBoardUpdate['items'],
      itemIds: [...new Set((items as ArchiveBoardUpdate['items']).map(item => item.entityId))],
    });
  }
  return boards;
};

export class ArchiveController {
  applyRoutes(): Router {
    const router = Router();
    router.get('/content', asyncRoute(this.getContent));
    router.get('/products/:externalId', asyncRoute(this.getChannel3Product));
    router.get('/runway-looks/:lookId/garments', asyncRoute(this.getRunwayLookGarments));
    router.post('/runway-looks/:lookId/garments', asyncRoute(this.addRunwayLookGarment));
    router.get('/state/:userId', asyncRoute(this.getState));
    router.put('/state/:userId', asyncRoute(this.updateState));
    router.post('/state/:userId/migrate', asyncRoute(this.migrateLegacyState));
    router.post('/state/:userId/:list/:itemId', asyncRoute(this.toggleListItem));
    router.post('/state/:userId/looks', asyncRoute(this.saveLook));
    router.get('/state/:userId/outfits', asyncRoute(this.getOutfits));
    router.post('/state/:userId/outfits', asyncRoute(this.createOutfit));
    router.put('/state/:userId/outfits/:outfitId', asyncRoute(this.updateOutfit));
    router.delete('/state/:userId/outfits/:outfitId', asyncRoute(this.deleteOutfit));
    return router;
  }

  private getContent = async (req: Request, res: Response) => {
    const type = String(req.query.type || '');
    if (type && !validTypes.includes(type)) return res.status(400).json({ message: 'Unknown content type.' });
    const query: Record<string, any> = type ? { type } : {};
    for (const field of ['designer', 'brand', 'season', 'source']) {
      const value = String(req.query[field] || '').trim();
      if (value) query[field] = value;
    }
    const year = Number(req.query.year);
    if (Number.isInteger(year) && year > 0) query.year = year;
    const category = String(req.query.category || '').trim();
    if (category) query.category = new RegExp(`^${this.escapeRegex(category)}$`, 'i');
    const search = String(req.query.q || '').trim();
    if (search) {
      const pattern = new RegExp(this.escapeRegex(search), 'i');
      query.$or = [{ name: pattern }, { designer: pattern }, { brand: pattern }, { category: pattern }, { description: pattern }, { collectionName: pattern }];
    }
    const limit = Math.min(1000, Math.max(0, Number(req.query.limit) || 0));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    let cursor = ArchiveContent.find(query).sort({ type: 1, year: -1, name: 1 }).skip(offset).lean();
    if (limit) cursor = cursor.limit(limit);
    const content = await cursor;
    return res.json(content.map(({ _id, __v, createdAt, updatedAt, ...item }: any) => ({ id: _id, ...item })));
  };

  private getChannel3Product = async (req: Request, res: Response) => {
    const item = await ArchiveContent.findOne({ externalId: req.params.externalId, source: 'channel3', type: 'garment' }).lean();
    if (!item) return res.status(404).json({ message: 'Channel3 product was not found in the imported catalogue.' });
    try {
      const current = await fetchChannel3Product(req.params.externalId);
      await ArchiveContent.updateOne({ _id: item._id }, { $set: current });
      const { _id, __v, createdAt, updatedAt, ...product } = current as any;
      return res.json({ id: item._id, ...product });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('CHANNEL3_API_KEY is missing')) {
        return res.status(503).json({ message: 'Live product details need CHANNEL3_API_KEY on the backend.' });
      }
      throw error;
    }
  };

  private getRunwayLookGarments = async (req: Request, res: Response) => {
    const look = await ArchiveContent.findOne({ _id: req.params.lookId, type: 'look', source: 'vogue-runway-weburl-dataset' }).lean();
    if (!look) return res.status(404).json({ message: 'Runway look was not found.' });
    const associations = await LookGarmentAssociation.find({ runwayLookId: req.params.lookId }).sort({ garmentType: 1 }).lean();
    const garmentIds = associations.map(item => item.garmentId);
    const garments = await ArchiveContent.find({ _id: { $in: garmentIds }, type: 'garment' }).lean();
    const byId = new Map(garments.map((item: any) => [item._id, item]));
    return res.json(associations.map(association => ({
      ...association,
      garment: byId.get(association.garmentId) || null,
    })));
  };

  private addRunwayLookGarment = async (req: Request, res: Response) => {
    const lookId = req.params.lookId;
    const garmentId = String(req.body?.garmentId || '');
    const garmentType = String(req.body?.garmentType || 'garment');
    const associationSource = req.body?.associationSource === 'matching' ? 'matching' : 'manual';
    if (!garmentId || garmentType.length > 80) return res.status(400).json({ message: 'A garmentId and a valid garmentType are required.' });
    const [look, garment] = await Promise.all([
      ArchiveContent.exists({ _id: lookId, type: 'look', source: 'vogue-runway-weburl-dataset' }),
      ArchiveContent.exists({ _id: garmentId, type: 'garment' }),
    ]);
    if (!look) return res.status(404).json({ message: 'Runway look was not found.' });
    if (!garment) return res.status(404).json({ message: 'Garment was not found.' });
    const confidence = Number(req.body?.confidence);
    const association = await LookGarmentAssociation.findOneAndUpdate(
      { runwayLookId: lookId, garmentId },
      {
        $set: {
          garmentType,
          associationSource,
          ...(Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? { confidence } : {}),
          metadata: req.body?.metadata && typeof req.body.metadata === 'object' ? req.body.metadata : {},
        },
        $setOnInsert: { runwayLookId: lookId, garmentId },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return res.status(201).json(association);
  };

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private getState = async (req: Request, res: Response) => {
    const userId = req.params.userId || 'default';
    await this.migrateCuratedData(userId);
    const [state, outfits] = await Promise.all([
      UserArchive.findById(userId).lean(),
      UserOutfit.find({ userId }).sort({ createdAt: -1 }).lean(),
    ]);
    return res.json({ ...(state || { _id: userId, likedIds: [], savedItemIds: [], wardrobeItemIds: [], savedLooks: [], boards: [] }), outfits: outfits.map(this.serializeOutfit) });
  };

  private serializeOutfit = (outfit: any) => ({ id: outfit._id, userId: outfit.userId, name: outfit.name, description: outfit.description || '', garmentIds: outfit.garmentIds || [], coverImage: outfit.coverImage || '', createdAt: outfit.createdAt, updatedAt: outfit.updatedAt, ...(outfit.legacyKey ? { legacyKey: outfit.legacyKey } : {}) });

  private migrateCuratedData = async (userId: string) => {
    const state: any = await UserArchive.findById(userId).lean();
    if (!state) return;
    const looks = Array.isArray(state.savedLooks) ? state.savedLooks : [];
    const outfitIdForKey = (key: string) => `legacy-outfit-${createHash('sha1').update(key).digest('hex').slice(0, 20)}`;
    for (const look of looks) {
      if (!look || typeof look.key !== 'string' || !Array.isArray(look.itemIds)) continue;
      const garmentIds = [...new Set(look.itemIds.filter((id: unknown) => typeof id === 'string'))] as string[];
      const garments = await ArchiveContent.find({ _id: { $in: garmentIds }, type: 'garment' }).select('_id').lean();
      if (!garments.length) continue;
      const validIds = garments.map((item: any) => item._id);
      await UserOutfit.updateOne({ userId, legacyKey: look.key }, { $setOnInsert: {
        _id: outfitIdForKey(look.key), userId, legacyKey: look.key,
        name: String(look.title || 'Saved outfit').slice(0, 100), description: String(look.note || '').slice(0, 1000),
        garmentIds: validIds, coverImage: String(look.image || ''),
      } }, { upsert: true });
    }
    const outfits = await UserOutfit.find({ userId }).select('_id legacyKey').lean();
    const legacyOutfitIds = new Map(outfits.filter((item: any) => item.legacyKey).map((item: any) => [item.legacyKey, item._id]));
    const boards = Array.isArray(state.boards) ? state.boards : [];
    let changed = false;
    const migratedBoards = await Promise.all(boards.map(async (board: any) => {
      if (Array.isArray(board.items) && board.items.length) return board;
      const oldIds: string[] = Array.isArray(board.itemIds) ? board.itemIds : [];
      const catalogItems = await ArchiveContent.find({ _id: { $in: oldIds } }).select('_id type').lean();
      const byId = new Map(catalogItems.map((item: any) => [item._id, item.type]));
      const items = oldIds.map((id, position) => {
        const outfitId = legacyOutfitIds.get(id);
        return { entityType: outfitId ? 'outfit' : byId.get(id) === 'garment' ? 'garment' : 'look', entityId: outfitId || id, addedAt: new Date(), position };
      });
      changed = true;
      return { ...board, description: board.description || '', coverImage: board.coverImage || '', items };
    }));
    if (changed) await UserArchive.updateOne({ _id: userId }, { $set: { boards: migratedBoards } });
  };

  private getOutfits = async (req: Request, res: Response) => {
    const userId = req.params.userId || 'default';
    await this.migrateCuratedData(userId);
    const outfits = await UserOutfit.find({ userId }).sort({ createdAt: -1 }).lean();
    return res.json(outfits.map(this.serializeOutfit));
  };

  private normalizeOutfit = async (userId: string, body: any, existing?: any) => {
    const garmentIds = Array.isArray(body?.garmentIds) ? [...new Set(body.garmentIds.filter((id: unknown) => typeof id === 'string' && id.trim()))] as string[] : existing?.garmentIds;
    const name = typeof body?.name === 'string' ? body.name.trim() : existing?.name;
    if (!name || name.length > 100 || !Array.isArray(garmentIds) || !garmentIds.length || garmentIds.length > 50) return { error: 'An outfit needs a name and at least one garment.' };
    const count = await ArchiveContent.countDocuments({ _id: { $in: garmentIds }, type: 'garment' });
    if (count !== garmentIds.length) return { error: 'Outfits can only reference existing garments.' };
    return { name, garmentIds, description: typeof body?.description === 'string' ? body.description.slice(0, 1000) : existing?.description || '', coverImage: typeof body?.coverImage === 'string' ? body.coverImage.slice(0, 2000) : existing?.coverImage || '' };
  };

  private createOutfit = async (req: Request, res: Response) => {
    const userId = req.params.userId || 'default';
    const normalized = await this.normalizeOutfit(userId, req.body);
    if ('error' in normalized) return res.status(400).json({ message: normalized.error });
    const garment = await ArchiveContent.findById(normalized.garmentIds[0]).select('image').lean() as any;
    const outfit = await UserOutfit.create({ _id: randomUUID(), userId, ...normalized, coverImage: normalized.coverImage || garment?.image || '' });
    return res.status(201).json(this.serializeOutfit(outfit.toObject()));
  };

  private updateOutfit = async (req: Request, res: Response) => {
    const userId = req.params.userId || 'default';
    const outfit = await UserOutfit.findOne({ _id: req.params.outfitId, userId });
    if (!outfit) return res.status(404).json({ message: 'Outfit not found.' });
    const normalized = await this.normalizeOutfit(userId, req.body, outfit);
    if ('error' in normalized) return res.status(400).json({ message: normalized.error });
    Object.assign(outfit, normalized);
    await outfit.save();
    return res.json(this.serializeOutfit(outfit.toObject()));
  };

  private deleteOutfit = async (req: Request, res: Response) => {
    const userId = req.params.userId || 'default';
    const deleted = await UserOutfit.findOneAndDelete({ _id: req.params.outfitId, userId });
    if (!deleted) return res.status(404).json({ message: 'Outfit not found.' });
    const pull: Record<string, unknown> = {
      'boards.$[].items': { entityType: 'outfit', entityId: req.params.outfitId },
      'boards.$[].itemIds': { $in: [req.params.outfitId, ...(deleted.legacyKey ? [deleted.legacyKey] : [])] },
    };
    if (deleted.legacyKey) pull.savedLooks = { key: deleted.legacyKey };
    await UserArchive.updateOne({ _id: userId }, { $pull: pull });
    return res.json({ deleted: req.params.outfitId });
  };

  private updateState = async (req: Request, res: Response) => {
    const updates: Record<string, unknown> = {};
    for (const key of ['likedIds', 'savedItemIds', 'wardrobeItemIds']) {
      if (Array.isArray(req.body?.[key])) updates[key] = [...new Set((req.body[key] as unknown[]).filter((id): id is string => typeof id === 'string'))];
    }
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'boards')) {
      const boards = normalizeBoards(req.body.boards);
      if (!boards) return res.status(400).json({ message: 'Boards must have unique IDs, names, and item ID lists.' });
      for (const board of boards) {
        for (const item of board.items) {
          const exists = item.entityType === 'outfit'
            ? await UserOutfit.exists({ _id: item.entityId, userId: req.params.userId || 'default' })
            : item.entityType === 'garment'
              ? await ArchiveContent.exists({ _id: item.entityId, type: 'garment' })
              : await ArchiveContent.exists({ _id: item.entityId });
          if (!exists) return res.status(400).json({ message: `Board item ${item.entityId} does not exist or is not available to this user.` });
        }
      }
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
    const items = await ArchiveContent.find({ _id: { $in: ids }, type: 'garment' }).lean();
    if (items.length !== ids.length) return res.status(400).json({ message: 'One or more archive items could not be found.' });
    const key = `look-${ids.slice().sort().join('-')}`;
    const look = { key, title: items.map(item => item.name).join(' + '), note: items.map(item => item.type).join(' · '), itemIds: ids, image: items[0].image };
    const userId = req.params.userId || 'default';
    const outfit = await UserOutfit.findOneAndUpdate({ userId, legacyKey: key }, { $setOnInsert: {
      _id: `mirror-outfit-${createHash('sha1').update(key).digest('hex').slice(0, 20)}`, userId, legacyKey: key,
      name: look.title.slice(0, 100), description: 'Saved from the Smart Mirror', garmentIds: ids, coverImage: look.image,
    } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    const state = await UserArchive.findByIdAndUpdate(
      userId, { $addToSet: { savedLooks: look }, $setOnInsert: { _id: userId } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json({ ...state, outfits: (await UserOutfit.find({ userId }).sort({ createdAt: -1 }).lean()).map(this.serializeOutfit), savedOutfit: this.serializeOutfit(outfit.toObject()) });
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
