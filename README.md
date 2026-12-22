# နေ့စဉ်သတင်း (Daily News MM)

မြန်မာ၊ နိုင်ငံတကာ၊ နည်းပညာ၊ ကွန်ပျူတာ၊ AI သတင်းများကို မြန်မာလို အကျဉ်းချုပ်ဖြင့် နေ့တိုင်း မနက် update လုပ်ပေးသော website ဖြစ်သည်။

Burmese daily news summary — Myanmar, world, tech, computer and AI news, updated every morning. Previous editions are in `archive/`.

## Structure (UI v1)

- `index.html`, `assets/styles.css`, `assets/app.js` — UI design (do not regenerate daily)
- `data/latest.json` — today's news data
- `data/archive-index.json` + `archive/YYYY-MM-DD.json` — past editions
- `archive/YYYY-MM-DD.html` — preserved historical HTML editions
- `tools/build_data.py YYYY-MM-DD` — convert the day's brief markdown to JSON data only

## Story schema (V1.1)

Each article may optionally carry `"featured": true` and
`"image": {"url": "https://…", "credit": "source name"}`. Images render only
for featured/breaking stories (cards), the lead hero, and the article reader;
they lazy-load and remove themselves on error. Only add image URLs verified to
load from the story's own source (e.g. a YouTube thumbnail
`https://i.ytimg.com/vi/<id>/hqdefault.jpg`); never invent or guess URLs.
In a brief markdown, put `![credit](image-url)` on its own line under a story
and `tools/build_data.py` will emit the fields. Max ~3 featured images/day.
