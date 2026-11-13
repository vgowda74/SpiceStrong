// Semantic category accents, shared by Pantry and Shopping List in both themes.
export function inventoryCategoryAccent(category: string): string {
  const value = category.toLowerCase();
  if (/beverage|drink/.test(value)) return '#249DBE';
  if (/protein/.test(value)) return '#D977A3';
  if (/vegetable/.test(value)) return '#55A76B';
  if (/fruit/.test(value)) return '#D88B48';
  if (/dairy/.test(value)) return '#6D9ADE';
  if (/grain/.test(value)) return '#B49843';
  if (/condiment/.test(value)) return '#35A69F';
  if (/spice/.test(value)) return '#BB83CF';
  return '#9294D5';
}
