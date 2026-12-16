# KrushiSetu — Content Module (Blog and FAQs)

**Status:** built and tested (16 December 2026).
**Covers:** the blog (crop guides, market insights, farming tips, scheme updates) and the FAQs. Staff write them in the admin panel. Everyone, guests included, reads them on the website. The FAQs also answer questions on the help pages before a user sends a support ticket. This document explains the rules, the FAQ search, the API, the screens, and the code logic.
**Code:** backend app `backend/content/` (`models.py`, `search.py`, `serializers.py`, `views.py`, `urls.py`, `admin.py`, migration `0001_initial`). Staff URLs are in `adminpanel/urls.py`. Website: `lib/content.js`, `i18n/content.js`, `components/Markdown.jsx`, `components/FaqList.jsx`, `pages/content/BlogPage.jsx`, `pages/content/ArticlePage.jsx`, `pages/content/FaqPage.jsx`, plus `pages/help/HelpPage.jsx`, `pages/help/AskPage.jsx`, `Footer.jsx` and `App.jsx`. Admin panel: `admin/lib/content.js`, `admin/pages/content/ContentOverview.jsx`, `ContentList.jsx`, `ContentEditor.jsx`, `editorParts.jsx`.

---

## 1. Summary

Before this module, the admin **Content Management** pages kept blog posts and FAQs in the staff member's own browser. Nothing reached the website, and the website had no blog or FAQ page.

Now:

| Who | Can |
|---|---|
| **Anyone** (guests too) | read the blog at `/blog`, filter it by category, and open a post at `/blog/<slug>` |
| | read the FAQs at `/faq`, grouped by category, in English, Hindi or Marathi; search them; and answer "Was this helpful?" |
| **Farmer or buyer** | see **Common questions** on `/help` (their own category first) |
| | see **These answers may help** while typing a question on `/help/new` |
| **Staff** | write posts in Markdown with a cover image, as **Draft**, **Published** or **Scheduled** for a later day |
| | write FAQs with optional Hindi and Marathi versions, set their order, and hide or show them |
| | see views per post and helpful votes per FAQ, including a list of **FAQs Readers Found Unclear** |

Nothing has to be scheduled on the server. A scheduled post is a published post with a future date, and the website shows only posts whose date has come.

---

## 2. A post's status

The database stores two values, `draft` and `published`, plus a `publish_date`. The admin panel shows three:

| Shown | Stored | On the website |
|---|---|---|
| **Draft** | `draft` | never |
| **Scheduled** | `published`, date after today | from that date on |
| **Published** | `published`, date today or earlier | yes |

The rules when staff save (`ArticleWriteSerializer.validate`):

- **Scheduled** needs a date after today. Otherwise: `400 {"publishedAt": "Pick a date after today for a scheduled post."}`.
- **Published** with no date, or with a future date, means "now": the date becomes today. A post that already has a past date keeps it.
- **Draft** keeps any date it has, so unpublishing and publishing again keeps the first publish date.

`Article.live()` is the one query for "on the website": `status = published AND publish_date <= today`. The list, the post page and the related posts all use it, so a scheduled post appears on its day without any job running.

---

## 3. The data

**`Article`**

| Field | Notes |
|---|---|
| `title` (150), `excerpt` (200), `body` | the body is Markdown (up to `BODY_MAX` characters) |
| `slug` (unique) | the address `/blog/<slug>`; made from the title if empty (`free_slug`: `slugify`, `post` when the title has no Latin letters, then `-2`, `-3` … while taken) |
| `category` | `crop_guide`, `market`, `tips`, `government`, `platform` |
| `language` | `en`, `hi`, `mr`: the language the post is written in |
| `status`, `publish_date` | see section 2 |
| `cover` | an image in `media/content/`, resized like listing photos (longest side 1600 px) |
| `author` (80) | shown under the title; empty = none |
| `views` | readers counted once per day (section 4) |
| `updated_by`, `updated_by_name` | the staff member, and a copy of the name that survives deleting the account |

Index `article_live (status, -publish_date)` serves the website list. The default order is newest date first, then newest id.

**`Faq`**

| Field | Notes |
|---|---|
| `category` | `general`, `farmers`, `buyers`, `payments`, `account` |
| `question` (200), `answer` (3000) | English, required |
| `question_hi`, `answer_hi`, `question_mr`, `answer_mr` | optional translations. A translation counts only when **both** halves are filled in |
| `active` | hidden FAQs stay in the admin panel only |
| `position` | the order inside its category (lower first) |
| `helpful_yes`, `helpful_no` | votes |

`Faq.in_order()` sorts by the category's place in the list above (not alphabetically, which would put "buyers" before "general"), then `position`, then id. It uses a `CASE WHEN` expression in SQL. `Faq.texts()` returns `{language: (question, answer)}` with only the complete translations.

---

## 4. Reading a post and counting views

`GET /api/content/articles/<slug>/` finds the post with `Article.live()`. A draft, a scheduled post or a wrong address all give `404`, so a reader cannot see a post early by guessing its address.

A view is counted **once per reader per post per day**:

1. The reader is `u<id>` when signed in, otherwise the IP address.
2. `cache.add('article-view:<post>:<reader>', 1, 24 h)` writes the key **only if it is not there** and says whether it wrote it. Redis does this in one step, so two requests at once cannot both count.
3. Only when it wrote the key: `UPDATE … SET views = views + 1` (an `F()` expression, so two readers at once both count).

The answer also carries `related`: up to 3 other live posts from the same category, newest first.

---

## 5. FAQ search — `content/search.py`

Used by `/faq` (the search box), `/help/new` (suggestions while typing) and `GET /api/content/faqs/?q=`. The FAQ list is small (tens to a few hundred), so it is ranked in Python, with no search engine.

1. **Words.** The query and every FAQ text are lowercased and split into words with `[^\W_]+`, which works for Latin and Devanagari letters alike. Common words in English, Hindi and Marathi ("how", "my", "कैसे", "माझा") are dropped.
2. **Matching.** Two words match when they are equal, or when one starts with the other and the shorter one has at least 4 letters (`PREFIX_MIN`). So "listing" matches "listings" and "boost" matches "boosted", but "in" does not match "insurance".
3. **Points.** Each query word earns 3 points (`QUESTION_WEIGHT`) if it is in the question, else 1 point (`ANSWER_WEIGHT`) if it is only in the answer.
4. **Score** = points ÷ (3 × number of query words), between 0 and 1. A query whose every word is in the question scores 1.
5. **Languages.** Every complete language version of an FAQ is scored, and the best one counts. A Hindi question finds the Hindi translation, and an English question still finds an FAQ that has a Hindi version.
6. **Result.** FAQs scoring at least 0.25 (`MIN_SCORE`), best first. Ties go to category order, then position. At most 5 are returned, each with its `score`.

Example: "how do I boost my listing" → words {boost, listing}. "How do I boost my listing?" has both in its question: (3 + 3) ÷ 6 = **1.0**. "How do credits work for boosting?" has "boost…" in the question and nothing for "listing": 3 ÷ 6 = **0.5**. "What is KrushiSetu?" scores 0 and is left out.

On the website, `useFaqs()` waits 300 ms after the last key press and needs at least 4 characters. It ignores answers that arrive after the text has changed again.

---

## 6. "Was this helpful?"

Each opened FAQ answer ends with **Yes / No**. `POST /api/content/faqs/<id>/vote/ {helpful}` adds one with `F()`. A hidden FAQ gives `404`. The endpoint is open to guests and limited to 30 votes an hour per reader (`faq_vote` throttle). The browser remembers what it voted (`localStorage krushisetu.faqVotes`), so each FAQ asks once per browser and then says "Thank you for telling us."

In the admin panel, the FAQ list shows **Helpful %** (yes ÷ all votes). The overview lists **FAQs Readers Found Unclear**: at least 3 votes and at least as many "No" as "Yes". Those are the answers to rewrite first.

---

## 7. Staff writing

**Posts.** The editor has a Markdown box with a toolbar and a **Preview** tab. The side panel holds status, publish date, category, language, author and the cover. The address is filled in from the title until staff edit it themselves. It must be small letters, numbers and dashes (`slugify(slug) == slug`) and unused (`400 Another post already uses this address.`). A preview shows the card as it appears in the blog list and the full post.

**Cover image.** The browser shrinks the chosen picture first (`compressPhoto`, 1600 px, WebP quality 0.85, or JPEG in browsers that can't write WebP). After the post is saved, the picture goes to `POST /api/admin/content/articles/<id>/cover/` as `multipart image`. The server checks and resizes it again and converts it to WebP (`process_photo`, the same code as listing photos), saves the new file, and then deletes the old one. Removing the cover calls `DELETE` on the same address, and deleting a post deletes its file too.

**FAQs.** Question, answer, Hindi and Marathi versions, status, category and order. A translation with only one half filled in is refused on the field that is missing (`400 Write both the question and the answer in this language, or neither.`). Readers of a language with no translation see the English text.

**Saving.** All saves are partial-friendly: `PATCH` changes only the fields sent (for example `{status: "draft"}` to unpublish). Rules that need other fields read them from the saved record. Each save records who changed it and when.

---

## 8. API

Public (no sign-in needed):

| Endpoint | What |
|---|---|
| `GET /api/content/articles/?category=&language=&page=` | live posts, newest first, 12 a page: `{id, slug, title, excerpt, category, language, cover, author, publishDate, readMinutes}` |
| `GET /api/content/articles/<slug>/` | one live post: the same plus `body` and `related` (3 cards). Counts a view. Otherwise `404` |
| `GET /api/content/faqs/?category=` | active FAQs in order: `{id, category, text: {en: {question, answer}, hi?: …, mr?: …}}` |
| `GET /api/content/faqs/?q=` | up to 5 best matches, each with `score` |
| `POST /api/content/faqs/<id>/vote/` | `{helpful: true\|false}` → `{ok: true}`; 30 an hour |

`readMinutes` = words in the body ÷ 200, rounded up (at least 1).

Staff (`/api/admin/…`, other users get `403`):

| Endpoint | What |
|---|---|
| `GET / POST /api/admin/content/articles/` | every post, last changed first / write one: `{title, slug?, excerpt?, content, category, language?, status, publishedAt?, author?}` → 201 |
| `GET / PATCH / DELETE /api/admin/content/articles/<id>/` | one post; `status` comes back as `draft`, `scheduled` or `published` |
| `POST / DELETE /api/admin/content/articles/<id>/cover/` | set the cover (`multipart image`) / remove it |
| `GET / POST /api/admin/content/faqs/` | every FAQ in order (hidden ones too), with `helpfulYes`, `helpfulNo` / add one |
| `GET / PATCH / DELETE /api/admin/content/faqs/<id>/` | one FAQ: `{category, question, answer, questionHi, answerHi, questionMr, answerMr, status: active\|inactive, position}` |

---

## 9. Frontend

### 9.1 Website

- **`/blog`** (`BlogPage.jsx`): title, category chips, a grid of post cards (cover or a plain placeholder, category, a language badge when the post is written in a different language from the reader's, title, summary, date, reading time), and **Show more**. An empty category shows "No posts here yet".
- **`/blog/:slug`** (`ArticlePage.jsx`): back link, category, title, author · date · reading time, cover, summary, the body, and **More to read**. It sets the browser tab title. An unknown, draft or scheduled post shows "This post was not found."
- **`/faq`** (`FaqPage.jsx`): a search box (kept in `?q=`), category chips (`?category=`), then the questions grouped by category as an accordion. A search shows the best matches instead, with the first one opened. At the bottom, **Still need help?** leads to `/help/new`, or for guests to login and then back to `/help/new`.
- **`/help`**: **Common questions** shows up to 5 FAQs, the reader's own category first (farmers or buyers), and a link to all questions. It is hidden when there are none.
- **`/help/new`**: once the subject or message has enough text, **These answers may help** shows up to 3 matching FAQs above the Send button. The search uses the subject plus the first 150 characters of the message.
- **Footer** (home page): the contact column is now "Help & Contact", with **FAQs** and **Blog** links.
- **`components/Markdown.jsx`** turns Markdown into React elements, never raw HTML. It supports headings, paragraphs, lists, bold, italics and links. Links are kept only for `http(s)://` and same-site `/` addresses, so `javascript:` and similar become plain text. Outside links open in a new tab with `rel="noopener noreferrer"`. An address may contain one pair of brackets, as in `…/wiki/Onion_(vegetable)`. The admin preview uses the same component, so staff see exactly what readers will see.
- All texts are in English, Hindi and Marathi (`i18n/content.js`).

### 9.2 Admin panel

- **Overview** (`ContentOverview.jsx`): Blog Posts, Drafts & Scheduled, Blog Views and Active FAQs cards; Recently Updated; Most Read Posts; FAQs Readers Found Unclear; Quick Actions; FAQs by Category.
- **Blogs** list: cover thumbnail, title with the author under it, category, language, views, publish date, status, updated. Filters are status, category and language. Each row's menu has Edit, View on Website (live posts), Publish or Unpublish, and Delete. There are bulk publish, unpublish and delete actions, plus a CSV export.
- **FAQs** list: question, category, languages (EN · HI · MR), order, helpful %, status, updated.
- **Editor** (`ContentEditor.jsx`): field errors from the server appear under the field they belong to. The editor also shows **View on Website** for live posts, who changed the item last, and its views or votes.
- Content is no longer marked "local data". The old browser-store `blogs` and `faqs` collections were removed.

---

## 10. Data structures, algorithms and cost

| Part | Technique | Cost |
|---|---|---|
| Website list | `live()` filter on the `article_live` index; page of 12 | 1 query + 1 count |
| Post page | slug lookup (unique index) + related (same category, limit 3) | 2–3 queries |
| View count | `cache.add` (Redis set-if-absent with a 24 h expiry) as a per-reader-per-day **set**; then an atomic `F() + 1` | 1 Redis call, at most 1 update |
| Scheduling | a date comparison in the query: no job, no state change on the day | — |
| FAQ order | SQL `CASE WHEN` rank of the category, then position | 1 query |
| FAQ search | word **sets** per text, prefix matching, weighted score, best language version, sort | O(F × L × Q × W) for F FAQs, L languages, Q query words and W words per text. A few thousand comparisons for 300 FAQs, under a millisecond |
| Votes | atomic `F() + 1`; a scoped rate limit per reader | 1 update |
| Slugs | `slugify`, then `-2`, `-3` … until free | 1 query per try |
| Markdown | a line-by-line parser to React elements; links checked against an allow-list | linear in the text |

---

## 11. Edge cases

| Case | What happens |
|---|---|
| Someone opens a scheduled post's address early | `404` until the date |
| "Scheduled" with today or a past date | `400` on `publishedAt` |
| "Published" with a future date | published today (use Scheduled for later) |
| Two posts with the same title | the second gets `-2` |
| A title with no Latin letters (all Hindi) | the address becomes `post`, `post-2`, … unless staff type one |
| A slug with capitals or spaces | `400` asking for small letters, numbers and dashes |
| Unpublishing | `PATCH {status: "draft"}`: the post leaves the website at once and keeps its views and date |
| A reader reloads a post | counted once a day |
| A Hindi question without the Hindi answer | `400` on the missing half |
| A Hindi reader and an FAQ with no Hindi version | the English text is shown |
| Search with only common words ("how do I") | no results, no error |
| A vote for a hidden FAQ | `404` |
| A `javascript:` link in a post | shown as plain text |
| A cover that is not an image, or is too large | `400` with the same messages as listing photos |
| Replacing a cover | the new file is saved before the old one is deleted |
| The staff author's account is deleted | the post keeps the copied name |

---

## 12. Tests

`backend/content/tests/test_content.py`: **10 tests**, all passing. They use a temporary media folder and an in-memory cache.

1. Only live posts are public (no drafts, no scheduled), newest first, with category and language filters.
2. A post counts one view per reader per day and shows related posts from its category.
3. Staff write posts: free slugs (`-2`), slug rules, scheduled needs a future date, published with a future date becomes today.
4. `PATCH` unpublishes and publishes again, keeping the other fields.
5. The cover is resized to 1600 px, replaced (old file deleted) and removed with the post.
6. Only staff can write: guests 401, farmers 403.
7. Public FAQs: active only, in category order then position, with only complete translations.
8. A translation needs both halves; `PATCH` of one field works.
9. Search ranks the right FAQ first for English and Hindi questions ("listings" finds "listing"), ignores common words, leaves out weak matches, and gives a full match the score 1.0.
10. Votes count yes and no; a hidden FAQ gives 404.

Full backend suite: **240 tests**. The only failures are the 4 known ones in `adminpanel/tests/test_admin_api.py` (2) and `listings/tests/test_impressions.py` (2), which have nothing to do with this module. `manage.py check` and `makemigrations --check` are clean. Frontend: `oxlint` clean, `vite build` OK.

**Browser check** (production build on a temporary server, a temporary staff account and farmer, all removed afterwards): **43/43 checks passed**, with no page errors.

- **Admin FAQ:** written in the editor; half a Hindi translation is refused; the list shows EN · HI.
- **Admin blog post:** written with Markdown and a cover; the address is made from the title; scheduled, draft and Marathi posts are added too; a past scheduled date is refused.
- **Guest blog:** `/blog` shows only the two live posts, with the Marathi badge; an empty category shows its empty state.
- **Guest post page:** bold text, lists and links render; the outside link opens a new tab; the `javascript:` link is plain text; a link address with brackets stays whole; the cover loads; the tab title is set; related posts show; a reload still counts 1 view; the scheduled post is not found.
- **Guest FAQ:** grouped in category order with the hidden FAQ left out; a search puts the right FAQ first and opens it; a vote is counted and remembered after reload; a search with no match says so; the login link shows; a Hindi reader sees Hindi where it exists.
- **Farmer:** sees the farmer FAQ first on `/help`; a phone-number question on `/help/new` suggests the account FAQ.
- **Footer and phones:** the footer has FAQs and Blog links; 360 px pages have no sideways scroll.
- **Admin, last steps:** the overview lists the post under Most Read; unpublishing takes it off the site (404); deleting asks for confirmation and removes it.

---

## 13. Limits and next steps

- **One language per post.** A post is written in one language, with a badge for readers of other languages. Linked translations of one post would need a "translation of" field.
- **Markdown subset.** There are no tables, images inside the text or embedded videos yet. The cover is the only picture.
- **No comments or likes on posts.** FAQs have votes. Posts have views only.
- **Views are per day, by IP for guests.** People behind one shared network count as one guest a day. That is fine for "most read" and not meant as exact traffic figures. The Analytics module can add proper page analytics.
- **Search is word-based.** It finds "boosting" from "boost", but not synonyms ("promote" for "boost"). Adding a few synonyms per FAQ would be the next step if the unclear list shows a need.
- **Sharing previews** (Open Graph tags for WhatsApp links to a post) need server-side page titles, which comes with deployment.

---

## 14. Source — `backend/content/search.py`

```python
"""FAQ search: "these answers may help" while a user types a question (docs/Content-Module.md).

The FAQ list is small (tens to a few hundred), so it is ranked in Python:

1. The query and every FAQ text are split into words (any script: English, Hindi, Marathi),
   lowercased, and common words ("how", "my", "कैसे", "माझा") are dropped.
2. Each query word scores QUESTION_WEIGHT if it is in the question, else ANSWER_WEIGHT if it is
   in the answer. Words match when equal, or when one starts with the other and the shorter has
   at least PREFIX_MIN letters ("listing" ~ "listings", "boost" ~ "boosted").
3. Every language version of the FAQ is scored and the best one counts, so a Hindi question
   finds the Hindi translation.
4. score = points / (QUESTION_WEIGHT x query words), between 0 and 1. FAQs at MIN_SCORE or more
   are returned best first (ties: category order, then position).
"""
import re

QUESTION_WEIGHT = 3
ANSWER_WEIGHT = 1
PREFIX_MIN = 4
MIN_SCORE = 0.25

WORD = re.compile(r'[^\W_]+', re.UNICODE)
STOP = set(...)  # common English, Hindi and Marathi words (see the file)


def words(text):
    """Distinct meaningful words of a text, lowercased."""
    return {w for w in WORD.findall(text.lower()) if w not in STOP and (len(w) >= 2 or not w.isascii())}


def same(a, b):
    if a == b:
        return True
    short, long_ = (a, b) if len(a) <= len(b) else (b, a)
    return len(short) >= PREFIX_MIN and long_.startswith(short)


def hits(word, bag):
    return word in bag or any(same(word, other) for other in bag)


def score(query_words, question, answer):
    q_words, a_words = words(question), words(answer)
    points = 0
    for w in query_words:
        if hits(w, q_words):
            points += QUESTION_WEIGHT
        elif hits(w, a_words):
            points += ANSWER_WEIGHT
    return points / (QUESTION_WEIGHT * len(query_words))


def rank(query, faqs, limit=5):
    """The FAQs that answer `query`, best first: [(faq, score)]."""
    query_words = words(query)
    if not query_words:
        return []
    order = {code: i for i, code in enumerate(type(faqs[0]).Category.values)} if faqs else {}
    scored = []
    for faq in faqs:
        best = max(score(query_words, q, a) for q, a in faq.texts().values())
        if best >= MIN_SCORE:
            scored.append((faq, round(best, 3)))
    scored.sort(key=lambda pair: (-pair[1], order.get(pair[0].category, 99), pair[0].position, pair[0].pk))
    return scored[:limit]
```

### The publish rule — `ArticleWriteSerializer.validate()`

```python
def validate(self, data):
    article = self.instance
    today = timezone.localdate()
    day = data.get('publishedAt', article.publish_date if article else None)
    status = data.get('status', article.shown_status if article else 'draft')
    if status == 'scheduled':
        if not day or day <= today:
            raise serializers.ValidationError({'publishedAt': 'Pick a date after today for a scheduled post.'})
        status = Article.Status.PUBLISHED
    elif status == 'published' and (not day or day > today):
        day = today  # "Publish" means now
    data['status'], data['publishedAt'] = status, day
    slug = data.get('slug')
    if slug and Article.objects.filter(slug=slug).exclude(pk=article.pk if article else None).exists():
        raise serializers.ValidationError({'slug': 'Another post already uses this address.'})
    return data
```

### Counting a view — `ArticleDetailView.get()`

```python
post = get_object_or_404(Article.live(), slug=slug)
if cache.add(f'article-view:{post.pk}:{viewer(request)}', 1, VIEW_SECONDS):   # set-if-absent, 24 h
    Article.objects.filter(pk=post.pk).update(views=F('views') + 1)          # atomic in SQL
related = Article.live().filter(category=post.category).exclude(pk=post.pk)[:RELATED]
```
