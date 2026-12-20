'use client';

import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  deletePlayRecords,
  Favorite,
  getAllFavorites,
  getAllPlayRecords,
  PlayRecord,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { getTmdbImageBaseUrl } from '@/lib/tmdb-image-base';

import { TVCardMenuHandler } from '@/components/tv/TVCard';
import TVLayout from '@/components/tv/TVLayout';
import TVRecordMenu from '@/components/tv/TVRecordMenu';
import TVRow from '@/components/tv/TVRow';
import { TVItem, TVSection } from '@/components/tv/types';

interface TmdbRow {
  id: number;
  title?: string;
  poster_path?: string | null;
  release_date?: string;
  vote_average?: number;
  media_type?: string;
}

async function loadTmdb(url: string): Promise<TVItem[]> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    const rows: TmdbRow[] = Array.isArray(data?.data) ? data.data : [];
    return rows.map((it) => {
      const mediaType = it.media_type === 'tv' ? 'tv' : 'movie';
      const isTv = mediaType === 'tv';
      const dateStr =
        typeof it.release_date === 'string' ? it.release_date : '';
      const year = dateStr ? dateStr.slice(0, 4) : undefined;
      const vote = typeof it.vote_average === 'number' ? it.vote_average : 0;
      const title = it.title || '';
      return {
        id: `tmdb-${mediaType}-${it.id}`,
        title,
        poster: it.poster_path
          ? `${getTmdbImageBaseUrl()}/t/p/w500${it.poster_path}`
          : undefined,
        year,
        rate: vote > 0 ? vote.toFixed(1) : undefined,
        type: isTv ? 'tv' : 'movie',
        href: `/tv/detail?title=${encodeURIComponent(title)}${
          year ? `&year=${year}` : ''
        }&stype=${isTv ? 'tv' : 'movie'}`,
      } as TVItem;
    });
  } catch {
    return [];
  }
}

const loadUpcoming = () => loadTmdb('/api/tmdb/upcoming');
const loadTmdbList = (query: string) => loadTmdb(`/api/tmdb/list?${query}`);

function hrefFromKey(
  key: string,
  item: { title: string; year?: string; origin?: 'vod' | 'live' },
  page: 'play' | 'detail' = 'play'
) {
  const plus = key.indexOf('+');
  if (plus > 0) {
    const source = key.slice(0, plus);
    const id = key.slice(plus + 1);
    if (item.origin === 'live') {
      return `/tv/live/play?source=${encodeURIComponent(
        source.replace(/^live_/, '')
      )}&id=${encodeURIComponent(id.replace(/^live_/, ''))}`;
    }
    return `/tv/${page}?source=${encodeURIComponent(
      source
    )}&id=${encodeURIComponent(id)}&title=${encodeURIComponent(item.title)}${
      item.year ? `&year=${encodeURIComponent(item.year)}` : ''
    }`;
  }
  return `/tv/${page}?title=${encodeURIComponent(item.title)}${
    item.year ? `&year=${encodeURIComponent(item.year)}` : ''
  }`;
}

function recordToItem([key, record]: [string, PlayRecord]): TVItem {
  const currentEpisode = Math.max(1, record.index + 1);
  return {
    id: key,
    title: record.title,
    poster: record.cover,
    year: record.year,
    ...(record.origin !== 'live' && {
      currentEpisode,
      totalEpisodes: Math.max(currentEpisode, record.total_episodes || 1),
    }),
    origin: record.origin,
    rate: record.total_time
      ? `${Math.max(
          1,
          Math.round((record.play_time / record.total_time) * 100)
        )}%`
      : '继续',
    href: hrefFromKey(key, record),
    detailHref: hrefFromKey(key, record, 'detail'),
  };
}

function recordsToItems(records: Record<string, PlayRecord>): TVItem[] {
  return Object.entries(records)
    .sort((a, b) => (b[1].save_time || 0) - (a[1].save_time || 0))
    .slice(0, 20)
    .map(recordToItem);
}

function favoriteToItem([key, favorite]: [string, Favorite]): TVItem {
  return {
    id: key,
    title: favorite.title,
    poster: favorite.cover,
    year: favorite.year,
    rate: favorite.is_invalid ? undefined : '收藏',
    isInvalid: favorite.is_invalid,
    href: favorite.is_invalid ? undefined : hrefFromKey(key, favorite),
  };
}

export default function TVHomeClient() {
  const [sections, setSections] = useState<TVSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [recordMenu, setRecordMenu] = useState<{
    item: TVItem;
    trigger: HTMLButtonElement;
    neighbors: HTMLButtonElement[];
    openingEvent?: KeyboardEvent;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    let latestRecords: Record<string, PlayRecord> | null = null;
    const unsubscribe = subscribeToDataUpdates<Record<string, PlayRecord>>(
      'playRecordsUpdated',
      (records) => {
        if (!alive) return;
        latestRecords = records;
        setSections((current) =>
          [
            {
              title: '继续观看',
              subtitle: '最近 20 条播放记录',
              items: recordsToItems(records),
            },
            ...current.filter((section) => section.title !== '继续观看'),
          ].filter((section) => section.items.length > 0)
        );
      }
    );
    async function load() {
      setLoading(true);
      const [records, favorites, topMovies, topSeries, hotAnime, variety, upcoming] =
        await Promise.all([
          getAllPlayRecords().catch(() => ({})),
          getAllFavorites().catch(() => ({})),
          loadTmdbList('kind=movie&list=top_rated').catch(() => []),
          loadTmdbList('kind=tv&list=top_rated').catch(() => []),
          loadTmdbList('kind=tv&list=discover&genre=16').catch(() => []),
          loadTmdbList('kind=tv&list=discover&genre=10764,10767').catch(() => []),
          loadUpcoming().catch(() => []),
        ]);
      if (!alive) return;

      const playItems = recordsToItems(latestRecords || records);
      const favoriteItems = Object.entries(favorites)
        .sort((a, b) => (b[1].save_time || 0) - (a[1].save_time || 0))
        .slice(0, 20)
        .map(favoriteToItem);

      const next: TVSection[] = [
        { title: '继续观看', subtitle: '最近 20 条播放记录', items: playItems },
        { title: '我的收藏', subtitle: '最近收藏的内容', items: favoriteItems },
        {
          title: '高分电影',
          subtitle: 'TMDB 高分影片',
          href: '/tv/movie',
          items: topMovies,
        },
        {
          title: '即将上映',
          subtitle: 'TMDB 即将上映',
          items: upcoming,
        },
        {
          title: '高分剧集',
          subtitle: 'TMDB 高分剧集',
          href: '/tv/series',
          items: topSeries,
        },
        {
          title: '动漫推荐',
          subtitle: 'TMDB 热门动画',
          href: '/tv/anime',
          items: hotAnime,
        },
        {
          title: '综艺推荐',
          subtitle: 'TMDB 热门综艺',
          href: '/tv/variety',
          items: variety,
        },
      ].filter((section) => section.items.length > 0);

      setSections(next);
      setLoading(false);
    }
    load();
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const openRecordMenu = useCallback<TVCardMenuHandler>(
    (item, trigger, openingEvent) => {
      const cards = Array.from(
        trigger
          .closest('[data-tv-focus-row]')
          ?.querySelectorAll<HTMLButtonElement>('[data-tv-record-key]') || []
      );
      const index = cards.indexOf(trigger);
      setRecordMenu({
        item,
        trigger,
        neighbors: [
          ...cards.slice(index + 1),
          ...cards.slice(0, index).reverse(),
        ],
        openingEvent,
      });
    },
    []
  );

  const closeRecordMenu = useCallback(
    (restoreFocus = true) => {
      setRecordMenu(null);
      if (!restoreFocus || !recordMenu) return;
      window.requestAnimationFrame(() => {
        const target =
          [recordMenu.trigger, ...recordMenu.neighbors].find(
            (element) => element.isConnected
          ) ||
          document.querySelector<HTMLElement>(
            '[data-tv-focus-row="horizontal"] button'
          ) ||
          document.querySelector<HTMLElement>('[data-tv-home-nav="true"]');
        target?.focus({ preventScroll: true });
        if (target && !target.closest('header')) {
          target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      });
    },
    [recordMenu]
  );

  const removeRecord = async (item: TVItem) => {
    await deletePlayRecords([item.id]);
    setSections((current) =>
      current
        .map((section) =>
          section.title === '继续观看'
            ? {
                ...section,
                items: section.items.filter((record) => record.id !== item.id),
              }
            : section
        )
        .filter((section) => section.items.length > 0)
    );
  };

  const empty = useMemo(
    () => !loading && sections.length === 0,
    [loading, sections.length]
  );

  return (
    <TVLayout>
      {loading ? (
        <div
          role='status'
          className='mt-12 flex items-center justify-center gap-3 text-xl text-[#a1a1a6]'
        >
          <Loader2
            className='h-6 w-6 animate-spin motion-reduce:animate-none'
            strokeWidth={1.5}
            aria-hidden='true'
          />{' '}
          正在加载影片
        </div>
      ) : empty ? (
        <div
          role='status'
          className='rounded-2xl border border-white/[0.08] bg-[#19191b] p-8 text-xl text-[#a1a1a6]'
        >
          暂无首页内容，可以使用搜索选片
        </div>
      ) : (
        sections.map((section) => (
          <TVRow
            key={section.title}
            section={section}
            onItemMenu={
              section.title === '继续观看' ? openRecordMenu : undefined
            }
          />
        ))
      )}
      {recordMenu && (
        <TVRecordMenu
          key={recordMenu.item.id}
          item={recordMenu.item}
          openingEvent={recordMenu.openingEvent}
          onClose={closeRecordMenu}
          onDelete={() => removeRecord(recordMenu.item)}
        />
      )}
    </TVLayout>
  );
}
