import type { Category } from './types'

/**
 * Sheet-style categories, in the same order as the Google Sheets tracker
 * Maham shared (Bills, Subscriptions, Entertainment, Food & Drink,
 * Groceries, Health & Wellbeing, Other, Shopping, Transport, Travel,
 * Business, Gifts), plus her own Household, Family & Kids, Education
 * and Personal Care. Every category has its own colour, used for the
 * Monthly Overview table headers, the donut chart and the Quick Add chips.
 *
 * Category ids are stable — only labels/colours changed — so the
 * October/November seed data keeps its category assignments.
 */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'utilities', name: 'Bills', icon: 'zap', color: '#f28b82', isDefault: true },
  { id: 'subscriptions', name: 'Subscriptions', icon: 'repeat', color: '#f5a623', isDefault: true },
  { id: 'entertainment', name: 'Entertainment', icon: 'film', color: '#f7d774', isDefault: true },
  { id: 'food', name: 'Food & Drink', icon: 'utensils', color: '#a8d5a2', isDefault: true },
  { id: 'grocery', name: 'Groceries', icon: 'shopping-cart', color: '#7fb8a8', isDefault: true },
  { id: 'healthcare', name: 'Health & Wellbeing', icon: 'heart-pulse', color: '#a8c8e8', isDefault: true },
  { id: 'other', name: 'Other', icon: 'package', color: '#7aa5e8', isDefault: true },
  { id: 'shopping', name: 'Shopping', icon: 'shopping-bag', color: '#c5a3d6', isDefault: true },
  { id: 'transport', name: 'Transport', icon: 'bus', color: '#b0a8c5', isDefault: true },
  { id: 'travelling', name: 'Travel', icon: 'car', color: '#b388e6', isDefault: true },
  { id: 'business', name: 'Business', icon: 'briefcase', color: '#d69ac5', isDefault: true },
  { id: 'gifts', name: 'Gifts', icon: 'gift', color: '#5b8def', isDefault: true },
  { id: 'family', name: 'Family & Kids', icon: 'users', color: '#f472b6', isDefault: true },
  { id: 'household', name: 'Household', icon: 'home', color: '#d97706', isDefault: true },
  { id: 'education', name: 'Education', icon: 'graduation-cap', color: '#6366f1', isDefault: true },
  { id: 'personal', name: 'Personal Care', icon: 'sparkles', color: '#0d9488', isDefault: true },
]

export const CATEGORY_COLORS = DEFAULT_CATEGORIES.map((c) => c.color)

export function categoryById(categories: Category[], id: string): Category {
  return (
    categories.find((c) => c.id === id) ??
    categories.find((c) => c.id === 'other') ??
    DEFAULT_CATEGORIES.find((c) => c.id === 'other')!
  )
}
