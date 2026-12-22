# နေ့စဉ်သတင်း (Daily News MM)

မြန်မာ၊ နိုင်ငံတကာ၊ နည်းပညာ၊ ကွန်ပျူတာ၊ AI သတင်းများကို မြန်မာလို အကျဉ်းချုပ်ဖြင့် နေ့တိုင်း မနက် update လုပ်ပေးသော website ဖြစ်သည်။

Burmese daily news summary — Myanmar, world, tech, computer and AI news, updated every morning. Previous editions are in `archive/`.

## Structure (UI v1)

- `index.html`, `assets/styles.css`, `assets/app.js` — UI design (do not regenerate daily)
- `data/latest.json` — today's news data
- `data/archive-index.json` + `archive/YYYY-MM-DD.json` — past editions
- `archive/YYYY-MM-DD.html` — preserved historical HTML editions
- `tools/build_data.py YYYY-MM-DD` — convert the day's brief markdown to JSON data only
