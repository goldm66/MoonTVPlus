import TVBrowsePage from '@/components/tv/TVBrowsePage';

export default function TVVarietyPage() {
  return (
    <TVBrowsePage
      title='综艺'
      subtitle='浏览TMDB热门综艺、大陆综艺、韩国综艺与脱口秀'
      sections={[
        { title: '热门综艺', query: 'kind=tv&list=discover&genre=10764,10767' },
        { title: '大陆综艺', query: 'kind=tv&list=discover&genre=10764,10767&country=CN' },
        { title: '韩国综艺', query: 'kind=tv&list=discover&genre=10764,10767&country=KR' },
        { title: '脱口秀', query: 'kind=tv&list=discover&genre=10767' },
      ]}
    />
  );
}
