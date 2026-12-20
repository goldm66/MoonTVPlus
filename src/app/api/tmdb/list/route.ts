/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { getNextApiKey } from '@/lib/tmdb.client';

export const runtime = 'nodejs';

const DEFAULT_TMDB_BASE_URL = 'https://api.themoviedb.org';

interface TmdbListItem {
  id: number;
  title: string;
  poster_path: string | null;
  release_date: string;
  overview: string;
  vote_average: number;
  media_type: 'movie' | 'tv';
  popularity?: number;
}

interface CacheItem {
  data: TmdbListItem[];
  ts: number;
}

const cache = new Map<string, CacheItem>();
const CACHE_DURATION = 60 * 60 * 1000; // 1 小时

function mapRow(r: any, kind: 'movie' | 'tv'): TmdbListItem | null {
  if (!r || !(r.title || r.name)) return null;
  return {
    id: r.id,
    title: r.title || r.name || '',
    poster_path: r.poster_path || null,
    release_date: r.release_date || r.first_air_date || '',
    overview: r.overview || '',
    vote_average: typeof r.vote_average === 'number' ? r.vote_average : 0,
    media_type: kind,
    popularity: typeof r.popularity === 'number' ? r.popularity : 0,
  };
}

// 综合推荐打分：热度 40% + 评分 35% + 上映时间 25%
function combinedScore(it: TmdbListItem): number {
  const p = Math.min((it.popularity || 0) / 200, 1);
  const v = (it.vote_average || 0) / 10;
  let rec = 0;
  if (it.release_date) {
    const d = new Date(it.release_date).getTime();
    if (Number.isFinite(d)) {
      const days = (Date.now() - d) / 86400000;
      rec = days <= 0 ? 1 : Math.exp(-days / 365);
    }
  }
  return p * 0.4 + v * 0.35 + rec * 0.25;
}

/**
 * GET /api/tmdb/list?kind=movie|tv&list=popular|top_rated|discover
 *   &sort=popular|rating|latest|recommended
 *   &genre=28,16&country=CN&language=zh&page=1
 *
 * - sort=popular  按热度
 * - sort=rating   按评分（vote_count>=200）
 * - sort=latest   按上映/首播时间
 * - sort=recommended  热门+高分+最新 合并按综合分排序
 */
export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const kind = sp.get('kind') === 'tv' ? 'tv' : 'movie';
    const list = sp.get('list') || 'popular';
    const sortParam = (sp.get('sort') || '').toLowerCase();
    const genre = sp.get('genre') || '';
    const country = sp.get('country') || '';
    const language = sp.get('language') || '';
    const page = Math.max(1, Math.min(20, parseInt(sp.get('page') || '1') || 1));

    // 决定排序方式：显式 sort 优先；否则兼容 list=top_rated / popular
    let sortMode: 'popular' | 'rating' | 'latest' | 'recommended';
    if (sortParam === 'recommended') sortMode = 'recommended';
    else if (sortParam === 'rating' || list === 'top_rated') sortMode = 'rating';
    else if (sortParam === 'latest') sortMode = 'latest';
    else sortMode = 'popular';

    const cacheKey = [kind, sortMode, genre, country, language, page].join('|');
    const now = Date.now();
    const hit = cache.get(cacheKey);
    if (hit && now - hit.ts < CACHE_DURATION) {
      return NextResponse.json({ code: 200, data: hit.data, cached: true });
    }

    const config = await getConfig();
    const tmdbApiKey = config?.SiteConfig?.TMDBApiKey;
    const tmdbReverseProxy = config?.SiteConfig?.TMDBReverseProxy;
    if (!tmdbApiKey) {
      return NextResponse.json(
        { code: 400, message: 'TMDB API Key 未配置' },
        { status: 400 }
      );
    }
    const apiKey = getNextApiKey(tmdbApiKey);
    const base = tmdbReverseProxy || DEFAULT_TMDB_BASE_URL;
    const today = new Date().toISOString().slice(0, 10);

    const fetchDiscover = async (
      mode: 'popular' | 'rating' | 'latest',
      pageNum: number
    ): Promise<TmdbListItem[]> => {
      const q = new URLSearchParams({
        api_key: apiKey,
        language: 'zh-CN',
        page: String(pageNum),
      });
      if (genre) q.set('with_genres', genre);
      if (country) q.set('with_origin_country', country);
      if (language) q.set('with_original_language', language);
      if (mode === 'rating') {
        q.set('sort_by', 'vote_average.desc');
        q.set('vote_count.gte', '200');
      } else if (mode === 'latest') {
        q.set(
          'sort_by',
          kind === 'tv' ? 'first_air_date.desc' : 'primary_release_date.desc'
        );
        // 只取今天及之前已上映/已首播的，未来档期（2027+）不算「最新」
        if (kind === 'tv') q.set('first_air_date.lte', today);
        else q.set('primary_release_date.lte', today);
      } else {
        q.set('sort_by', 'popularity.desc');
      }
      const url = `${base}/3/discover/${kind}?${q.toString()}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) {
        throw new Error(`TMDB discover 失败: ${response.status}`);
      }
      const data: any = await response.json();
      const rows: any[] = Array.isArray(data?.results) ? data.results : [];
      return rows
        .map((r) => mapRow(r, kind))
        .filter((x): x is TmdbListItem => !!x);
    };

    let items: TmdbListItem[] = [];

    if (sortMode === 'recommended') {
      // 合并：热门 + 高分 + 最新，去重后按综合分排序
      const [pop, top, latest] = await Promise.all([
        fetchDiscover('popular', page),
        fetchDiscover('rating', page),
        fetchDiscover('latest', page),
      ]);
      const merged = new Map<number, TmdbListItem>();
      for (const it of [...pop, ...top, ...latest]) {
        const prev = merged.get(it.id);
        if (!prev || (it.popularity || 0) > (prev.popularity || 0)) {
          merged.set(it.id, it);
        }
      }
      items = Array.from(merged.values())
        .filter((it) => !it.release_date || it.release_date <= today)
        .filter((it) => it.vote_average >= 5.5 || (it.popularity || 0) > 50)
        .sort((a, b) => combinedScore(b) - combinedScore(a));
    } else {
      items = await fetchDiscover(sortMode, page);
    }

    cache.set(cacheKey, { data: items, ts: now });
    return NextResponse.json({ code: 200, data: items, cached: false });
  } catch (error) {
    console.error('获取 TMDB 列表失败:', error);
    return NextResponse.json(
      { code: 500, message: '服务器内部错误' },
      { status: 500 }
    );
  }
}
