'use client';

import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getTmdbImageBaseUrl } from '@/lib/tmdb-image-base';

import TVCard from './TVCard';
import TVLayout from './TVLayout';
import { TVItem } from './types';

interface TmdbRow {
  id: number;
  title?: string;
  poster_path?: string | null;
  release_date?: string;
  vote_average?: number;
  media_type?: string;
}

const COUNTRY_OPTIONS: Array<{ label: string; value: string }> = [
  { label: '全部', value: '' },
  { label: '中国', value: 'CN' },
  { label: '美国', value: 'US' },
  { label: '韩国', value: 'KR' },
  { label: '日本', value: 'JP' },
  { label: '中国香港', value: 'HK' },
  { label: '中国台湾', value: 'TW' },
  { label: '英国', value: 'GB' },
  { label: '短剧', value: '__duanju__' },
];

const SORT_OPTIONS: Array<{ label: string; value: string }> = [
  { label: '综合推荐', value: 'recommended' },
  { label: '最热', value: 'popular' },
  { label: '最新', value: 'latest' },
  { label: '高分', value: 'rating' },
];

function rowToItem(it: TmdbRow, kind: 'tv' | 'movie'): TVItem {
  const mediaType = it.media_type === 'tv' ? 'tv' : kind;
  const isTv = mediaType === 'tv';
  const dateStr = typeof it.release_date === 'string' ? it.release_date : '';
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
}

export default function TVDiscoverPage({
  kind,
  title,
  subtitle,
}: {
  kind: 'tv' | 'movie';
  title: string;
  subtitle?: string;
}) {
  const [country, setCountry] = useState('');
  const [sort, setSort] = useState('recommended');
  const [items, setItems] = useState<TVItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const reqId = useRef(0);

  const load = useCallback(
    async (p: number, replace: boolean) => {
      const id = ++reqId.current;
      if (replace) setLoading(true);
      else setLoadingMore(true);
      try {
        if (country === '__duanju__') {
          // 短剧：来自采集站短剧分类（不混在 TMDB 剧集里）
          const res = await fetch('/api/duanju/recommends', {
            cache: 'no-store',
          });
          if (!res.ok) throw new Error('load failed');
          const data = await res.json();
          const rows: any[] = Array.isArray(data?.data) ? data.data : [];
          if (id !== reqId.current) return;
          const mapped: TVItem[] = rows.map((it: any) => ({
            id: `duanju-${it.id}`,
            title: it.title || '',
            poster: it.poster || undefined,
            year: it.year || undefined,
            type: 'tv',
            href: `/duanju/play?source=${encodeURIComponent(
              it.source || ''
            )}&id=${encodeURIComponent(it.id || '')}&title=${encodeURIComponent(
              it.title || ''
            )}${it.year ? `&year=${encodeURIComponent(it.year)}` : ''}`,
          }));
          setItems((prev) => (replace ? mapped : [...prev, ...mapped]));
          setHasMore(false);
          setPage(1);
        } else {
          const qs = new URLSearchParams({
            kind,
            list: 'discover',
            sort,
            page: String(p),
          });
          if (country) qs.set('country', country);
          const res = await fetch(`/api/tmdb/list?${qs.toString()}`, {
            cache: 'no-store',
          });
          if (!res.ok) throw new Error('load failed');
          const data = await res.json();
          const rows: TmdbRow[] = Array.isArray(data?.data) ? data.data : [];
          if (id !== reqId.current) return;
          const mapped = rows.map((r) => rowToItem(r, kind));
          setItems((prev) => (replace ? mapped : [...prev, ...mapped]));
          setHasMore(rows.length >= 18);
          setPage(p);
        }
      } catch {
        if (id === reqId.current && replace) setItems([]);
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [kind, sort, country]
  );

  useEffect(() => {
    load(1, true);
  }, [load]);

  return (
    <TVLayout>
      <section className='rounded-2xl border border-white/[0.08] bg-[#19191b] p-6 lg:p-8'>
        <h1 className='text-4xl font-medium leading-tight lg:text-5xl'>
          {title}
        </h1>
        {subtitle && (
          <p className='mt-3 max-w-3xl text-xl leading-8 text-[#a1a1a6]'>
            {subtitle}
          </p>
        )}
      </section>

      <div className='mt-6 space-y-3'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='w-24 shrink-0 text-lg text-[#8d8d93]'>
            国家/地区
          </span>
          {COUNTRY_OPTIONS.filter(
            (opt) => kind === 'tv' || opt.value !== '__duanju__'
          ).map((opt) => (
            <button
              key={'c-' + opt.value}
              type='button'
              aria-pressed={country === opt.value}
              onClick={() => setCountry(opt.value)}
              className={`tv-focusable rounded-lg px-3 py-1.5 text-lg outline-none ${
                country === opt.value
                  ? 'bg-[#232325] font-medium text-[#ededed]'
                  : 'text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='w-24 shrink-0 text-lg text-[#8d8d93]'>排序</span>
          {SORT_OPTIONS.map((opt) => (
            <button
              key={'s-' + opt.value}
              type='button'
              aria-pressed={sort === opt.value}
              onClick={() => setSort(opt.value)}
              className={`tv-focusable rounded-lg px-3 py-1.5 text-lg outline-none ${
                sort === opt.value
                  ? 'bg-[#232325] font-medium text-[#ededed]'
                  : 'text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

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
          正在加载
        </div>
      ) : items.length === 0 ? (
        <div
          role='status'
          className='mt-8 rounded-2xl border border-white/[0.08] bg-[#19191b] p-8 text-xl text-[#a1a1a6]'
        >
          暂无内容，换个筛选条件试试
        </div>
      ) : (
        <div className='mt-6 flex flex-wrap gap-4'>
          {items.map((item) => (
            <TVCard key={item.id} item={item} />
          ))}
        </div>
      )}

      {!loading && items.length > 0 && hasMore && (
        <div className='mt-8 flex justify-center pb-6'>
          <button
            type='button'
            disabled={loadingMore}
            onClick={() => load(page + 1, false)}
            className='tv-focusable rounded-lg border border-white/15 bg-[#232325] px-6 py-3 text-lg text-[#ededed] outline-none hover:bg-[#2a2a2d]'
          >
            {loadingMore ? '加载中…' : '加载更多'}
          </button>
        </div>
      )}
    </TVLayout>
  );
}
