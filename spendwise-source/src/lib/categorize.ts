/**
 * Rule-based smart categorization. No AI, no API.
 * Returns a category id, or null when nothing matches confidently —
 * callers must then let the user pick (never silently assign uncertain).
 * Rules are checked in priority order: specific phrases first.
 *
 * Sheet categories: Subscriptions (Netflix/Spotify etc.), Transport
 * (daily: petrol, bus, taxi, Careem/Uber) vs Travel (train, flight,
 * hotel), Gifts, and Business. 'gift' is intentionally NOT in the
 * Family rule, so "Ahmad Birthday Cake + Gifts" still matches Family
 * via 'birthday' first, while a plain gift matches Gifts.
 */
const RULES: Array<{ categoryId: string; keywords: string[] }> = [
  { categoryId: 'education', keywords: ['school fee', 'school', 'books', 'stationary', 'stationery', 'tuition', 'exam fee'] },
  { categoryId: 'healthcare', keywords: ['medicine', 'doctor', 'hospital', 'pharmacy', 'clinic', 'lab test'] },
  { categoryId: 'subscriptions', keywords: ['subscription', 'netflix', 'spotify', 'youtube premium', 'prime video', 'monthly plan'] },
  { categoryId: 'utilities', keywords: ['electricity', 'sui', 'sngpl', 'wasa', 'internet', 'water bill', 'gas bill', 'bill', 'rox package', 'esim', 'water', 'sewerage'] },
  { categoryId: 'household', keywords: ['maid', 'sakina', 'shamim', 'samim', 'saim', 'mali', 'locker', 'sakkina', 'jaru', 'cleaning', 'plumber', 'electrician'] },
  { categoryId: 'family', keywords: ['ahmad', 'hashir', 'kids', 'bachon', 'bacha', 'pampers', 'birthday', 'ganiya', 'toy', 'park', 'uniform', 'baby'] },
  { categoryId: 'gifts', keywords: ['gift', 'gifts', 'present'] },
  { categoryId: 'business', keywords: ['business', 'client', 'office', 'work'] },
  { categoryId: 'food', keywords: ['kfc', 'cock', 'bull', 'kulfi', 'chai', 'paratha', 'roll', 'shawarma', 'shuwarma', 'pizza', 'burger', 'restaurant', 'cake', 'bakes', 'dining', 'cafe', 'coffee', 'ice cream', 'karahi', 'bbq', 'sinbad'] },
  { categoryId: 'transport', keywords: ['petrol', 'fuel', 'careem', 'uber', 'parking', 'taxi', 'bus', 'bus fare'] },
  { categoryId: 'travelling', keywords: ['train', 'flight', 'toll', 'hotel', 'tour', 'travel'] },
  { categoryId: 'entertainment', keywords: ['movie', 'cinema', 'game'] },
  { categoryId: 'personal', keywords: ['hair cut', 'haircut', 'salon', 'barber', 'shampoo'] },
  { categoryId: 'shopping', keywords: ['shirt', 'shoes', 'clothes', 'shopping', 'dress'] },
  { categoryId: 'grocery', keywords: ['grocery', 'milk', 'egg', 'bread', 'atta', 'flour', 'rice', 'sugar', 'maida', 'sabzi', 'vegetable', 'fruit', 'apple', 'banana', 'chicken', 'snack', 'store', 'market', 'dry milk', 'corn', 'lettuce', 'buns', 'oil', 'ghee', 'daal', 'spice', 'jalal', 'rainbow'] },
]

export function suggestCategory(description: string): string | null {
  const text = description.toLowerCase()
  for (const rule of RULES) {
    if (rule.keywords.some((k) => text.includes(k))) return rule.categoryId
  }
  return null
}

/** Suggested category, falling back to 'other' only when the caller
    explicitly wants a default (e.g. seed data). UI entry forms use
    suggestCategory() directly so an uncertain item stays unassigned. */
export function suggestCategoryOrOther(description: string): string {
  return suggestCategory(description) ?? 'other'
}
