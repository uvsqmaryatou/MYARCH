import mongoose, { Document, Model, Schema } from 'mongoose';

export type ArchiveContentType = 'look' | 'garment' | 'designer' | 'collection' | 'edit';

export interface IArchiveContent extends Document {
  _id: string;
  type: ArchiveContentType;
  name: string;
  image: string;
  [key: string]: any;
}

const contentSchema = new Schema({
  _id: { type: String, required: true },
  type: { type: String, enum: ['look', 'garment', 'designer', 'collection', 'edit'], required: true, index: true },
  name: { type: String, required: true },
  image: { type: String, default: '' },
}, { strict: false, timestamps: true, collection: 'archive_content' });

export const ArchiveContent: Model<IArchiveContent> = mongoose.models.ArchiveContent
  || mongoose.model<IArchiveContent>('ArchiveContent', contentSchema);

export interface IUserArchive extends Document {
  _id: string;
  likedIds: string[];
  savedItemIds: string[];
  wardrobeItemIds: string[];
  savedLooks: any[];
  boards: { id: string; name: string; description?: string; coverImage?: string; createdAt?: Date; updatedAt?: Date; itemIds: string[]; items?: { entityType: 'garment' | 'outfit' | 'look'; entityId: string; addedAt: Date; position: number }[] }[];
  legacyMigrationVersion?: number;
  defaultCatalogVersion?: number;
}

const boardSchema = new Schema({
  id: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, default: '', maxlength: 500 },
  coverImage: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  items: { type: [{ entityType: { type: String, enum: ['garment', 'outfit', 'look'], required: true }, entityId: { type: String, required: true }, addedAt: { type: Date, default: Date.now }, position: { type: Number, default: 0 } }], default: [] },
  // Kept during the legacy board migration so older clients and records remain readable.
  itemIds: { type: [String], default: [] },
}, { _id: false });

const userArchiveSchema = new Schema({
  _id: { type: String, required: true },
  likedIds: { type: [String], default: [] },
  savedItemIds: { type: [String], default: [] },
  wardrobeItemIds: { type: [String], default: [] },
  savedLooks: { type: [Schema.Types.Mixed], default: [] },
  boards: { type: [boardSchema], default: [] },
  legacyMigrationVersion: { type: Number, default: 0 },
  defaultCatalogVersion: { type: Number, default: 0 },
}, { timestamps: true, collection: 'user_archives' });

export const UserArchive: Model<IUserArchive> = mongoose.models.UserArchive
  || mongoose.model<IUserArchive>('UserArchive', userArchiveSchema);

export interface IUserOutfit extends Document {
  _id: string;
  userId: string;
  name: string;
  description: string;
  garmentIds: string[];
  coverImage: string;
  legacyKey?: string;
}

const outfitSchema = new Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, default: '', maxlength: 1000 },
  garmentIds: { type: [String], required: true, validate: (ids: string[]) => ids.length > 0 },
  coverImage: { type: String, default: '' },
  legacyKey: { type: String },
}, { timestamps: true, collection: 'user_outfits' });
outfitSchema.index({ userId: 1, legacyKey: 1 }, { unique: true, partialFilterExpression: { legacyKey: { $type: 'string' } } });

export const UserOutfit: Model<IUserOutfit> = mongoose.models.UserOutfit
  || mongoose.model<IUserOutfit>('UserOutfit', outfitSchema);

const lookGarmentSchema = new Schema({
  runwayLookId: { type: String, required: true },
  garmentId: { type: String, required: true },
  garmentType: { type: String, required: true },
  associationSource: { type: String, enum: ['manual', 'matching'], required: true },
  confidence: { type: Number, min: 0, max: 1 },
  metadata: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true, collection: 'look_garments' });
lookGarmentSchema.index({ runwayLookId: 1, garmentId: 1 }, { unique: true });

export const LookGarmentAssociation = mongoose.models.LookGarmentAssociation
  || mongoose.model('LookGarmentAssociation', lookGarmentSchema);

const importRunSchema = new Schema({
  source: { type: String, required: true, index: true },
  status: { type: String, enum: ['running', 'completed', 'partial', 'failed'], required: true },
  startedAt: { type: Date, required: true },
  finishedAt: Date,
  counts: { type: Schema.Types.Mixed, default: {} },
  errors: { type: [String], default: [] },
  metadata: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true, collection: 'fashion_import_runs' });

export const FashionImportRun: Model<any> = mongoose.models.FashionImportRun
  || mongoose.model('FashionImportRun', importRunSchema);

export async function ensureArchiveIndexes(): Promise<void> {
  const outfitIndexes = await UserOutfit.collection.indexes().catch(() => []);
  const legacyUniqueIndex = outfitIndexes.find(index => index.name === 'userId_1_legacyKey_1' && index.sparse);
  if (legacyUniqueIndex) await UserOutfit.collection.dropIndex(legacyUniqueIndex.name!);
  await Promise.all([
    ArchiveContent.createIndexes(),
    UserArchive.createIndexes(),
    UserOutfit.createIndexes(),
    LookGarmentAssociation.createIndexes(),
    FashionImportRun.createIndexes(),
  ]);
}
