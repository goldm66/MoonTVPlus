import TVBrowsePage from '@/components/tv/TVBrowsePage';

export default function TVMoviePage() {
  return (
    <TVBrowsePage
      title='电影'
      subtitle='浏览TMDB热门、高分、动作与科幻电影'
      sections={[
        { title: '热门电影', query: 'kind=movie&list=popular' },
        { title: '高分电影', query: 'kind=movie&list=top_rated' },
        { title: '动作电影', query: 'kind=movie&list=discover&genre=28' },
        { title: '科幻电影', query: 'kind=movie&list=discover&genre=878' },
      ]}
    />
  );
}
