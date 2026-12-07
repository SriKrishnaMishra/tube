import type { ChannelPlaylist, ContentRecord, TrackedChannel } from '../types';

export interface CuratedCatalogData {
  channels: TrackedChannel[];
  playlists: Record<string, ChannelPlaylist[]>;
}

let taxonomyVideosPromise: Promise<ContentRecord[]> | null = null;
let curatedCatalogPromise: Promise<CuratedCatalogData> | null = null;

/**
 * Lazily loads the full taxonomy video catalog via dynamic import and caches the promise
 * so repeated callers reuse the already-loaded chunk without blocking initial boot.
 */
export async function loadTaxonomyVideos(): Promise<ContentRecord[]> {
  if (!taxonomyVideosPromise) {
    taxonomyVideosPromise = import('../taxonomyVideos')
      .then((mod) => mod.TAXONOMY_VIDEOS)
      .catch((err) => {
        taxonomyVideosPromise = null;
        throw err;
      });
  }
  return taxonomyVideosPromise;
}

/**
 * Lazily loads curated channels and playlists via dynamic import and caches the promise
 * so components can hydrate full creator datasets on demand.
 */
export async function loadCuratedChannels(): Promise<CuratedCatalogData> {
  if (!curatedCatalogPromise) {
    curatedCatalogPromise = import('../components/curatedChannels')
      .then((mod) => ({
        channels: mod.DEFAULT_CURATED_CHANNELS,
        playlists: mod.DEFAULT_CURATED_PLAYLISTS,
      }))
      .catch((err) => {
        curatedCatalogPromise = null;
        throw err;
      });
  }
  return curatedCatalogPromise;
}
