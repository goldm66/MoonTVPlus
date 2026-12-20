import TVBrowsePage from '@/components/tv/TVBrowsePage';

export default function TVSeriesPage() {
  return (
    <TVBrowsePage
      title='剧集'
      subtitle='浏览TMDB热播剧集、国产剧、美剧与韩剧'
      sections={[
        { title: '热播剧集', query: 'kind=tv&list=popular' },
        { title: '国产剧', query: 'kind=tv&list=discover&country=CN' },
        { title: '美剧', query: 'kind=tv&list=discover&country=US' },
        { title: '韩剧', query: 'kind=tv&list=discover&country=KR' },
      ]}
    />
  );
}
