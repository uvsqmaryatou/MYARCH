export type WardrobeCategory = 'Clothing' | 'Shoes' | 'Bags' | 'Accessories';

export interface WardrobeItem {
  id: number | string;
  name: string;
  designer: string;
  category: WardrobeCategory;
  slot?: string;
  color: string;
  price: string;
  image: string;
  saved: boolean;
}
