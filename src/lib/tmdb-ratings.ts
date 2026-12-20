/* eslint-disable @typescript-eslint/no-explicit-any */

import { getConfig } from '@/lib/config';
import { searchTMDBMulti } from '@/lib/tmdb.client';

/**
 * 把豆瓣列表项的 rate 换成 TMDB 的 vote_average。
 * - 未配置 TMDB API Key / 未匹配到 / TMDB 无评分时：保留原值（豆瓣评分）。
 * - 带 6 小时内存缓存（按 kind + 标题）。
 */

export interface TmdbRatable {
  title: string;
  rate: string;
}

interface TmdbRatingCacheEntry {
  rate: string | null;
  ts: number;
}

const TMDB_RATING_TTL = 6 * 60 * 60 * 1000; // 6 小时
const tmdbRatingCache = new Map<string, TmdbRatingCacheEntry>();

function pickTmdbVote(results: any[], kind: 'movie' | 'tv'): number | null {
  if (!Array.isArray(results) || results.length === 0) return null;
  // 优先取同类型（电影/剧集）的结果，没有再退到混合结果
  const preferred = results.filter((r) => r && r.media_type === kind);
  const pool = preferred.length > 0 ? preferred : results;
  const hit = pool.find(
    (r) => typeof r?.vote_average === 'number' && r.vote_average > 0
  );
  return hit ? (hit.vote_average as number) : null;
}

export async function applyTmdbRatings<T extends TmdbRatable>(
  list: T[],
  kind: 'movie' | 'tv'
): Promise<T[]> {
  if (!list || list.length === 0) return list;

  let tmdbApiKey = '';
  let tmdbProxy: string | undefined;
  let tmdbReverseProxy: string | undefined;
  try {
    const config = await getConfig();
    tmdbApiKey = config?.SiteConfig?.TMDBApiKey || '';
    tmdbProxy = config?.SiteConfig?.TMDBProxy || undefined;
    tmdbReverseProxy = config?.SiteConfig?.TMDBReverseProxy || undefined;
  } catch {
    return list;
  }
  if (!tmdbApiKey) return list;

  const now = Date.now();
  await Promise.all(
    list.map(async (item) => {
      if (!item.title) return;
      const cacheKey = `${kind}:${item.title}`;
      const cached = tmdbRatingCache.get(cacheKey);
      if (cached && now - cached.ts < TMDB_RATING_TTL) {
        if (cached.rate) item.rate = cached.rate;
        return;
      }
      try {
        const res = await searchTMDBMulti(
          tmdbApiKey,
          item.title,
          tmdbProxy,
          tmdbReverseProxy
        );
        let rate: string | null = null;
        if (res.code === 200 && Array.isArray(res.results)) {
          const vote = pickTmdbVote(res.results, kind);
          if (vote !== null) rate = vote.toFixed(1);
        }
        tmdbRatingCache.set(cacheKey, { rate, ts: now });
        if (rate) item.rate = rate;
      } catch {
        // 单条失败不影响整体
      }
    })
  );
  return list;
}
