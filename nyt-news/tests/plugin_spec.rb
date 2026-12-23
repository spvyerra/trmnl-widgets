# frozen_string_literal: true

# This plugin's tests, run with `trmnlp test` (add `--report report` for a page of every screen it drew).
# Docs: https://github.com/usetrmnl/trmnlp#testing-plugins
RSpec.describe 'NYT News' do
  # One instant per example: the frozen clock and the sample items share it,
  # so the suite stays correct whenever it runs.
  let(:reference) { Time.now.utc }
  let(:now) { reference.iso8601 }

  HOME_URL = 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml'
  WORLD_URL = 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml'

  # Sample items in the shape TRMNL's RSS parser emits: title, link,
  # description (summary HTML), pubDate, dc:creator, media:content image.
  def rss_item(title, link, minutes_ago, opts = {})
    {
      'title' => title,
      'link' => link,
      'description' => opts[:summary] || "<p>Summary for #{title}.</p>",
      'pubDate' => (reference - minutes_ago * 60).iso8601,
      'dc:creator' => opts[:author] || 'Jane Doe',
      'media:content' => opts[:image] || { 'url' => 'https://nyt-news.test/story.png' }
    }
  end

  let(:home_items) do
    [
      rss_item('Chip export bill passes House', 'chip-bill', 10,
               author: 'Catie Edmondson', image: 'https://nyt-news.test/story.png'),
      rss_item('OpenAI agents wedding experiment', 'openai-wedding', 120,
               image: 'https://nyt-news.test/story2.png'),
      rss_item('Shared story', 'shared-link', 300)
    ]
  end

  let(:world_items) do
    [
      rss_item('Shared story', 'shared-link', 300),
      rss_item('Ceasefire talks resume', 'ceasefire', 60,
               author: 'Ivan Nevaistuch', image: 'https://nyt-news.test/story2.png')
    ]
  end

  let(:custom_fields) { { 'nyt_sections' => 'HomePage, World' } }

  let(:mocks) do
    {
      HOME_URL => { json: { 'items' => home_items } },
      WORLD_URL => { json: { 'items' => world_items } }
    }
  end

  # Every view on TRMNL's devices, a failing API and every select option, checked for page errors and leaked values.
  it_behaves_like 'a publishable recipe'

  it 'shows top stories with title, summary, and section label' do
    screen = trmnl.render(mocks:, custom_fields:, now:)

    expect(screen).to have_text('Chip export bill passes House')
    expect(screen).to have_text('Summary for Chip export bill passes House.')
    expect(screen).to have_text('Home Page')
    expect(screen).to have_text('Ceasefire talks resume')
    expect(screen).to have_no_problems
  end

  it 'merges feeds, dedupes by link, and sorts newest first' do
    data = trmnl.transform(mocks:, custom_fields:, now:)

    expect(data.error).to be_nil
    titles = data.data['items'].map { |i| i['title'] }
    expect(titles.count('Shared story')).to eq(1)
    expect(titles.first).to eq('Chip export bill passes House')
    shared = data.data['items'].find { |i| i['title'] == 'Shared story' }
    expect(shared['meta']).to include('Home Page')
    expect(data.data['count']).to eq(4)
  end

  it 'extracts image urls and strips html from summaries' do
    data = trmnl.transform(mocks:, custom_fields:, now:)

    chip = data.data['items'].find { |i| i['title'] == 'Chip export bill passes House' }
    expect(chip['image']).to eq('https://nyt-news.test/story.png')
    expect(chip['summary']).not_to include('<p>')
    expect(chip['meta']).to include('Catie Edmondson')
    expect(chip['meta']).to match(/ago|just now/)
  end

  it 'shows the empty state when feeds have no items' do
    screen = trmnl.render(mocks: {
      HOME_URL => { json: { 'items' => [] } },
      WORLD_URL => { json: { 'items' => [] } }
    }, custom_fields:, now:)

    expect(screen).to have_text('No stories')
    expect(screen).to have_no_problems.and(have_no_leaked_text)
  end
end
