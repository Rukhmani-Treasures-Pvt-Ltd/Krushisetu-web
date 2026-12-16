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
STOP = set(
    # English
    'a an and are as at be but by can do does did for from get got has have how i if in into is it its me my no not '
    'of on or our so than that the their them then there this to too was we what when where which who why will with '
    'you your yours am been being cannot could should would please help hi hello'.split()
    # Hindi
    + 'है हैं था थे का की के को में से पर और या मेरा मेरी मेरे क्या कैसे क्यों कब नहीं हो रहा रही रहे भी तो यह वह एक'.split()
    # Marathi
    + 'आहे आहेत होते का की चा ची चे ला ना ने मध्ये आणि किंवा माझा माझी माझे काय कसे कशी का नाही हे ते एक पण'.split()
)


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
