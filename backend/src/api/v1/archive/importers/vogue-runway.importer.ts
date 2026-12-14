import { ArchiveContent } from '../archive.model';
import { delay, requestJson } from './http-json';

const DATASET = 'ROSCOSMOS/Vogue-Runway-Weburl-Dataset';
const TOTAL_ROWS = 1_281_633;
const PAGE_SIZE = 100;
const RUNWAY_PLACEHOLDER = '/media/runway-placeholder.svg';

interface VogueRunwayRow {
  url?: string | null;
  width?: number | null;
  height?: number | null;
  key?: string | null;
  designer?: string | null;
  season?: string | null;
  year?: number | null;
  category?: string | null;
  city?: string | null;
  aesthetic?: number | null;
  tags?: string | null;
}

const slugify = (value: string): string => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function parseTags(value?: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(tag => typeof tag === 'string').slice(0, 30) : [];
  } catch {
    return [];
  }
}

async function fetchRows(offset: number): Promise<VogueRunwayRow[]> {
  const query = new URLSearchParams({
    dataset: DATASET,
    config: 'default',
    split: 'train',
    offset: String(offset),
    length: String(PAGE_SIZE),
  });
  const result = await requestJson('GET', `https://datasets-server.huggingface.co/rows?${query.toString()}`);
  return Array.isArray(result.rows) ? result.rows.map((entry: any) => entry.row as VogueRunwayRow) : [];
}

function stableSample(rows: VogueRunwayRow[], lookLimit: number, designerLimit: number): VogueRunwayRow[] {
  const candidates = rows.filter(row => row.key && row.url && row.designer && row.season && row.year);
  const byDesigner = new Map<string, VogueRunwayRow[]>();
  for (const row of candidates) {
    const designer = String(row.designer).trim();
    byDesigner.set(designer, [...(byDesigner.get(designer) || []), row]);
  }

  const designers = [...byDesigner.entries()]
    .sort((left, right) => right[1].length - left[1].length || left[0].localeCompare(right[0]))
    .slice(0, designerLimit);
  const perDesignerLimit = Math.max(1, Math.ceil(lookLimit / Math.max(1, designers.length)));
  const selected: VogueRunwayRow[] = [];
  for (const [, designerRows] of designers) {
    const ordered = designerRows.slice().sort((left, right) =>
      Number(right.year) - Number(left.year) || Number(right.aesthetic || 0) - Number(left.aesthetic || 0) || String(left.key).localeCompare(String(right.key))
    );
    selected.push(...ordered.slice(0, perDesignerLimit));
  }
  return selected.slice(0, lookLimit);
}

function buildRecords(rows: VogueRunwayRow[]): { designers: any[]; collections: any[]; looks: any[] } {
  const designers = new Map<string, any>();
  const collections = new Map<string, any>();
  const looks: any[] = [];

  rows.forEach((row, index) => {
    const designer = String(row.designer).trim();
    const designerId = `vogue-designer-${slugify(designer)}`;
    const season = String(row.season).trim();
    const year = Number(row.year);
    const category = String(row.category || 'Runway').trim();
    const city = row.city ? String(row.city).trim() : '';
    const collectionName = `${season} ${year} ${category}`;
    const collectionId = `vogue-collection-${slugify(designer)}-${slugify(season)}-${year}-${slugify(category)}${city ? `-${slugify(city)}` : ''}`;
    const lookId = `vogue-runway-${String(row.key).trim()}`;
    const tags = parseTags(row.tags);

    designers.set(designerId, {
      _id: designerId,
      type: 'designer',
      name: designer,
      slug: slugify(designer),
      image: RUNWAY_PLACEHOLDER,
      description: '',
      source: 'vogue-runway-weburl-dataset',
      logoUrl: '',
    });

    const collection = collections.get(collectionId) || {
      _id: collectionId,
      type: 'collection',
      name: `${designer} · ${collectionName}`,
      collectionName,
      designer,
      designerId,
      season,
      year,
      city: city || null,
      fashionWeekCity: city || null,
      category,
      source: 'vogue-runway-weburl-dataset',
      image: RUNWAY_PLACEHOLDER,
      lookIds: [],
    };
    collection.lookIds.push(lookId);
    collections.set(collectionId, collection);

    looks.push({
      _id: lookId,
      type: 'look',
      name: `Look ${String(row.key).trim()}`,
      lookNumber: String(row.key).trim(),
      meta: `${designer} · ${season} ${year}${city ? ` · ${city}` : ''}`,
      designer,
      designerId,
      collectionName,
      collectionId,
      season,
      year,
      city: city || null,
      category,
      image: RUNWAY_PLACEHOLDER,
      source: 'vogue-runway-weburl-dataset',
      sourceImageUrl: row.url,
      imageSource: 'The Archive runway placeholder; original source URL retained as metadata',
      imageLicense: 'Dataset does not grant rights to the linked Vogue Runway image; not embedded or redistributed.',
      tags,
      metadata: {
        sourceKey: row.key,
        width: row.width || null,
        height: row.height || null,
        aestheticScore: row.aesthetic || null,
        rowSampleIndex: index,
        garmentAssociations: 'The source does not identify component garments; no associations inferred.',
      },
    });
  });

  return { designers: [...designers.values()], collections: [...collections.values()], looks };
}

export async function importVogueRunway(options: { lookLimit?: number; designerLimit?: number; scanRows?: number } = {}) {
  const lookLimit = Math.min(200, Math.max(20, options.lookLimit || 160));
  const designerLimit = Math.min(20, Math.max(10, options.designerLimit || 20));
  const scanRows = Math.min(5000, Math.max(1000, options.scanRows || 1000));
  const rows: VogueRunwayRow[] = [];
  for (let offset = 0; offset < Math.min(scanRows, TOTAL_ROWS); offset += PAGE_SIZE) {
    try {
      rows.push(...await fetchRows(offset));
    } catch (error) {
      console.error(`Vogue metadata slice at offset ${offset} failed: ${String(error)}`);
    }
    if (offset + PAGE_SIZE < scanRows) await delay(150);
  }

  const selected = stableSample(rows, lookLimit, designerLimit);
  const records = buildRecords(selected);
  const allRecords = [...records.designers, ...records.collections, ...records.looks];
  if (allRecords.length) {
    await ArchiveContent.bulkWrite(allRecords.map(record => ({
      updateOne: {
        filter: { _id: record._id },
        update: { $set: record },
        upsert: true,
      },
    })), { ordered: false });
  }

  const summary = {
    scannedRows: rows.length,
    designers: records.designers.length,
    collections: records.collections.length,
    looks: records.looks.length,
    imagesDownloaded: 0,
    imagePolicy: 'Vogue URLs were retained as metadata only; licensed placeholder images are displayed.',
  };
  console.log(`Vogue runway import complete: ${JSON.stringify(summary)}`);
  return summary;
}
