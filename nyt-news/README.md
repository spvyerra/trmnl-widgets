# NYT News

A TRMNL widget showing top stories from [The New York Times](https://www.nytimes.com/rss) RSS feeds, with headline, summary, and article image.

## What it shows

- **Full view**: the top story featured large (image, headline, summary, byline/section/age), followed by four compact story rows with thumbnails.
- **Half horizontal view**: three compact story rows for mashups.
- **Half vertical view**: five story rows.
- **Quadrant view**: three compact rows without summaries.

Stories from all configured section feeds are merged, deduplicated by article link, and sorted newest first.

## Setup

1. In the plugin's configuration, set **NYT sections** (`nyt_sections`) to a comma-separated list of NYT RSS section slugs.
   - Examples: `HomePage` (top stories, the default), `US`, `World`, `Politics`, `Business`, `Technology`, `Science`, `Health`, `Climate`, `Opinion`, `NYRegion`.
   - Slugs are case-sensitive; [nytimes.com/rss](https://www.nytimes.com/rss) lists every available feed.
   - Each slug becomes one polling URL (`rss.nytimes.com/services/xml/rss/nyt/<slug>.xml`); keep the list short (2-4 feeds) since each feed carries ~20 stories.
2. No API key or other secrets are required.

## Caveats

- **Headlines and summaries only**: NYT RSS items carry the article summary, not full text. Images come from the feed's `media:content`/`media:thumbnail` elements; a few stories have none and render text-only.
- **Terms**: NYT allows RSS feeds for personal use in a news reader; commercial use needs written permission.
- **Update cadence**: the widget polls every 30 minutes; NYT feeds update through the day.

## Development

```sh
cd nyt-news
trmnlp serve   # preview at http://localhost:4567
trmnlp lint
trmnlp test
trmnlp build
```
