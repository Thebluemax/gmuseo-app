/**
 * Asks the browser to fetch a photo before anyone looks at it. The image object
 * is dropped on purpose: the HTTP cache keeps the bytes, and the slide that
 * shows the photo later is served from there.
 */
export function preloadImage(url: string): void {
  const img = new Image();
  img.src = url;
}
