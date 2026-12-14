import { ArchiveContent } from '../archive.model';
import { requestJson } from './http-json';

const CHANNEL3_BASE = process.env.CHANNEL3_API_BASE || 'https://api.trychannel3.com';
const FASHION_CATEGORY_ID = 'xoN';
const PRODUCT_PLACEHOLDER = '/media/product-placeholder.svg';

const searchIntents = [
  'women designer jackets and blazers',
  'women designer coats and outerwear',
  'women trousers and skirts',
  'women shirts and tops',
  'women dresses',
  'women shoes and boots',
  'designer handbags and bags',
  'fashion jewelry and accessories',
  'menswear jackets and coats',
  'menswear shirts trousers and shoes',
];

function categoryText(product: any): string {
  const path = product?.category?.path;
  if (Array.isArray(path) && path.length) return String(path[path.length - 1]?.title || product.category.title || 'Clothing');
  return String(product?.category?.title || 'Clothing');
}

function inferSlot(value: string): string {
  const text = value.toLowerCase();
  if (/shoe|boot|sandal|heel|sneaker/.test(text)) return 'shoes';
  if (/bag|handbag|purse/.test(text)) return 'bag';
  if (/glass|eyewear|sunglass/.test(text)) return 'glasses';
  if (/jacket|coat|blazer|outerwear/.test(text)) return 'outerwear';
  if (/trouser|pants|jean|skirt/.test(text)) return 'lower';
  if (/dress|gown/.test(text)) return 'dress';
  if (/jewel|necklace|earring|bracelet|accessor/.test(text)) return 'accessory';
  return 'upper';
}

function productPrice(product: any): { amount: number | null; currency: string; label: string } {
  const offers = Array.isArray(product?.offers) ? product.offers : [];
  const offer = offers.find((item: any) => item?.price) || offers[0];
  const raw = offer?.price;
  const amount = typeof raw === 'number' ? raw : Number(raw?.price ?? raw?.amount);
  const currency = String(raw?.currency || offer?.currency || '');
  return {
    amount: Number.isFinite(amount) ? amount : null,
    currency,
    label: Number.isFinite(amount) ? `${currency} ${amount.toFixed(2)}`.trim() : '',
  };
}

export function normalizeChannel3Product(product: any, importedAt = new Date()): Record<string, any> {
  const id = String(product?.id || '').trim();
  if (!id) throw new Error('Channel3 product did not include a stable product id.');
  const title = String(product.title || 'Untitled product').trim();
  const brand = String(product?.brands?.[0]?.name || product?.brands?.[0]?.title || '').trim();
  const category = categoryText(product);
  const image = Array.isArray(product.images)
    ? String(product.images.find((item: any) => item?.cleaned_url || item?.url)?.cleaned_url || product.images[0]?.url || PRODUCT_PLACEHOLDER)
    : PRODUCT_PLACEHOLDER;
  const offer = Array.isArray(product.offers) ? product.offers[0] : undefined;
  const price = productPrice(product);

  return {
    _id: `channel3-${id}`,
    type: 'garment',
    name: title,
    designer: brand || 'Independent brand',
    brand: brand || 'Independent brand',
    category,
    subcategory: category,
    slot: inferSlot(`${title} ${category}`),
    description: String(product.description || ''),
    image,
    imageSource: product.images?.length ? 'Channel3 product image URL' : 'The Archive product placeholder',
    imageLicense: 'Channel3 permits Customer Output display subject to third-party merchant/image rights and applicable terms.',
    price: price.label,
    priceAmount: price.amount,
    currency: price.currency,
    externalId: id,
    productUrl: offer?.url ? String(offer.url) : '',
    productUrlExpiresAt: offer?.url ? new Date(importedAt.getTime() + 5 * 60 * 1000) : null,
    source: 'channel3',
    sourceCategory: product?.category?.slug || '',
    importedAt,
    cacheExpiresAt: new Date(importedAt.getTime() + 2 * 60 * 60 * 1000),
    availability: offer?.availability || null,
    colors: product?.structured_attributes?.color || [],
    materials: Array.isArray(product.materials) ? product.materials : [],
    sourceMetadata: {
      gender: product.gender || null,
      age: product.age || null,
      keyFeatures: Array.isArray(product.key_features) ? product.key_features : [],
      imageCount: Array.isArray(product.images) ? product.images.length : 0,
    },
  };
}

function requireApiKey(): string {
  const key = process.env.CHANNEL3_API_KEY?.trim();
  if (!key) throw new Error('CHANNEL3_API_KEY is missing. Add a free Channel3 API key to the backend environment before importing products.');
  return key;
}

export async function fetchChannel3Product(externalId: string): Promise<Record<string, any>> {
  const key = requireApiKey();
  const product = await requestJson(
    'GET',
    `${CHANNEL3_BASE}/v1/products/${encodeURIComponent(externalId)}?country=FR&currency=EUR&language=fr`,
    undefined,
    { 'x-api-key': key }
  );
  return normalizeChannel3Product(product, new Date());
}

export async function importChannel3Products(limit = 250) {
  const key = requireApiKey();
  const targetLimit = Math.min(300, Math.max(30, limit));
  const perSearch = 30;
  const searches = Math.min(searchIntents.length, Math.ceil(targetLimit / perSearch));
  const productById = new Map<string, any>();
  const errors: string[] = [];
  let completedSearches = 0;

  for (const query of searchIntents.slice(0, searches)) {
    try {
      const result = await requestJson('POST', `${CHANNEL3_BASE}/v1/search`, {
        query,
        filters: { category_ids: [FASHION_CATEGORY_ID] },
        limit: perSearch,
        config: { country: 'FR', currency: 'EUR', language: 'fr' },
      }, { 'x-api-key': key });
      completedSearches += 1;
      const products = Array.isArray(result?.products) ? result.products : [];
      for (const product of products) {
        if (product?.id) productById.set(String(product.id), product);
      }
    } catch (error) {
      const message = `Channel3 search “${query}” failed: ${String(error)}`;
      console.error(message);
      errors.push(message);
    }
  }

  const importedAt = new Date();
  const records = [...productById.values()].slice(0, targetLimit).map(product => normalizeChannel3Product(product, importedAt));
  if (records.length) {
    await ArchiveContent.bulkWrite(records.map(record => ({
      updateOne: {
        filter: { _id: record._id },
        update: { $set: record },
        upsert: true,
      },
    })), { ordered: false });
  }

  const summary = {
    searchRequests: searchIntents.slice(0, searches).length,
    successfulSearches: completedSearches,
    failedSearches: errors.length,
    uniqueProducts: records.length,
    errors,
  };
  console.log(`Channel3 product import complete: ${JSON.stringify(summary)}`);
  return summary;
}
