import { Injectable } from '@angular/core';
import { WardrobeCategory, WardrobeItem } from '../models/wardrobe-item.model';

const CATEGORIES: WardrobeCategory[] = ['Clothing', 'Shoes', 'Bags', 'Accessories'];

@Injectable({ providedIn: 'root' })
export class WardrobeService {
  readonly storageKey = 'the-archive.wardrobe-items.v1';

  getItems(): WardrobeItem[] {
    const storedItems = localStorage.getItem(this.storageKey);
    if (!storedItems) {
      return this.getDefaultItems();
    }

    let parsedItems: unknown;
    try {
      parsedItems = JSON.parse(storedItems);
    } catch {
      throw new Error('Archive items are unreadable. Clear them and try again.');
    }

    if (!Array.isArray(parsedItems) || !parsedItems.every(this.isWardrobeItem)) {
      throw new Error('The saved archive data has an invalid format.');
    }

    return parsedItems.map(item => ({ ...item }));
  }

  getDefaultItems(): WardrobeItem[] {
    return [];
  }

  saveItems(items: WardrobeItem[]): void {
    localStorage.setItem(this.storageKey, JSON.stringify(items));
  }

  private isWardrobeItem(value: unknown): value is WardrobeItem {
    if (typeof value !== 'object' || value === null) {
      return false;
    }

    const item = value as Record<string, unknown>;
    return (typeof item['id'] === 'number' || typeof item['id'] === 'string')
      && typeof item['name'] === 'string'
      && typeof item['designer'] === 'string'
      && typeof item['category'] === 'string'
      && CATEGORIES.some(category => category === item['category'])
      && typeof item['color'] === 'string'
      && typeof item['price'] === 'string'
      && typeof item['image'] === 'string'
      && typeof item['saved'] === 'boolean';
  }
}
