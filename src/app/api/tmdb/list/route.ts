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
}

interface CacheItem {
  data: TmdbListItem[];
  ts: number;
}

const cache = new Map<string, CacheItem>();
const CACHE_DURATION = 60 * 60 * 1000; // 1 小时

/**
 * GET /api/tmdb/list?kind=movie|tv&list=popular|top_rated|discover
 *   &genre=28,16&country=CN&language=zh&page=1
 *
 * - list=popular / top_rated：TMDB 的 popular / top_rated 榜单
 * - list=discover：按 genre(类型)/country(地区)/language(语言) 筛选；sort 高分或热门
 */
export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const kind = sp.get('kind') === 'tv' ? 'tv' : 'movie';
    const list = sp.get('list') || 'popular';
    const genre = sp.get('genre') || '';
    const country = sp.get('country') || '';
    const language = sp.get('language') || '';
    const page = Math.max(1, Math.min(20, parseInt(sp.get('page') || '1') || 1));

    const cacheKey = [kind, list, genre, country, language, page].join('|');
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

    let url: string;
    const useDiscover = !!(genre || country || language);
    if (!useDiscover && (list === 'top_rated' || list === 'popular')) {
      url = `${base}/3/${kind}/${list}?api_key=${apiKey}&language=zh-CN&page=${page}`;
    } else {
      const q = new URLSearchParams({
        api_key: apiKey,
        language: 'zh-CN',
        page: String(page),
      });
      if (genre) q.set('with_genres', genre);
      if (country) q.set('with_origin_country', country);
      if (language) q.set('with_original_language', language);
      if (list === 'top_rated') {
        q.set('sort_by', 'vote_average.desc');
        q.set('vote_count.gte', '200');
      } else {
        q.set('sort_by', 'popularity.desc');
      }
      url = `${base}/3/discover/${kind}?${q.toString()}`;
    }

    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      return NextResponse.json(
        { code: response.status, message: '获取 TMDB 数据失败' },
        { status: response.status === 401 ? 401 : 500 }
      );
    }
    const data: any = await response.json();
    const rows: any[] = Array.isArray(data?.results) ? data.results : [];
    const items: TmdbListItem[] = rows
      .filter((r) => r && (r.title || r.name))
      .map((r) => ({
        id: r.id,
        title: r.title || r.name || '',
        poster_path: r.poster_path || null,
        release_date: r.release_date || r.first_air_date || '',
        overview: r.overview || '',
        vote_average: typeof r.vote_average === 'number' ? r.vote_average : 0,
        media_type: kind,
      }));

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
