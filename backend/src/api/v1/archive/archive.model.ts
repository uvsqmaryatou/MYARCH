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
  boards: { id: string; name: string; itemIds: string[] }[];
  legacyMigrationVersion?: number;
  defaultCatalogVersion?: number;
}

const boardSchema = new Schema({
  id: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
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
