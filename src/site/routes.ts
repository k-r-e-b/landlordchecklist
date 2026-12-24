/** Page paths relative to the base path. Shared by the prerendered pages and the client-side finder. */

export function regionPath(slug: string): string {
  return `regions/${slug}/`;
}

/** Index of the council and city pages. */
export const COUNCILS_PATH = 'councils/';

export function councilPath(slug: string): string {
  return `${COUNCILS_PATH}${slug}/`;
}

/** The checklist app, optionally with a region preselected (read by App.applyRegionParam). */
export function appPath(regionSlug?: string): string {
  return regionSlug ? `app/?region=${encodeURIComponent(regionSlug)}` : 'app/';
}
