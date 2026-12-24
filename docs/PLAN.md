# Theravada Buddhist chat app: analysis and plan

Status: draft for your review · 20 December 2026

> **On hold since 24 December 2026.** The current direction is an offline app without AI chat. See [OFFLINE-APP-STUDY.md](OFFLINE-APP-STUDY.md). This document is kept for the day AI answers are added.
Nothing has been built yet. This document is the analysis and the plan; building starts after you approve it.

---

## 1. Summary

**What we build.** An Expo (React Native) app for Android and iOS. A person asks a Dhamma question in English, Sinhala, Singlish or Pali. The app answers from the Tipitaka, shows which sutta each statement comes from, and lets the person open that passage in Pali and Sinhala with one tap.

**How it works.** Three parts:

1. A **knowledge base** on a server: the full text of the sources, a vector index (search by meaning) and a keyword index (search by exact Pali words and sutta names).
2. A small **chat API**: it understands the question, finds the best passages, and asks Claude to answer only from those passages, with citations.
3. The **mobile app**: chat screen with streaming answers, a sutta reader, search, bookmarks and settings.

**The findings that shape this plan.**

| # | Finding | What it means |
|---|---|---|
| 1 | tipitaka.lk publishes the whole Tripitaka as clean JSON files on GitHub, with every Pali paragraph paired to its Sinhala paragraph. | No scraping needed. Ingestion is straightforward and repeatable. |
| 2 | tipitaka.lk's licence is CC BY-ND 4.0 with extra conditions: no modifications, keep the text in sync, give attribution. | We must store and show the text exactly as published, sync regularly, and show credit. AI-made translations of their text are a grey area, so we should ask them. |
| 3 | tripitaka.online is the Mahamevnawa translation. It is copyrighted, and Mahamevnawa's published terms ask for private use only. | We need written permission before putting it in the knowledge base. The plan works without it and can add it later. |
| 4 | Neither source has English. In both, Pali is written in Sinhala script. | English questions need cross-language search, which benchmarks show works well for Sinhala. English answers will be AI explanations of the Pali and Sinhala passages, clearly labelled. Pali typed in English letters needs script conversion. |
| 5 | The corpus is small for a vector database: about 16,000 search chunks for the Sutta Pitaka in one translation, and about 100,000 for everything in every translation. | Building the knowledge base costs well under US$100 once. Hosting is free while prototyping and about US$25–50 a month in production. The real running cost is the AI answer for each question. |
| 6 | Singlish has no standard spelling and no embedding model is trained for it. | We convert Singlish to Sinhala before searching. The tipitaka.lk authors publish an open library that helps. |
| 7 | This is a religious app. A wrong or invented quote is worse than no answer. | Answers must come only from retrieved passages, quotes must be checked word for word, and a knowledgeable person must review test answers before release. |
| 8 | A similar app already exists (ePitaka), and some senior monks publicly oppose AI Dhamma chatbots. | Present the app as a study aid that leads to the suttas. Involve monastics early. Respect what source owners ask. |

---

## 2. The two sources

### 2.1 tipitaka.lk

- **What it is.** The Buddha Jayanti Tripitaka (BJT): Pali text and the official Sinhala translation, plus the Atthakatha (commentaries). Proofread by the Path Nirvana team. The project is active (last update 16 December 2026).
- **Where the data is.** GitHub repository `pathnirvana/tipitaka.lk`, folder `public/static/text/`. 285 JSON files, 340 MB.
- **Format.** Each file has pages. Each page has `pali.entries[]` and `sinh.entries[]`. Entry number *n* in Pali matches entry number *n* in Sinhala (with one exception in the Abhidhamma, noted under the table). Each entry has a `type` (heading, paragraph, gatha, centered, unindented) and headings have a `level`. Footnotes are stored per page. The text carries light markup, for example `**name**` around names, which the pipeline must read the same way the site does.
- **Deep links.** Every sutta has a key such as `dn-1-1`, and every paragraph can be linked: `https://tipitaka.lk/<key>/<page>-<entry>/<pali|sinh>`. We can use these for "open in source" links.

Measured size (I downloaded the text folder and counted):

| Part | Files | Paragraph pairs | Pali characters | Sinhala characters |
|---|---:|---:|---:|---:|
| Sutta Pitaka: Digha Nikaya | 11 | 4,733 | 1.3 M | 1.7 M |
| Sutta Pitaka: Majjhima Nikaya | 15 | 5,828 | 1.9 M | 2.4 M |
| Sutta Pitaka: Samyutta Nikaya | 23 | 10,068 | 2.2 M | 2.6 M |
| Sutta Pitaka: Anguttara Nikaya | 28 | 12,484 | 2.4 M | 2.9 M |
| Sutta Pitaka: Khuddaka Nikaya | 51 | 33,531 | 4.6 M | 6.4 M |
| Vinaya Pitaka | 24 | 15,337 | 3.3 M | 4.0 M |
| Abhidhamma Pitaka | 38 | 38,888 (Pali) / 30,986 (Sinhala) | 6.4 M | 4.3 M |
| Atthakatha (commentary) | 93 | 80,124 | 26.4 M | 30.6 M |
| Other (Visuddhimagga) | 2 | 3,903 | 1.1 M | 1.4 M |
| **Total** | **285** | **about 205,000 Pali / 197,000 Sinhala** | **49.5 M** | **56.2 M** |

A typical Sinhala paragraph is short: half are under 163 characters, 90% are under 700.

In the Abhidhamma, about 7,900 Pali paragraphs have no BJT Sinhala paragraph. The simple Sinhala translation described next does cover them.

**A second Sinhala translation in the same repository.** The folder `public/static/text-apz/` holds a simpler, more modern Sinhala translation (based on A. P. de Zoysa, used by pitaka.lk). It covers the Sutta, Vinaya and Abhidhamma Pitakas, but not the commentary: 190 files, about 113,000 body paragraphs, 27 M characters, aligned paragraph by paragraph to the BJT text. It has its own wording for almost every paragraph and often adds a short explanation in brackets. It is covered by the same licence. Simple modern Sinhala is easier for lay readers and is likely to search better than the formal BJT Sinhala; Phase 2 tests this. We should also ask the maintainers how the Vinaya and Abhidhamma parts were produced and whether they are final, because their own design notes describe those parts as still to come.

**Useful extras from the same authors.**

- `@pnfo/singlish-search` (npm, MIT licence): gives the likely Sinhala spellings for a Singlish word, ranked by a model built from the tipitaka.lk text. Example: `nirvana` → නිර්වාණ, නිර්වාන.
- `@pnfo/pali-converter` (npm): converts Pali between Sinhala script, Roman script and 20 other scripts. Its licence is stated differently on npm (ISC) and GitHub (GPL-3.0). We use it only in the pipeline and on the server, not inside the app, or we write our own small converter and test it against this one.
- The repository also has links between each sutta and its commentary, and lists of people and places. These are useful later, not for the first version.

### 2.2 tripitaka.online

- **What it is.** The Sutta Pitaka in Pali with the Sinhala translation by Most Ven. Kiribathgoda Gnanananda Thero, published by Mahamevnawa Buddhist Monastery. Sutta Pitaka only (no Vinaya, Abhidhamma or commentary).
- **Size.** Its tree lists 3,943 suttas: Digha 34, Majjhima 152, Samyutta 1,805, Anguttara 1,170, Khuddaka 782. The sitemap lists 4,157 pages.
- **Format.** A Next.js website. The text is not in the HTML page. The site loads it from its own JSON endpoints (`/api/tree`, `/api/sutta/{id}`). A sutta is a list of items, each marked `pali-text`, `sinhala-text` or `sutta-title`, with a Pali paragraph followed by its Sinhala paragraph.
- **Rights.** The footer says "© 1999 – 2026 Mahamevnawa Buddhist Monastery". I found no licence or reuse terms on the site. The `robots.txt` allows crawling, but that is not permission to reuse the text. The printed books are sold by Mahamegha.

### 2.3 Differences that matter for the build

| | tipitaka.lk (BJT) | tipitaka.lk (simple Sinhala) | tripitaka.online |
|---|---|---|---|
| Coverage | Whole canon + commentary | Whole canon, no commentary | Sutta Pitaka |
| Sinhala style | Formal, older literary | Simpler, modern | Everyday spoken style |
| Pali spelling | BJT standard, e.g. `එවං මෙ සුතං` | (no Pali) | Reading style, e.g. `ඒවං මේ සුතං`, with hidden zero-width characters |
| Sutta IDs | `dn-1-1` + page and entry | Same as BJT | Numeric id, plus `dn1_1` |
| How to get it | Git repository | Git repository | Website endpoints only |
| Licence | CC BY-ND 4.0 + conditions | Same | Copyright, no licence published |

Two consequences:

- The same Pali sentence is spelled differently in the two sources. For search we need one normalised form. For display we always show the source's own spelling.
- The two sources number suttas differently, especially in Samyutta, Anguttara and Khuddaka. We need one shared reference per sutta (for example `DN 1`, `MN 10`, `SN 12.2`) so that the app can say "this is the same sutta in two translations". Expect some manual mapping work here.

### 2.4 Licence and permission: do this first

This is a planning summary, not legal advice.

**tipitaka.lk: CC BY-ND 4.0 plus three conditions** (no modifications, keep in sync, credit tipitaka.lk / pitaka.lk). The licence lets us "reproduce and Share the Licensed Material, in whole or in part" but only "produce and reproduce, but not Share, Adapted Material".

| What we want to do | Status |
|---|---|
| Store the text in a database, split it into passages, build search indexes | Allowed. Creative Commons says format changes are not adaptations. |
| Show passages unchanged, with credit and a link | Allowed. Credit is required. |
| Keep our copy up to date with their corrections | Required by their conditions. |
| Fix errors in the text ourselves | Not allowed. Report errors to them. |
| Show an AI-made English translation or close paraphrase of their Sinhala translation | Risky. A translation is an "adaptation", and this licence does not allow sharing adaptations. |
| Show an AI explanation in its own words that cites and links the passage | Grey area. Creative Commons has published nothing specific on this. Ask the owners. |

**tripitaka.online: no licence.** The site itself has no terms page. The parent site, mahamevnawa.lk, has Terms of Use that say the copyright belongs to Mahamevnawa, and ask visitors to use the content "only for your private use" and "not to upload the contents of this website". So we do not ingest it without written permission.

**The Tripitaka as national heritage in Sri Lanka.** In 2019 the government declared the Tripitaka a national heritage and appointed a Tripitaka Conservation Board. Reports say reprinting or editing the Tripitaka needs the Board's approval. I could not open the Gazette itself, and I could not confirm whether the later Tripitaka Conservation Act became law. Our app does not reprint or edit the text, but an app that explains the Tripitaka with AI is close enough to this subject that you should check the current position locally before a public release.

**Actions for week 1**

1. Write to tipitaka.lk (path.nirvana@gmail.com). Describe the app and ask four things: does verbatim display with credit and a weekly sync meet their conditions; are they comfortable with AI explanations that cite and link to their text; does that include explanations in English; and may we show their Pali in Roman script for readers who cannot read Sinhala script. Offer them a preview build.
2. Write to Mahamevnawa (info@tripitaka.online). Ask for written permission to include the translation, or at least to link to their pages. Ask whether they can supply the text directly, which is better than reading it from the website.
3. Until answers arrive, build with tipitaka.lk only and show its text verbatim. Each source sits behind its own adapter, so one can be added or removed without rebuilding the rest.
4. Put an "About and sources" page with full credit in the app from the first build.
5. Treat tipitaka.lk's answer as a condition for public release, not for building. The app has a **passages-only mode** from the start: it shows the found passages verbatim, with credit and links, and no AI explanation. If the owners object to AI explanations, or only to English ones, we can release in that mode for the affected language while we keep talking.

### 2.5 The English gap

Neither source has English text. The options:

| Option | Assessment |
|---|---|
| **A. No English text.** English answers are Claude's explanation of the Pali and Sinhala passages. Quotes are shown in Pali (Roman script on request) with their reference. The English is labelled as an AI explanation, not as a translation. | Works with your two sources only. Needs tipitaka.lk's agreement because of the "no derivatives" term (2.4). **Recommended for version 1.** |
| B. SuttaCentral (Bhikkhu Sujato's English translation, CC0) | Legally free. But the translator's licence statement says "please do not use this work in AI training datasets, for the development of any AI model or algorithm, or in any AI-derived technologies". I recommend we respect this and do not use it. |
| C. Thanissaro Bhikkhu's translations (dhammatalks.org, CC BY-NC 4.0) | Only for a non-commercial app, covers a selection of suttas, and we should ask first. Possible later. |
| D. Digital Pali Dictionary (CC BY-NC-SA 4.0) for word meanings | Non-commercial and share-alike. Possible later if the app stays free. |

The measured benchmarks in 5.6 show that searching Sinhala text with an English question works well, so option A is technically sound.

---

## 3. Approaches considered

**A. Server-side search-then-answer pipeline (recommended for version 1).**
The server rewrites the question, searches the knowledge base by meaning and by keyword, re-ranks the results, and gives the best 6–8 passages to Claude, which answers with citations. Predictable speed (first words in about 2–5 seconds), predictable cost, and each step can be measured and improved separately.

**B. Agent-style search.**
Claude is given a "search the Tipitaka" tool and decides itself what to search, possibly several times. Better for hard questions that compare several suttas. Slower and 2–4 times the cost per question, and harder to test. Good as a later "deep answer" mode built on the same knowledge base.

**C. Everything on the phone (offline).**
Text, vectors and an embedding model inside the app. No server cost and it works offline, but the download would be several hundred MB, there is no proven small on-device embedding model for Sinhala, and the answer still needs a large language model. Not practical for version 1. An offline *reader* (text only) is practical later.

**D. No retrieval: train or fine-tune a model on the Tipitaka.**
Rejected. A model answering from memory cannot show where an answer came from and will invent quotes. It would also raise the licence problem more sharply.

**My pick:** A for version 1, with the knowledge base designed so that B and an offline reader can be added without rebuilding it.

---

## 4. Architecture

```mermaid
flowchart TB
  subgraph Build["Build the knowledge base (runs on a schedule, not on the phone)"]
    S1["tipitaka.lk Git repository"] --> P["Ingestion pipeline: parse, normalise, chunk, embed"]
    S2["tripitaka.online (after permission)"] --> P
    S3["Other licensed sources (later)"] --> P
    P --> KB[("Knowledge base: text + vector index + keyword index")]
  end
  subgraph Ask["Answer a question (live)"]
    App["Expo app"] -->|question| API["Chat API"]
    API --> QU["1. Understand the question"]
    QU --> R["2. Search by meaning + keyword, then re-rank"]
    R <--> KB
    R --> G["3. Claude answers only from the passages"]
    G -->|streamed answer + citations| App
  end
```

| Part | Technology | Why |
|---|---|---|
| Mobile app | Expo, TypeScript, expo-router | Your requirement. One codebase for Android and iOS. |
| Chat API | TypeScript, official Anthropic SDK, streaming over SSE | Same language as the app. API keys stay on the server, never in the app. |
| Knowledge base | Postgres with pgvector (details in 5.8) | Text, metadata, vectors and keyword search in one database. |
| Ingestion pipeline | Python scripts, run by a scheduled job | Best libraries for text processing. Runs offline, so speed does not matter. |
| Answer model | Claude (model choice in section 10) | Strong in Sinhala and at staying within the given passages. Built-in citations. |
| Helper model | Claude Haiku 5.5 | Cheap and fast for language detection and query rewriting. |
| Embedding model | Chosen by a test in Phase 2 (5.6) | Sinhala search quality cannot be guessed. It must be measured. |

---

## 5. The vector knowledge base

This is the core of the project, so it has the most detail.

### 5.1 Principles

1. **The source text is never changed.** We store each paragraph exactly as published. Anything we compute (normalised forms, summaries, vectors) is stored separately and is used only for search. This protects accuracy and respects the licence.
2. **Search by meaning on the translation, search by keyword on the Pali.** No embedding model has been trained on Pali in Sinhala script. Models do understand Sinhala. So vectors come from the Sinhala translation, and Pali is found through an exact and fuzzy keyword index.
3. **Every chunk knows where it came from.** Source, translation, sutta, paragraph range and a deep link. An answer without a traceable source is not allowed.
4. **Rebuildable.** The whole knowledge base can be rebuilt from the sources with one command, and each build has a version.

### 5.2 Data model

| Table | What it holds | Key fields |
|---|---|---|
| `source` | One row per edition or translation | name, translator, licence, attribution text, URL, version (Git commit or fetch date) |
| `node` | The tree: pitaka → nikaya → vagga → sutta | source, parent, source key (`dn-1-1`), shared reference (`DN 1`), titles in Pali and Sinhala, order |
| `segment` | One source paragraph, verbatim | node, order, type, Pali text, translation text, page reference, deep link, content hash |
| `chunk` | A search unit made of consecutive segments | node, first and last segment, context header, normalised search text, Roman Pali text, vector, knowledge-base version |
| `node_summary` | One short summary per sutta, made by AI, used only for search | node, summary, topics, vector |
| `glossary` | Key Dhamma terms | Pali (Roman and Sinhala script), Sinhala, English |
| `chat_log`, `citation`, `feedback` | Quality log on the server, tied to an anonymous device id and not to a person | question, answer, cited segments, thumbs up/down, report reason |
| `kb_build` | Build history | version, source versions, embedding model, date |

### 5.3 Ingestion steps

1. **Fetch.** Clone tipitaka.lk at a fixed commit. (Other sources are added the same way, each behind its own small adapter.)
2. **Parse** into `node` and `segment` rows. Check that counts match the source: same number of files, pages and entries.
3. **Normalise for search only** (5.4).
4. **Map** each sutta to a shared reference (5.10).
5. **Chunk** (5.5).
6. **Enrich.** For each sutta, an AI-written one-paragraph summary and topic list, stored separately and marked as AI-made. Done once with the Batch API (half price).
7. **Embed** chunks and summaries (5.6).
8. **Index.** Vector index (HNSW) and keyword indexes.
9. **Validate.** Automatic checks, then the test question set (section 8).
10. **Publish** as a new knowledge-base version. The API switches to it only after validation passes.

### 5.4 Normalisation rules

| Rule | Reason |
|---|---|
| Unicode NFC everywhere | The same letter can be stored in more than one way. |
| For search keys, remove zero-width joiner and non-joiner characters | tripitaka.online uses them inside Pali words; tipitaka.lk does not. |
| For search keys, fold the two Pali spellings into one (`ඒ`→`එ`, `ඕ`→`ඔ` in Pali words) | So one query finds the passage in both sources. |
| Store Pali also as Roman with diacritics (`paṭiccasamuppāda`) and as plain ASCII (`paticcasamuppada`) | Users type Pali in English letters, usually without diacritics. |
| For search keys, remove the source's inline markup (`**…**`, footnote markers) | Markup must not affect search. On display it is rendered the way the source site renders it. |
| Display text goes through the same display rules as tipitaka.lk | Their raw files need joining rules applied to look right (for example `බ්රහ්ම` is shown as `බ්‍රහ්ම`). We reuse their rules so the text looks exactly as on their site. |

### 5.5 Chunking

- A chunk is a run of consecutive paragraphs from **one** sutta or section. It never crosses a heading.
- Target size: up to about 1,500 Sinhala characters (roughly 250–350 words). One paragraph of overlap with the next chunk.
- Verses (gatha) are never split, and keep their verse number.
- Most suttas in Samyutta, Anguttara and Khuddaka are short and become a single chunk.
- Each chunk gets a **context header** that is embedded with it, for example: `Sutta Pitaka › Majjhima Nikaya › Satipatthana Sutta (MN 10) › [one-line summary]`. Without this, a paragraph like "Monks, there are these four…" has no meaning on its own.
- When a chunk is found, the API gives Claude that chunk plus its neighbours (or the whole sutta if it is short), so the answer has enough context.

Measured chunk counts with these rules, for the BJT text:

| Part | Chunks |
|---|---:|
| Sutta Pitaka | about 16,000 |
| Vinaya Pitaka | about 3,400 |
| Abhidhamma Pitaka | about 5,900 |
| Commentary and Visuddhimagga | about 28,800 |
| **Total** | **about 54,000** |

The simple Sinhala translation adds about 28,000 chunks (whole canon). The Mahamevnawa translation, if permitted, adds roughly 15,000–20,000 (Sutta Pitaka). The complete knowledge base is therefore around 100,000 chunks.

### 5.6 Embedding model

**What public benchmarks say about Sinhala.** These are scores on the Sinhala part of the Belebele retrieval benchmark (nDCG@10, taken from the public MTEB results; 1.0 is perfect). The text searched is Sinhala. The three columns are the language of the question.

| Model | Sinhala question | English question | Romanized Sinhala question | Licence and price |
|---|---:|---:|---:|---|
| gemini-embedding-001 (Google) | 0.95 | 0.96 | 0.65 | API only. $0.15 per million tokens, $0.075 in batch. |
| Qwen3-Embedding-8B | 0.91 | 0.97 | 0.55 | Open (Apache-2.0). Self-host, or about $0.01 per million tokens hosted. |
| BGE-M3 | 0.91 | 0.88 | 0.15 | Open (MIT). Also produces keyword-style sparse vectors in the same pass. |
| Cohere embed-multilingual-v3 | 0.91 | 0.92 | 0.11 | API only. |
| multilingual-e5-large-instruct | 0.91 | 0.90 | 0.17 | Open (MIT). Input limit of 512 tokens. |
| OpenAI text-embedding-3-large | 0.29 | 0.19 | 0.06 | API only. Not usable for Sinhala. |

What this tells us:

- **English questions against Sinhala text work.** The best models score as high with English questions as with Sinhala ones.
- **Singlish does not work directly.** Every model drops sharply on romanized Sinhala. This confirms the design: convert Singlish to Sinhala script first, then search.
- **Do not use OpenAI embeddings for this project.**
- **Limits of this evidence.** The benchmark uses short modern passages, not scripture. Its romanized questions are cleaner than real Singlish. Newer models (gemini-embedding-2, Cohere embed v5, Voyage 4) have no published Sinhala scores. Two independent Sinhala research papers found BGE-M3 the best open model, and found that adding keyword search to it improved first-result accuracy by about 6 points.

**So we test on our own questions in Phase 2.** Three candidates: gemini-embedding-001, BGE-M3 (dense and sparse) and Qwen3-Embedding-8B. Each embeds the Sutta Pitaka, and we score them on the test question set (section 8) in all four question styles. The winner is the best Recall@8. If two are close, the one that is cheaper and simpler to run wins.

Other choices:

- **No model server of our own in version 1.** Every model used at question time must be available as a hosted API. BGE-M3 and Qwen3-Embedding-8B are tested through a hosted inference provider. BGE-M3 is tested with Postgres keyword search standing in for its sparse output. Open re-rankers and transliteration models are evaluated offline in Phase 2 and adopted only if they clearly beat the hosted options, because adopting one means running a small server.
- **Vector size:** 1,024 dimensions stored at half precision. All three candidates can produce this.
- **Input limit:** gemini-embedding-001 accepts 2,048 tokens. Our chunks are designed to stay under that, and the pipeline checks it.
- **Re-ranker:** no re-ranker has a published Sinhala benchmark. We test Cohere rerank-v3.5 (its language list includes Sinhala), Qwen3-Reranker (open) and Claude Haiku 5.5 used as a re-ranker. We keep a re-ranker only if it improves the test numbers.
- **Singlish conversion:** the helper model's rewrite plus `@pnfo/singlish-search` candidates. In Phase 2 we compare this with a dedicated open transliteration model (for example IndicXlit, MIT licence), because one benchmark found that trained transliteration models beat general AI models at this task.
- **Pali meaning-search (later, optional):** the Dharmamitra project publishes open embedding models trained on Pali in Roman script. In their paper, English-to-Pali search found the right passage first 86% of the time, against 53% for BGE-M3. They need a GPU server and have no hosted API, so version 1 uses keyword search for Pali and we revisit this later.

### 5.7 Keyword index

Used for Pali words, sutta names, verse lookups and exact phrases, where meaning-search is weak.

- Indexed fields: normalised Sinhala text, normalised Pali in Sinhala script, Roman Pali, ASCII Pali, and titles.
- Exact and prefix matching, plus fuzzy matching by character trigrams for spelling variants.
- Singlish words are expanded to candidate Sinhala spellings with `@pnfo/singlish-search` before the keyword search.
- A title index answers direct lookups such as "MN 10", "karaniya metta sutta" or "ධම්මපදය 5".

### 5.8 Database choice

| | Supabase (Postgres + pgvector) | Qdrant Cloud | Cloudflare Vectorize + D1 |
|---|---|---|---|
| Text, vectors, keyword search and chat history in one place | Yes | No. Vectors only; text lives elsewhere. | Split across two services |
| Hybrid search (meaning + keyword) | We write it in SQL | Built in | We write it |
| Sinhala keyword search | Postgres `simple` text search keeps Sinhala words whole (confirmed in the Postgres source code, still to be tested by us). PGroonga is also available. | We must supply our own sparse vectors | SQLite FTS5 with a custom tokenizer setting |
| Free tier | 500 MB. Pauses after a week without use. | 1 GB RAM cluster. Suspends after a week without use. | Too small for this |
| Paid | $25 a month (8 GB disk), plus a larger compute size if needed | About $16–26 a month, plus a separate API host | About $8 a month |
| Host for the streaming chat API | Edge Functions (400-second limit on paid plans, 2 seconds of CPU per request) | None | Workers (no time limit) |

**My pick: Supabase.**

1. One database. A citation is a simple join from chunk to paragraph to source. Nothing has to be kept in sync between two stores.
2. Our data is small. About 100,000 vectors at 1,024 dimensions and half precision is roughly 0.2 GB.
3. It includes anonymous sign-in and per-user access rules, which we need for daily limits now and for optional history sync later.
4. It is plain Postgres, so we can move to any other Postgres host later.

The Sutta Pitaka prototype fits the free tier. Production runs on the $25 plan. Choose the Mumbai or Singapore region, the closest to Sri Lanka.

The chat API starts on Supabase Edge Functions, written with a portable framework (Hono), so it can move to Cloudflare Workers or a Node server without a rewrite if the CPU limit becomes a problem.

**When to change this choice:** if hybrid search written in SQL does not reach the quality targets, move the search index to Qdrant. If the monthly cost must be as low as possible, Cloudflare is the cheapest.

### 5.9 Keeping in sync with the sources

The tipitaka.lk licence requires that corrections in their repository reach our copy. A weekly scheduled job will:

1. Pull the latest commit.
2. Compare content hashes to find changed paragraphs.
3. Update those segments, rebuild the affected chunks and re-embed only those.
4. Run validation and publish a new knowledge-base version.

We never edit the text ourselves. If we find an error, we report it to the source, as their licence asks.

### 5.10 One reference per sutta across sources

- The tipitaka.lk key (`dn-1-1`) is the master reference, because tipitaka.lk is the primary source and covers everything.
- Displayed labels use the familiar short forms where they are unambiguous (DN 1, MN 10, Dhp 223). In the Samyutta, Anguttara and most of the Khuddaka Nikaya, where editions number suttas differently, the label is the collection, the sutta's own name and its BJT number.
- Other sources are matched to the master automatically by comparing their Pali text, since every source carries the Pali. A person checks only the matches with low similarity. This avoids weeks of hand-mapping and does not depend on anyone else's numbering tables.

---

## 6. Answering a question

### 6.1 Steps

1. **Receive** the message, the conversation id and the user's language setting.
2. **Understand the question.** Fast code checks first (which script, is it a sutta reference). Then one call to the helper model, which returns structured data: the intent (Dhamma question, sutta lookup, greeting, off-topic, sensitive), the language and style, a stand-alone version of the question that includes context from earlier messages, a Sinhala version, an English version, and the key Pali terms.
3. **Search.** Three searches run together: vector search with the Sinhala and English versions; keyword search with the Pali terms and names; a direct lookup if a sutta was named. The results are merged by rank.
4. **Re-rank.** A re-ranking model scores the top 40 or so against the question and keeps the best 6–8 (kept only if the Phase 2 test shows it helps). No more than 2–3 chunks from one sutta. The same sutta in two translations counts as one result that carries both translations.
5. **Build the context.** Each passage is passed to Claude as a separate source with its title (`MN 10 Satipatthana Sutta — BJT Sinhala translation, tipitaka.lk`), its deep link, and the verbatim Pali and Sinhala text.
6. **Generate.** Claude streams the answer. The Claude API's citation feature ties each sentence of the answer to the exact source text it used.
7. **Check quotes before they are shown.** Explanation text streams straight through. A quoted block of scripture is held back until it is complete, then compared word for word with the stored passage, which takes a fraction of a second. If it matches, it is shown using the stored text. If it does not, the app shows a link to the passage instead and the failure is logged.
8. **Save** the question, the passages used, the answer and later the user's feedback, for quality review.

While this runs, the app shows short status lines ("Searching the Tipitaka…", "Reading 6 passages…") so the wait feels shorter.

**What is searched by default.** The Sutta Pitaka. Vinaya, Abhidhamma and commentary are searched when the question asks for them or when the user turns them on in Settings. Commentary passages are always labelled as commentary, never as the Buddha's words.

### 6.2 The four ways of asking

| The user writes | Example | How we detect it | What we search with |
|---|---|---|---|
| Sinhala | කර්මය ගැන බුදුරජාණන් වහන්සේ වදාළේ කුමක්ද? | Sinhala letters | The question as written, plus Pali key terms |
| English | What did the Buddha teach about anger? | Latin letters, English words | Cross-language vector search, plus a Sinhala rewrite and Pali key terms from the helper model |
| Singlish | budu hamuduruwo karma gena mokakda kiyanne | Latin letters, not English and not Pali | A Sinhala rewrite from the helper model, plus Singlish word candidates for keyword search |
| Pali | sabbe saṅkhārā aniccā / sabbe sankhara anicca / සබ්බෙ සඞ්ඛාරා අනිච්චා | Diacritics or Pali word list | Script conversion, then keyword search on Pali, plus vector search on the meaning |

**Answer language.** By default the answer mirrors the user: English question → English answer; Sinhala → Sinhala; Singlish → Singlish; Pali → the Pali passage with an explanation in the app's language. A setting lets the user fix the answer language.

### 6.3 Rules given to Claude

- Answer only from the passages provided. If they do not answer the question, say so plainly and suggest how to rephrase. Never fill gaps from general knowledge.
- Keep quoted scripture and explanation visibly separate. Quotes are verbatim and carry their reference. Explanations are marked as explanation.
- Follow the Theravada tradition of the sources. When the canon and the commentary differ, say which is which.
- Use respectful wording for the Buddha, the Dhamma and the Sangha, in the user's language.
- Do not claim to be a monk or a teacher. For personal guidance, suggest speaking with a qualified teacher.
- Stay on topic. Politely decline questions that are not about the Dhamma or the texts.

### 6.4 Claude API details that matter here

- Streaming responses, so words appear as they are written.
- Retrieved passages are sent as `search_result` blocks with citations enabled. The response then carries the exact cited text for each claim.
- Structured output for the helper call, so the app always receives valid data.
- The API can return `stop_reason: "refusal"`. The server must handle this and show a clear message instead of an empty answer.
- The system prompt stays fixed and comes first, so prompt caching can reduce cost.

---

## 7. The mobile app

### 7.1 Screens

| Screen | What it does |
|---|---|
| First-run notice | Explains that answers are AI-generated explanations, asks permission to send questions to the AI service, links to the privacy policy |
| Chat (home) | Ask, read the streamed answer, tap a citation to open the passage, thumbs up/down, report an answer |
| Passage reader | The cited passage highlighted inside its sutta. Switch between Pali, Sinhala, or both. Link to the original site. |
| Library | Browse pitaka → nikaya → sutta and read |
| Search | Find suttas by name or words, in Sinhala, Singlish or Roman Pali |
| History and bookmarks | Past conversations and saved passages, stored on the phone |
| Settings | Answer language, Pali script (Sinhala or Roman), text size, light/dark theme |
| About and sources | Credit to each source with its licence, the AI disclaimer, privacy policy, contact |

A text sketch of the chat screen:

```
┌──────────────────────────────────────┐
│  Dhamma chat                    ⚙    │
├──────────────────────────────────────┤
│                 කෝපය ගැන බුදුරජාණන්   │
│                 වහන්සේ වදාළේ කුමක්ද?  │
│                                      │
│  කෝධය දුරු කිරීම ගැන ...  [1]        │
│  ┌ "අක්කෝධේන ජිනේ කෝධං" ┐           │
│  └ ධම්මපදය 223           ┘  [2]      │
│                                      │
│  Sources                             │
│  [1] SN 11.4 · tipitaka.lk      ›    │
│  [2] Dhp 223 · tipitaka.lk      ›    │
│                         👍  👎  ⚑    │
├──────────────────────────────────────┤
│  Ask a question…                  ➤  │
└──────────────────────────────────────┘
AI-generated explanation. Check the cited suttas.
```

### 7.2 Technology

| Area | Choice | Note |
|---|---|---|
| Expo | SDK 58 (React Native 0.88), the latest stable release | SDK 59 is in beta and expected in early January. If it is stable when we start, we start on 59. The New Architecture is mandatory since SDK 55. |
| Navigation | expo-router | |
| Streaming answers | `expo/fetch`, wrapped in our own small transport module with an XHR fallback | Streamed fetch has open Android bugs: small Brotli-compressed streams arrive only at the end, and there is one report of crashes on long streams. Our server sends gzip, not Brotli. |
| Chat list | LegendList v3 or FlashList v2, with our own message components | Both are actively maintained. Our own components give full control over Sinhala text and citation chips. `react-native-gifted-chat` is in maintenance mode. |
| Formatted answers | `react-native-enriched-markdown` or `react-native-marked` | No per-word animation and no bold inside a word. On Android, a word split across two text spans loses its Sinhala letter joining. |
| Sinhala fonts | Noto Sans Sinhala and Noto Serif Sinhala, bundled with expo-font | Android already has these as system fonts. On iOS, every bundled font must be tested on a real device. |
| Cutting text | `unicode-segmenter` | The Hermes engine has no `Intl.Segmenter`. Cutting Sinhala text by character count breaks letters apart. |
| Data on the phone | expo-sqlite for history, bookmarks and cached suttas | Its full-text search needs a custom tokenizer setting to keep Sinhala words whole. |
| Server data in the app | TanStack Query | |
| Interface languages | Sinhala and English | |
| Builds and updates | EAS Build and EAS Update | |
| Crash reports | Sentry | |

The API key for Claude is never in the app. The app talks only to our API.

---

## 8. Quality: how we know it works

**A test question set, made before tuning anything.** About 160 questions with the sutta(s) that should be found:

- 35 each in English, Sinhala, Singlish and Pali (the same topics in all four, so languages can be compared).
- Types: core teachings (four noble truths, kamma, anatta, metta), sutta lookups by name and number, verse lookups, questions about people and places, follow-up questions that depend on the previous message.
- 20 "trap" questions: things that are not in the Tipitaka, popular sayings wrongly attributed to the Buddha, and off-topic requests. The correct result is "not found in the sources".

**What we measure.**

| Measure | Meaning | First target |
|---|---|---|
| Recall@8 | The right sutta is among the 8 passages given to Claude | 85% for Sinhala and English, 75% for Singlish and Pali |
| Faithfulness | Every statement in the answer is supported by the passages | 95% or more on human review |
| Invented quotes | Quotes that are not word for word in the sources | 0 (enforced by code) |
| Language match | The answer is in the language and script the user used | 98% |
| Correct "not found" | Trap questions get an honest "not found" | 90% |
| Speed | Time to first word | Under 5 seconds for most questions |

**Human review.** Automatic scores are not enough for Dhamma content. Before release, a knowledgeable reviewer (a monk or a lay scholar) reads a sample of at least 50 answers across the four languages. Their corrections go back into the prompt rules and the test set.

**After release.** Thumbs down and reports are reviewed weekly. Each confirmed problem becomes a new test question, so it cannot come back unnoticed.

---

## 9. Responsible use

### 9.1 Existing apps and what the community thinks

- **ePitaka** (Android, open source) is the closest existing app: a Tipitaka reader with AI chat, source citations and a downloadable Sinhala translation. It is small so far (1,000+ downloads).
- **NORBU** (Malaysia) is a Buddhist question-and-answer chatbot whose sources are approved by volunteer "Source Guardians".
- **BuddhaBot-Plus** (Kyoto University) was released to monks first, with monastic monitoring, before any wider release.
- I found no chatbot built first for Sinhala speakers. The search was not exhaustive.
- **Some respected monastics oppose AI for the Dhamma.** Bhikkhu Sujato of SuttaCentral has written that he rejects "Buddhist chatbots" and AI translations. Abhayagiri monastery asks that its archive not be used for AI ("In short: Please don't."). We should expect this criticism.

What we take from this:

- Present the app as a study aid that leads people to the suttas, not as a teacher.
- Always show the sources.
- Involve monastics before the public release, as BuddhaBot did.
- Respect what source owners ask, even where the law would allow more.

### 9.2 Rules inside the app

- Every answer is labelled as an AI-generated explanation. A first-run notice explains what the app is and is not.
- The assistant never presents itself as a monk or teacher, and suggests speaking with a qualified teacher for personal guidance.
- If someone is in distress or mentions self-harm, the assistant responds with care and shows a local help line first. It does not answer with doctrine alone.
- No medical, legal or financial advice. No ranking of Buddhist traditions, no politics, no criticism of other religions.
- A report button on every answer.
- Privacy: no account is needed. Each install gets an anonymous device id, used only for daily limits. The chat history the user sees is stored on the phone. The server keeps a log of questions, answers and passages under that anonymous id for 90 days, for quality review, and the user can delete it from Settings. The consent screen and the privacy policy name every service that receives the question: our server, Anthropic, and the embedding and re-ranking providers.

### 9.3 App store requirements

- **Apple.** Guideline 1.2 covers AI content apps: content filtering, a way to report content, and published contact details. Guideline 5.1.2(i) requires us to say clearly that data is sent to a third-party AI and to get explicit permission first. So the app shows a consent screen before the first question. The age-rating questions must take the chatbot into account.
- **Google Play.** The AI-Generated Content policy applies to chatbot apps. Reporting or flagging an answer must be possible inside the app, without leaving it.

---

## 10. Cost estimate

These are estimates. Sinhala uses more tokens than English, and the exact ratio must be measured in Phase 2. Treat every number as "could be twice as much or half as much" until then.

**One-time: building the knowledge base**

| Item | Estimate |
|---|---|
| Embedding about 100 M characters of Sinhala (three translations) | About US$15 with gemini-embedding-001, less with an open model |
| AI summaries for about 8,000 suttas (Batch API) | US$5–50 depending on the model |
| Testing two or three embedding models | Under US$20 |
| **Total** | **Well under US$100** |

**Monthly fixed costs**

| Item | Estimate |
|---|---|
| Database | US$0 while prototyping, US$25–40 for production |
| API hosting | US$0–10 |
| Apple developer account | US$99 a year |
| Google Play developer account | US$25 once |

**Cost per question.** Assumptions: about 14,000 input tokens (the rules, recent chat, and 6–8 passages with Pali and Sinhala, counted at roughly one token per Sinhala character) and about 1,400 output tokens.

| Answer model | Price per million tokens (in / out) | Per question | 100 questions a day | 1,000 questions a day |
|---|---|---:|---:|---:|
| Claude Opus 5.5 (`claude-opus-5-5`) | $4 / $20 | about $0.084 | about $250 a month | about $2,500 a month |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | $2 / $10 | about $0.042 | about $125 a month | about $1,260 a month |
| Claude Haiku 5.5 (`claude-haiku-5-5`) | $0.10 / $0.50 | about $0.002 | about $6 a month | about $63 a month |

The helper call (Haiku 5.5), the query embedding and the re-ranker add roughly $0.001–0.003 per question in total. Sending the Pali text only for the two or three best passages would cut the input by about a third.

**My recommendation.** Build and test with Claude Opus 5.5, because answer quality in Sinhala and careful handling of scripture matter most. Then run the same test set on Sonnet 5.5 and Haiku 5.5. The numbers will show whether a cheaper model is good enough for everyday questions. Which model to ship is a budget decision and it is yours (section 13).

**Cost controls from day one:** a daily question limit per device, a cap on answer length, a monthly spending alert, and a cache for sutta-lookup requests that need no AI answer.

---

## 11. Roadmap

Weeks are for one full-time developer working through the phases in order: about 13 weeks to the first public release. With two people, Phases 3 and 4 run side by side and the release moves to about week 10.

| Phase | Weeks | Work | Done when |
|---|---|---|---|
| **0. Permissions and setup** | 1 (alongside Phase 1) | Write to both source owners. Decide the open points in section 13. Create the repository, database project and API accounts. | Requests sent. Decisions recorded. |
| **1. Text store** | 1–2 | Ingest the tipitaka.lk Sutta Pitaka (BJT and simple Sinhala) into the database. Shared sutta references. Display rules. Weekly sync job. Reader API. | Every count matches the source. Any sutta opens by its key. Sync runs on its own. |
| **2. Search quality** | 3–4 | Write the test question set. Build the normalisers (script detection, Pali conversion, Singlish candidates). Chunk. Embed with 2–3 candidate models. Hybrid search and re-ranking. Measure. | Embedding model chosen from real numbers. Recall targets met for Sinhala and English. Singlish and Pali results documented. |
| **3. Answering** | 5–6 | Chat endpoint with streaming, question understanding, citations, the quote check, guardrails and logging. Measure answers and cost. | Faithfulness target met. No invented quotes. Real cost per question known. |
| **4. Mobile app** | 7–10 | Expo app: chat, citations to reader, library, search, bookmarks, settings, Sinhala and English interface. Test Sinhala rendering on real phones. | Internal test build on Android and iOS. |
| **5. Beta and release of version 1 (Sutta Pitaka)** | 11–13 | Closed beta with monastics and lay users. Reviewer sign-off. Source owners' answers in hand. Privacy policy, store listings, submission. | Approved in both stores. |
| **6. Widen the knowledge base (version 1.1)** | After release, 3–4 weeks | Add tripitaka.online if permitted. Add Vinaya, Abhidhamma and commentary. Add other licensed sources if agreed. Match the same sutta across sources. | Test set still passes with the bigger knowledge base. |

The riskiest unknown is Sinhala search quality, so Phase 2 comes before any app work that depends on it.

### 11.1 Zero-cost prototype before the full build

Added on 2026-12-20, after the request for a free prototype that other people can test on Android.

**Goal:** an Android APK that a few testers install. They ask questions in English, Sinhala, Singlish or Pali and get answers with citations from the knowledge base. No money is spent.

| Part | Free choice | Limit that matters |
|---|---|---|
| Knowledge base build | Scripts written and run on the developer's own computer | Sutta Pitaka only: Pali plus the simple Sinhala translation, about 16,000 chunks, roughly 200 MB in the database |
| Embeddings, at build time and for each question | `gemini-embedding-001` on the Gemini API free tier | Limits are per project and shown only in the AI Studio account. The bulk run may take from hours to a few days. |
| Database | Supabase free plan (Postgres + pgvector) | 500 MB. The project pauses after a week without use. |
| Chat API | Supabase Edge Function | 150 seconds per request on the free plan |
| Answer model | A Gemini Flash model on the free tier (`gemini-3.8-flash` today) | One daily request limit shared by all testers. Google uses free-tier content to improve its products. |
| Android build | Expo free plan, APK from `eas build` with a `preview` profile | 15 Android builds a month, a slow queue, a 45-minute build limit |

**Rules for the prototype**

- The answer model sits behind one small interface, so Claude can replace the free model later without changing the app.
- The embedding model cannot be swapped later without embedding the whole knowledge base again.
- The same test question set (section 8) is used, so the prototype's results count towards Phase 2 and Phase 3.
- Testers are told that their questions go to Google and may be used to improve Google's products.
- Left out: iOS, accounts, bookmarks, library browsing, Vinaya, Abhidhamma, commentary and tripitaka.online.

**Fallbacks**

- If the free embedding limit is too slow, a one-time paid run in a separate Google project costs about US$1–3.
- If the free model's Sinhala answers are weak, Claude Haiku 5.5 costs about US$0.002 a question, which is about US$1 for 500 test questions.

---

## 12. Risks

| Risk | How likely | Effect | What we do |
|---|---|---|---|
| Mahamevnawa does not give permission | Medium | No colloquial translation in the knowledge base | The plan works with tipitaka.lk alone. The app can still link out to tripitaka.online pages. |
| tipitaka.lk objects to AI answers built on its text | Low to medium | Must change how answers use the text | Ask in Phase 0. Show their text verbatim with credit. Offer them a preview. Passages-only mode is the fallback (2.4). |
| Sinhala search quality is poor | Medium | Wrong passages, weak answers | Measure early. Use the simple Sinhala translation for vectors. Combine with keyword search and re-ranking. |
| Singlish is misunderstood | Medium | Wrong search | Helper model rewrite plus candidate spellings. Show "I understood your question as: …" so the user can correct it. |
| The AI states something the sources do not say | Medium | Loss of trust | Passage-only rule, citations, quote check, trap questions, human review. |
| Cost grows faster than expected | Medium | Budget problem | Per-device limits, spending alerts, cheaper model for simple questions. |
| The formal BJT Sinhala is hard for users to read | High | Answers feel distant | Explanations in plain language. Prefer the simple or colloquial translation for display when available. |
| Sutta numbering differs between sources | High | Duplicate or mismatched results | Shared reference table, built semi-automatically and checked by hand. |
| Sinhala renders badly on some Android phones | Low to medium | Unreadable text | Bundle a tested Sinhala font. Test on old devices in Phase 4. |
| The open chat endpoint is abused | Medium | Cost and misuse | Anonymous device id, rate limits, app attestation later. |
| App store rejects the AI chat | Low | Release delay | Report button, consent screen, disclaimer, age rating and privacy policy from the start. |
| Monastics or the public object to an AI Dhamma app | Medium | Reputation, takedown requests | Study-aid framing, sources always shown, monastic review before release, respect for source owners' wishes. |
| Sri Lankan rules on the Tripitaka (Conservation Board) apply to the app | Unknown | Could require approval | Check the current position locally before public release. We never alter the text. |

---

## 13. Decisions I need from you

| # | Question | My suggestion |
|---|---|---|
| 1 | Do you already have permission from tipitaka.lk and Mahamevnawa, or a connection to them? | If not, send both requests in week 1. Start building with tipitaka.lk only. |
| 2 | You wrote "like chant can chat". I read this as a chat assistant. Do you also want Pirith chanting audio? | Chat only for version 1. Chanting audio is a separate feature with its own content rights. |
| 3 | Which answer model, given the monthly costs in section 10? | Build and test on Opus 5.5. Decide what to ship after seeing test results for all three. |
| 4 | How should English answers work, given that neither source has English? | AI explanation of the Pali and Sinhala passages, clearly labelled (option A in 2.5). Do not use SuttaCentral, because its translator asks not to be used for AI. |
| 5 | What goes into version 1? | Sutta Pitaka first. Vinaya, Abhidhamma and commentary in version 1.1 after release (Phase 6). |
| 6 | Free app? Accounts? | Free, no account needed, daily limit per device. Optional sign-in later to sync history. |
| 7 | Who reviews Dhamma accuracy before release? | Name one monk or lay scholar now, so they can help write the test questions. |
| 8 | Who is the main audience: Sri Lankan lay Buddhists, monastics, or English speakers abroad? | This decides the default language and tone. I assumed Sri Lankan lay users first. |
| 9 | If tipitaka.lk does not agree to AI explanations, or does not reply, do we release in passages-only mode or wait? | Wait for a reply before public release. Keep passages-only mode ready as the fallback. |

**Choices I made that you can overrule**

- Supabase for the database, a TypeScript API and a Python pipeline.
- The chat history lives on the phone. The server keeps a 90-day anonymous quality log.
- No model server of our own in version 1: hosted APIs only.
- The tipitaka.lk key is the master sutta reference, and other sources are matched to it by their Pali text.
- The default search covers the Sutta Pitaka. Other parts are searched on request.
- Singlish questions get Singlish answers unless the user sets an answer language.

---

## 14. Proposed project layout

```
buddist_app/
  apps/
    mobile/        Expo app
    api/           TypeScript chat and reader API
  pipeline/        Python: ingest, normalise, chunk, embed, sync
  packages/
    shared/        Types and text utilities shared by app and API
  eval/            Test question set, scoring scripts, reports
  data/            Source snapshots (not committed to Git)
  docs/            This plan and later decisions
```

---

## 15. What was checked for this plan

- Downloaded and measured the tipitaka.lk text folders (285 + 190 files) and read its licence, README and architecture notes.
- A second reviewer read this plan as a builder would. Its questions and the inconsistencies it found are resolved in the text above.
- Read the tripitaka.online site structure, sitemap (4,157 pages) and one sample sutta. Nothing was bulk-downloaded from it.
- Researched current embedding models and their Sinhala benchmark scores, vector databases and prices, the current Expo release, licences, existing Buddhist AI apps and app store rules.

Not verified, so treat with care:

- Token counts for Sinhala were estimated, not measured, because no Claude API key is set up on this machine. Measuring them is the first task of Phase 2.
- Who holds the copyright in the BJT Sinhala translation, the exact wording of the 2019 Gazette, and whether the Tripitaka Conservation Act became law.
- Whether Mahamevnawa's website terms formally cover tripitaka.online.
- How well any re-ranker, PGroonga or trigram search handles Sinhala. Phase 2 tests these.
- Whether iOS renders Sinhala correctly with each bundled font. Phase 4 tests this on real devices.

Main references:

- tipitaka.lk repository and licence: https://github.com/pathnirvana/tipitaka.lk
- Creative Commons BY-ND 4.0 legal code and FAQ: https://creativecommons.org/licenses/by-nd/4.0/legalcode.en , https://creativecommons.org/faq/
- Creative Commons on AI use of licensed works: https://creativecommons.org/using-cc-licensed-works-for-ai-training-2/
- Mahamevnawa terms of use: https://mahamevnawa.lk/terms-use/
- SuttaCentral licence statement: https://github.com/suttacentral/bilara-data
- Bhikkhu Sujato on AI: https://discourse.suttacentral.net/t/ai-1-let-s-make-suttacentral-100-ai-free-forever/33374
- MTEB benchmark results (Belebele, Sinhala): https://github.com/embeddings-benchmark/results
- Sinhala retrieval papers: https://arxiv.org/html/2612.01982v1 , https://arxiv.org/html/2608.12820v1
- Dharmamitra Pali embedding models: https://arxiv.org/html/2601.06400v1
- Expo SDK 58: https://expo.dev/changelog/sdk-58
- Supabase pricing and limits: https://supabase.com/pricing , https://supabase.com/docs/guides/functions/limits
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Google Play AI-Generated Content policy: https://support.google.com/googleplay/android-developer/answer/14094294
