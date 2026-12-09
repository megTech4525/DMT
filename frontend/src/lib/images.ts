// Photography from Unsplash (https://unsplash.com, free to use under the Unsplash License).
// Each value is the photo id from an images.unsplash.com URL.

export const photos = {
  hero: "1532012197267-da84d127e765", // open book floating in a dark library
  library: "1481627834876-b7833e8f5570", // library aisle with warm lights
  shelves: "1521587760476-6c12a4b040da", // full wooden bookshelves
  libraryCurve: "1524995997946-a1c2e315a42f", // curved library shelves
  colourfulStack: "1550399105-c4db5fb85c18", // colourful stacked spines
  reachingForBook: "1513475382585-d06e58bcb0e0", // hand picking a book from a shelf
  reading: "1506880018603-83d5b814b5a6", // reading in sunlight
  openBooks: "1456513080510-7bf3a84b82f8", // open books on a table
  businessStack: "1512820790803-83ca734da794", // stack of business books
  sunrise: "1499209974431-9dddcece7f88", // person greeting the sunrise
  bible: "1504052434569-70ad5836ab65", // reading the Bible
  kids: "1503676260728-1c00da094a0b", // apple, books and ABC blocks
  study: "1434030216411-0b793f4b4173", // studying at a desk
  antique: "1491841573634-28140fc7ced7", // stack of antique books
};

// Images for the default sections, by slug. New sections get a fallback photo.
const sectionPhotos: Record<string, string> = {
  fiction: photos.reading,
  "non-fiction": photos.openBooks,
  "business-finance": photos.businessStack,
  "self-help": photos.sunrise,
  "religion-spirituality": photos.bible,
  children: photos.kids,
  "academic-textbooks": photos.study,
};

const fallbacks = [photos.colourfulStack, photos.antique, photos.shelves, photos.library, photos.libraryCurve];

export function sectionPhoto(slug: string, id: number): string {
  return sectionPhotos[slug] ?? fallbacks[id % fallbacks.length];
}

export function unsplashUrl(id: string, width: number, height?: number, quality = 75): string {
  const h = height ? `&h=${height}` : "";
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}${h}&q=${quality}`;
}

/** srcSet across common widths, keeping the given aspect ratio (width / height). */
export function unsplashSrcSet(id: string, aspect?: number, widths = [480, 768, 1080, 1440, 1920]): string {
  return widths
    .map((w) => `${unsplashUrl(id, w, aspect ? Math.round(w / aspect) : undefined)} ${w}w`)
    .join(", ");
}
