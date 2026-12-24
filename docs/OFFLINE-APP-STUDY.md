# Offline Tripitaka app: study of existing sites and apps, and proposed features

Status: draft for your review · 24 December 2026

This replaces the AI-chat direction of [PLAN.md](PLAN.md) for now. The new rules you gave:

- No AI chat.
- All text is stored on the phone. No server of our own.
- Free to build and free to use.
- A good voice search, plus other features that fix what users miss today.

---

## 1. Summary

| Finding | What it means |
|---|---|
| tipitaka.lk already has free offline Android and iOS apps, rated about 4.6, with 50,000 to 100,000 installs. They were rebuilt in October to December 2026. | A plain offline reader with search is not enough. Our app has to be clearly better at specific things. |
| The things users still ask for are: listening in Sinhala, finding a passage when they do not know the sutta name, complete content, reading progress, notes and highlights. | These are the features to build first. |
| Nobody asked for voice search in the 1,500 or so reviews that were read. tripitaka.online has one, but it needs internet. | Voice search is a nice extra. Read-aloud in Sinhala is what users actually request. |
| The whole Sutta Pitaka in three texts with a search index is 180 MB on the phone and 36 MB to download (measured). | Storing everything on the phone is realistic. |
| Exact search fails when people type Pali the way chanting books spell it. A spelling-forgiving index fixed 8 of 9 test cases (measured). | "Forgiving search" is our strongest feature and needs no AI. |
| Free Sinhala voice recognition on Android uses Google's servers. A fully offline one needs an optional 264 MB download. | Voice search is free, but it is offline only for users who accept the large download. |
| tipitaka.lk's licence allows us to ship its text unchanged with credit, if we keep it in sync with their corrections. tripitaka.online's text needs written permission. | Build on tipitaka.lk. Add an update mechanism for the text. Link out to tripitaka.online. |

---

## 2. What exists today

All of this was checked on 24 December 2026 from the sites, their public source code and their store listings.

| | tipitaka.lk app | pitaka.lk app (Sarala) | tripitaka.online |
|---|---|---|---|
| Owner | Path Nirvana Foundation | Path Nirvana Foundation | Mahamevnawa |
| Form | Website, Android, iOS, desktop | Website, Android, iOS | Website only (can be installed as a web app) |
| Play Store | `lk.tipitaka.main`, 4.58 (775 ratings), 50K+ installs | `lk.pitaka.saralatipitaka`, 4.59 (1,307), 100K+ | None |
| Text | BJT Pali + formal BJT Sinhala, whole canon + commentary | BJT Pali + simple Sinhala, three Pitakas, no commentary | Pali + colloquial Sinhala, Sutta Pitaka only |
| Works offline | Text, search, dictionaries | Text, search, dictionaries | No |
| Search | Sutta names and content, Sinhala or Singlish, exact word / starts-with / phrase / near, filters | Same | Name, content, "smart" mode, voice (through the browser) |
| Voice search | No | No | Yes, internet needed |
| Dictionary on tap | Yes (Pali–Sinhala, DPD, Pali–English) | Yes (five dictionaries) | No |
| Audio | Pali chanting with word highlight, internet needed | Same, internet needed | No |
| Sinhala read-aloud | No | No | No |
| Commentary beside the text | Yes | No | No |
| Bookmarks | Stars and a "read" list, stored on the device only | Same | "Dhamma diary", needs Google sign-in |
| Notes and highlights | No | No | Not seen |
| Topics | Places and people index, map | Same | 13 topics covering 74 suttas |
| Backup of bookmarks | No | No | Through the Google account |
| Reminders, daily reading, plans | No | No | No |
| Themes and font size | 4 themes, font size | Same | Light / dark, font size |
| Interface language | Sinhala | Sinhala | Sinhala |

Two facts about the simple Sinhala translation that change how we present it:

- It is A. P. de Zoysa's translation, modernised and lined up with the BJT paragraphs using an AI model. About 1,700 entries were written by the model.
- The maintainers have been correcting it since October 2026. Their issue tracker shows more than 1,500 confirmed errors fixed in two months. So the text changes often, which is one more reason to keep our copy in sync.

---

## 3. Drawbacks users have, and the feature that answers each

Evidence comes from about 1,500 Play Store reviews, the SuttaCentral forum, and the question forum ask.tipitaka.lk. Counts are the number of separate reviews or threads read.

| # | Drawback | Evidence | Our feature |
|---|---|---|---|
| 1 | **Cannot find a passage.** People remember a story or a line from a sermon, not the sutta name. | 4 Sinhala reviews, 6+ forum threads. On ask.tipitaka.lk, about half the questions ask "which sutta says this?". One review: "many people don't know sutta names". | Forgiving search, question-style search, topic index, voice search (section 4.1) |
| 2 | **No Sinhala listening.** Only Pali chanting exists, and it needs internet. | 3 reviews, and the developer confirms it is missing. One review asks to "let our elderly parents hear the Tripitaka". | Read-aloud of the Sinhala text (4.2) |
| 3 | **Content feels incomplete.** | About 40 reviews, mostly asking for Vinaya and Abhidhamma in simple Sinhala. | Both Sinhala translations and the Pali in one app, with every part the source has (4.3) |
| 4 | **App does not start, or breaks after an update.** | About 20 reviews for these apps. | A native app, tested on old phones, with a safe data update (5) |
| 5 | **Not really offline.** | 2 Sinhala reviews, 5+ SuttaCentral threads. tripitaka.online needs internet for everything. | Everything on the phone after the first download |
| 6 | **No reading progress.** | About 9 reviews. One with 40 upvotes asks for a "read or not" tick and a count of readings. | Progress marks, reading counts, continue reading (4.4) |
| 7 | **Formal Sinhala is hard to follow.** | About 6 reviews. | Simple Sinhala as the default, formal one a tap away, word meanings on tap (4.3) |
| 8 | **No highlights or notes.** | 2 sources. | Highlights, notes, collections (4.4) |
| 9 | **Copy and share are weak.** | 3 reviews, one with 56 upvotes. | Copy and share with the reference attached (4.5) |
| 10 | **Cannot cite the printed book page.** | 2 reviews. | BJT volume and page shown and copied with the passage (4.5) |
| 11 | **Bookmarks are lost with the phone.** | Seen in the product: stored on the device only, no export. | Backup to a file, restore from a file, no account (4.4) |
| 12 | **Large download.** | The iOS apps are 406 to 877 MB. | Small first download, optional packs (5) |

Dark mode and font size were big complaints in the past. The current apps have them, so they are a minimum, not an advantage.

---

## 4. Proposed features

### 4.1 Finding a passage (the main advantage)

**Forgiving search.** People type Pali the way chanting books print it (`නමෝ තස්ස භගවතෝ`), but the BJT text spells it with short vowels (`නමො තස්ස භගවතො`). They also mix ධ/ද, ණ/න, ළ/ල, ඨ/ට. Exact search then finds nothing. The fix is a second index where these letters are treated as the same, used when the exact search is empty or weak.

Measured on the real text:

| What the user typed | Exact search | Forgiving search |
|---|---:|---:|
| `දුල්ලභෝ බුද්ධුප්පාදෝ ලෝකස්මිං` (a real forum question) | 0 | 3 |
| `අප්පමාදේන සම්පාදේථ` | 0 | 16 |
| `නමෝ තස්ස භගවතෝ අරහතෝ` | 0 | 136 |
| `ඉතිපි සෝ භගවා අරහං` | 0 | 93 |
| `සබ්බේ සත්තා භවන්තු සුඛිතත්තා` | 0 | 6 |
| `ස්කන්දය` | 0 | 196 |
| `නිර්වානය` | 2 | 935 |
| `සතිපටිඨානය` (a typing slip) | 0 | 0 |

The last row shows the limit. Typing slips need a "did you mean" suggestion taken from the word list on the phone.

**Question-style search.** The user types or speaks a question such as "how to control anger". The app removes filler words, trims common Sinhala word endings, searches for the remaining words and ranks the results. In my test this found fitting suttas for four of six questions (fear of death, good friends, giving, ending suffering) and weak results for two. It is useful but not as good as AI, so it must be combined with the topic index.

**Topic index.** A hand-made list of topics, each pointing to the suttas that teach it: anger, parents, death, friendship, giving, meditation and so on. tripitaka.online has 13 topics. A list of 200 or more would be a real difference. It is made once, checked by a person who knows the Dhamma, and shipped inside the app.

**Search by common name.** Many suttas are known by a name that is not their title (Sigalovada, Kalama). The app keeps a list of these names.

**Singlish typing.** As in the existing apps, using the open `@pnfo/singlish-search` library (MIT licence).

**Results that are easy to scan.** Grouped by sutta, with the matching line shown, filters by collection, and a choice of Pali, formal Sinhala or simple Sinhala.

**Voice search.** See section 6.

### 4.2 Listening

- **Read-aloud in Sinhala** using the phone's own Sinhala voice (Google text-to-speech on Android). Controls: play, pause, speed, sleep timer, and the paragraph being read is highlighted.
- **Fallback voice** as an optional download of 64 to 77 MB for phones without a Sinhala voice.
- Pali chanting recordings belong to tipitaka.lk and are served only to their own sites. We can link to them, and ask permission if you want them inside the app.

### 4.3 Reading

- Pali, formal Sinhala and simple Sinhala in one app. Today a user needs two apps for this.
- Reading modes: one text, Pali then Sinhala, two Sinhala translations side by side.
- An "elder mode": very large text, a simple home screen, big buttons.
- The About page explains where each translation comes from, including that the simple Sinhala text was prepared with the help of an AI model and is still being corrected by its maintainers. (The published text does not mark which paragraphs the model wrote, so the app cannot mark them one by one.)
- Word meaning on tap is possible later with the Digital Pali Dictionary, which is free for non-commercial use.

### 4.4 Personal study

- Highlights in several colours, notes on any paragraph, and collections such as "for the Poya day talk".
- "Read" ticks, number of times read, and progress through each Nikaya.
- Continue where you stopped.
- Backup of all of this to one file that the user can save or send to a new phone. No account.

### 4.5 Sharing and daily use

- Copy or share a passage with its reference: sutta name, collection, BJT volume and page, and credit to tipitaka.lk.
- Share as an image card.
- A daily passage with an optional notification at a time the user picks.
- Reading plans, for example the Dhammapada in 30 days.
- Sinhala and English interface.

### 4.6 What to build first

| First release | Later |
|---|---|
| Reader with three texts and modes | Dictionary on tap |
| Exact, forgiving, Singlish and name search | Commentary beside the text |
| Topic index (first 100 topics) | Offline voice model |
| Voice search through the phone's recogniser | Image cards, reading plans |
| Read-aloud with the phone's voice | iOS version |
| Highlights, notes, progress, backup file | Optional packs for Vinaya, Abhidhamma, commentary |
| Share with reference, daily passage | |

---

## 5. Keeping the text on the phone

Measured by building a real database from the tipitaka.lk text:

| Content | Paragraphs | On the phone | Download (compressed) |
|---|---:|---:|---:|
| Sutta Pitaka: Pali + formal Sinhala + simple Sinhala + search index | 81,277 | 180 MB | 36 MB |
| Everything, with commentary | 237,630 | 541 MB | 113 MB |
| Extra for the forgiving index, everything | | about 84 MB | not measured |

- The search index is about one sixth of the size. The text is the rest.
- Searches took 0 to 21 milliseconds on a laptop. Speed on a low-cost phone is not measured yet.
- **How the text gets onto the phone.** The app itself stays small. On first start it downloads the Sutta Pitaka pack (36 MB) and from then on works without internet. Vinaya, Abhidhamma and commentary are optional packs. Putting the database inside the APK instead would work, but on Android Expo copies a bundled database twice, so the phone would hold three copies of it.
- **Where the packs live.** GitHub Releases, which is free, has no bandwidth limit, allows files up to 2 GB and supports resuming a broken download.
- **Search engine.** The database library that comes with Expo (`expo-sqlite`) has full-text search switched on. It needs one setting changed, because the default setting cuts Sinhala words in pieces. My test database already uses the corrected setting.
- **Text updates without our own server.** A free scheduled job on GitHub rebuilds the data pack from the tipitaka.lk repository every week and publishes it as a file. The app checks for a newer pack when it has internet and downloads it. This also meets the licence condition that our copy stays in sync.
- **Building and sharing the app.** The Expo free plan gives 15 Android builds a month. Sharing the APK file directly is free today. From 2027 Android will make installing apps from unregistered developers harder: a free registration covers 50 devices, and wider distribution needs the Google Play account, which costs US$25 once. A new personal Play account also has to run a closed test with 12 testers for 14 days before public release.
- **Search by meaning without the cloud** is possible later as an optional pack of about 113 MB. No small model has proven Sinhala quality yet, so it stays an experiment.

---

## 6. Voice search options

| Option | Free | Offline | Sinhala | Size added | Notes |
|---|---|---|---|---|---|
| Phone's own recogniser (`expo-speech-recognition`, language `si-LK`) | Yes | No, on current evidence | Yes | None | Uses Google's service. Does not work on phones without Google services. No published accuracy figure. |
| Keyboard microphone (Gboard) | Yes | Not confirmed | Yes | None | Needs no code. Works in any text box. |
| On-phone model (`whisper.rn` with a Sinhala-tuned model) | Yes | Yes | Yes | 264 MB optional download | 15.5% word error rate reported by its authors on read speech. Not tested on Buddhist words or on cheap phones. |
| iPhone's own recogniser | | | No Sinhala | | iOS needs the on-phone model. |

Recommendation:

- Start with the phone's own recogniser. It costs nothing and adds nothing to the download.
- Send what it hears through the forgiving search, so small recognition errors still find the passage.
- Offer the on-phone model later as an optional download for offline use.
- Pali is not supported by any recogniser. Chanted Pali will be heard as Sinhala sounds, which the forgiving search partly covers. This needs a real test.

---

## 7. Licence and source rules

- **tipitaka.lk text** (Pali, formal Sinhala, simple Sinhala): Creative Commons BY-ND 4.0 with extra conditions. We may ship it unchanged with credit to tipitaka.lk and pitaka.lk. We must not edit it, and we must keep it in sync with their corrections. The owner confirmed in a public reply that reformatting is fine if it can be redone on every update.
- **tipitaka.lk program code** has no licence stated, so we do not copy it. We use only the text and the separately published MIT library.
- **tripitaka.online text** is Mahamevnawa's copyright. We cannot put it in the app without written permission. The app can open their page for a sutta in the browser.
- **Courtesy:** write to tipitaka.lk before release, describe the app and ask about their sutta-name list and their recordings.

---

## 8. Not verified yet

- Voice recognition accuracy for Sinhala on real phones, especially for Dhamma words.
- Whether the phone's Sinhala read-aloud voice works without internet.
- Search speed and database behaviour on a low-cost Android phone. The Sinhala search setting was tested on a laptop, not yet inside an Expo app.
- Search quality on tripitaka.online. Its results load only in a browser, which I could not run here.
- App Store reviews, Reddit and DhammaWheel could not be read.

---

## 9. Decisions I need from you

| # | Question | My suggestion |
|---|---|---|
| 1 | Is the main goal "find any passage easily and listen to it"? | Yes. It is what users ask for and what the existing apps lack. |
| 2 | Voice search uses Google's service when online. Is that acceptable, with an optional offline download later? | Yes. |
| 3 | Who checks the topic index? | One monk or lay teacher. I can prepare a first list for them to correct. |
| 4 | First release: Sutta Pitaka only, with other parts as optional packs? | Yes. |
| 5 | Android first, iPhone later? | Yes. iPhone has no Sinhala voice or recogniser, so it needs more work. |
| 6 | Do you have a contact at tipitaka.lk or Mahamevnawa? | If not, I will draft the message to tipitaka.lk for you to send. |
| 7 | Is one download of 36 MB on first start acceptable, with everything offline after that? | Yes. It keeps the app small and avoids triple storage. |
| 8 | Is a one-time US$25 Google Play fee acceptable later, when you want more than 50 users? | Yes, but only when you are ready to publish. Testing with a few people stays free. |
