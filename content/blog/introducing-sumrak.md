<!-- "Introducing: Сумрак (Sumrak)", as published on X on 2026-11-22:
     https://x.com/mitchwintrow/status/2124397245722435708
     Copied verbatim from docs/x-articles/sumrak/PUBLISHED.md (workspace root), the text pulled from the live post,
     by way of winapps_next/content/blog/introducing-sumrak.md. The words are Mitch's; do not edit them. The only
     change from PUBLISHED.md is form: in the two blockquotes, italics that spanned several paragraphs (which
     Markdown cannot render) are closed and reopened per paragraph.
     [[ ID | file | caption ]] lines are media inserts; content/blog/introducing-sumrak.ts maps each ID to a file
     under public/blog/sumrak. The first "# " line is the title; the page renders it as the h1. -->

[[ COVER | media/cover-b.jpg ]]

# The language app I wanted didn’t exist. So I built it & now I'm hooked. Introducing: Сумрак (Sumrak)

Somewhere between the fading warmth of day and the cool, dark ocean of stars at night, there is an hour that belongs to neither. The light thins. The shadows stretch. Familiar things begin to look like they might be something else.

English calls that hour *dusk*, or *twilight*. Russian calls it **сумрак**.

My Russian has lived in that hour for years: close enough to the language to make out its shape, never close enough to see its face. And it was there, in the half-light, that an idea quietly put down roots, took hold, and bloomed into an app I named ***Сумрак** (Sumrak)*.

Come with me. I want to show you how it came to be, what is waiting inside it, and why I'm certain it is a glimpse of what language learning apps can, should, and will be.

Fair warning: this is a *behind-the-scenes* love story.

> *Shoutout to my incredible fiancée Alina who has been so supportive of me and helped me verify all translations/conversions, provided necessary cultural context, and confirmed that all 61+ hours of audio in the app has correct pronunciation. She is a rock star!*
>
> *I love her so much and we wish for the war in Ukraine to be over as soon as possible so she and all of her family can finally go home to Ukraine and reunite with her father, brother, and family friends.*
>
> *Please help support us by reading through this article and giving your honest feedback, thoughts, and suggestions. You are appreciated!*

[[ M1 | media/final/m01-promo.mp4 | Сумрак in sixty seconds. Sound on. ]]

---

## The sun rises in the East... East Europe

In 2020 I was already learning Russian, but when both your instructor and your study partner reside in the mirror, it's hard to get into it and hard to make significant progress. So I downloaded Tandem, an app where you can pair with a native speaker of the language you're learning. You help them with yours. They help you with theirs.

That is where I met the most beautiful woman from Ukraine named Alina.

I would love to tell you that what followed was a triumph of discipline that resulted in me becoming fluent in Russian. In actuality what followed was that I fell for my study partner and Russian became an afterthought.

Six years later, Alina is my fiancée, which makes that Tandem app download one of the best decisions I've ever made. As a study plan, though, it was a spectacular failure. After all that time, my Russian sits at around **A2**: the second rung of a six-rung ladder.

## Trapped in twilight

Alina and I never stopped talking. Well... We never stopped talking in *English* anyway, but in Russian, not so much.. Work swallowed my days, and Russian shrank into something I did here and there: enough to feel like I was learning, but never enough to get any better.

When the two of us finally asked *why* I couldn't stay with it, we kept arriving at the same answer. There simply aren't many good materials for learning Russian. The selection is very thin, the quality is rough, and it's obvious that it's all created as generally as possible to reach as many people as possible. It is hard to stay devoted to a language when nothing you're handed in it is anything you would choose to read and everything you *are* handed is boring and basic.

I kept going anyway. I practiced with Alina and her family. I did my Duolingo.

Then one day, in the middle of yet another lesson, something gave out. I was fed up with how low the quality of the content felt and how impractical and boring it was, and I finally admitted to myself that I was ~~learning Russian~~ *stuck*...

## If you want it done right, do it yourself

This is the part of the story where I was supposed to get discouraged.

I knew the market by then. Duolingo. Babbel. Rosetta Stone. LingQ. Pimsleur. The giants of the industry, built by brilliant people for millions of learners. They each have their own strengths where they shine and they also have weaknesses where they definitely get outshined by the others, but not one of them was what I was looking for. What I was looking for, as it turned out, did not exist.

Most people might get discouraged or lose interest at this point, but as my fiancée says, this is the point where my "superpowers" kick in. When I combine my inexhaustible ADHD mental energy and my somewhat autistic ability to hyper-focus and obsess about very specific subjects, there is nothing that can stop me. So instead of getting discouraged or losing interest, I literally did the exact opposite.

I got even more encouraged and interested than I was when I started learning Russian. Because if it didn't exist yet, that means I not only get to build the exact app I want with every feature I wish all the other apps had plus choose the specific content it will have in it, but I also get to dive into all of the engineering and inner workings that make language learning apps and languages themselves tick under the hood.

So I stopped looking, cracked open a red bull, and I started building.

## Two goals, one rule

Building toward what, exactly? Two primary things.

1. **A seat at the table.** I want to talk conversationally with Alina and her family easily, in real conversation, the kind where nobody has to slow down or simplify the language for me.
1. **The paper to prove it.** The official exam for Russian as a foreign language is called TORFL (ТРКИ in Russian). I want the A1 certificate, then A2, then B1. After that, if I'm still standing, maybe B2 and C1.

Those goals pull in opposite directions. Conversation is built from hours of listening and speaking, and often requires understanding of cultural references, colloquialisms, slang, and varied pronunciation that may not always be clear. An exam is built from grammar, case endings drilled until they are automatic, and proper pronunciation. But both of those goals die the moment the material gets boring, which is exactly what killed every one of my earlier attempts.

So Сумрак runs on a single rule, and the rule has no exceptions:

***Everything I study has to be something I would read or use anyway.***

## Stories, told in the dark

So what would I read anyway?

Creepypastas. If you've never gone down that rabbit hole, a creepypasta is a type of short fiction horror story, usually written by hobbyists and aspiring authors, and they're usually posted in specific reddit threads or archived and catalogued on dedicated creepypasta websites.

These are the perfect kind of stories for this app because number one I already enjoy them and read them, number two they're much shorter than fiction books so they're easier to both consume and translate, and number three these stories are generally considered fair use under creative commons license. Add mystery, science fiction and dark fantasy short stories into the mix, and you have my entire reading diet.

So I went hunting. I tracked down my favorites, most of them from reddit, and saved each one as a plain markdown file. Then I brought in Claude.

To be clear about who did what: Claude didn't write a single one of these stories. People did. I used Claude (Fable 5, then 5.1, then 5.2) to translate each story into Russian, and then rebuilt that translation at every level of the CEFR scale: A1, A2, B1, B2, C1.

Same story. Harder Russian with every step up.

> **Why Claude Fable specifically?**
>
> *I've been translating hundreds of stories, articles, blogs, and more and I've used multiple different models on numerous occasions including Fable 5/5.1/5.2, Opus 4.8/5/5.5, Sonnet 4.6/5/5.5, GPT Sol 6/6.1/6.2, and GPT Astra 6/6.2. During those hundreds of translations with each model mentioned I discovered some fascinating trends.*
>
> *I'll describe those trends in-depth in a separate article, but essentially the TLDR is that GPT models generally produce more direct translations that feel cold and machine-created which is not great for stories, Anthropic models produce much more refined translations that seem to intuit that it's a story and it keeps the theme and feel of the original story, and the main reason for Fable instead of Opus or Sonnet is simply because during double and triple checking my work I discovered that Fable rarely ever required any fixes whereas I had to make corrections much more frequently with Opus and Sonnet.*

Here is one moment from *My Wife Keeps Peeking at Me from Around Corners*, at the four levels it has so far:

| Level | Russian | English |
| --- | --- | --- |
| A1 | Я вижу только её глаза и её тёмные волосы. | I see only her eyes and her dark hair. |
| A2 | Я видел только её глаза и одну прядь тёмных волос. | I saw only her eyes and one strand of dark hair. |
| B1 | Я видел только её глаза и одну прядь длинных тёмных волос, висящую вдоль стены. | I saw only her eyes and one strand of long dark hair hanging along the wall. |
| B2 | Видны были только её глаза да прядь длинных тёмных волос, свисающая вдоль стены. | Only her eyes were visible, and a strand of long dark hair hanging down along the wall. |

Read down that table and you can watch the language grow up. At A1 the story is told in the present tense, in sentences short enough to hold in one breath. At A2 it slips into the past. By B1 the hair has grown long and hangs along the wall. By B2 the sentence has turned itself around, the way literary Russian loves to.

The ladder has a trick built into it. By the time I climb to the A2 version, I already know how the story ends, so all of my attention is free for the language and I'm able to pick up on the differences.

The library, as it stands right now:

- **26 works of fiction** in **80 level versions**, one of them already climbing all the way to C1
- Novel-length series I read a chapter at a time, including *The Three-Body Problem* and *The Gunslinger (Book 1 of The Dark Tower series)*
- Shelves for news, travel and study material, for when I want to change things up
- About **61 hours** of recorded narration
- A few from close to home: one written natively in Russian by Alina's brother, and a couple of my own, including *The McDonald's Prison*, which I wrote a few years ago after a very strange dream and eventually turned it into an audio narration on my YouTube channel

And if I ever run dry, I can share any Russian text into the app from my phone, and it gets annotated and shelved like everything else.

[[ M2 | media/final/m02-library.jpg | Библиотека, the library. Each shelf is one story, and the chips are the levels it comes in. ]]

## The page that reads to you

Open a story and press play.

A voice begins to read. As it reads, each word on the page lights up at the instant it is spoken, a small ember traveling through the text, so that my eyes and my ears learn the word in the same moment. I'm serious about that timing too (What can I say? I like my karaoke 🎤🎶): the build refuses to publish a recording if its median word lands more than 40 milliseconds away from the voice.

[[ M3 | media/final/m03-alt-reader-sound.mp4 | Sound on. Watch the ember follow the narrator's voice, word by word. ]]

Tap a sentence and the narrator jumps to it. Tap a single word and a sheet slides up from the bottom of the screen: the word as written, its dictionary form, what it means *in this exact sentence*, its grammar, its level. One button pronounces it. Another plays the narrator delivering the whole line it came from. A third drops it into my word bank for review later.

[[ M4 | media/final/m04-tap-word.jpg | Tap a word and it opens up: dictionary form, meaning in this sentence, grammar, level. ]]

The trick behind all of it is preparation. Before a story is allowed into the app, every word in it gets labelled. Here is one real sentence, exactly as it is stored:

```json
{
  "id": "ssa1p2-s12",
  "ru": "Тёплый свет на коже.",
  "en": "Warm light on the skin.",
  "tokens": [
    { "text": "Тёплый", "lemma": "тёплый", "translation": "warm",
      "pos": "adj", "grammar": "zero-copula", "level": "A1" },
    { "text": "свет", "lemma": "свет", "translation": "light",
      "pos": "noun", "level": "A1" },
    { "text": "на", "lemma": "на", "translation": "on",
      "pos": "prep", "grammar": "prepositional-location", "level": "A1" },
    { "text": "коже", "lemma": "кожа", "translation": "skin",
      "pos": "noun", "grammar": "prepositional-location", "level": "A2" },
    { "text": ".", "isPunct": true }
  ],
  "grammarTopics": ["zero-copula", "prepositional-location"]
}
```

There are about **65,000** sentences like that inside Сумрак, and every one of them works in airplane mode.

Now for my favorite two taps in the whole app.

On that same sheet sits a button marked **Формы** (Forms). Press it, and AI assembles the word's full profile: every case ending or conjugation with its stress marked, its family of related words, the phrases it likes to travel with.

Every section of that profile carries one more button: **Learn**. Press *that*, and the app writes me a short grammar lesson about that one section of that one word, then files it where I can find it again.

If you have never studied Russian, here is why that matters. The language has six cases, and a noun changes its ending for each one, singular and plural. That is twelve forms to know for every noun, before the adjectives join in. In Сумрак, the distance between *"what is this word?"* and *"teach me why it ends like that"* is two taps.

[[ M5 | media/final/m05-forms.jpg | Формы for «туман» (fog): its declension, its family, and the company it keeps. ]]

[[ M6 | media/final/m06-lesson.jpg | Press Learn on any section, and a lesson about exactly that appears. ]]

---

## The voice in the dark is mine

I was never going to let a flat robot voice read me horror stories. Horror lives or dies in the telling.

So I went to ElevenLabs and built a cast.

**Mr. Wintrow** is the narrator. He is a professional clone of my own voice, trained on more than two hours of me narrating and acting out characters, plus it's fine-tuned on over 14 different languages with all ElevenLabs models (including the new Eleven V4 model) and it's freely available to anyone with an ElevenLabs account. Which means the man reading me these stories in fluent, unhurried Russian is *me*, speaking a language I haven't mastered yet.

It is a strange thing to hear your own voice be better at something than you are, but it's also really cool, it's almost like it's a glimpse into the future when I'm able to speak fluently. It is some of the best motivation I have ever found. I am being read to by the version of myself I'm trying to become.

**Obsidian** is my second professional voice clone, made the same way, and he sounds like he has seen things: low, flat, dry, weary. He plays the leading men, like Roland in *The Gunslinger*.

Both voices live on ElevenLabs and I get paid whenever someone else uses them (for free), so please, go give it a try 😉.

Then there are the characters I designed from nothing, using ElevenLabs Voice Design:

| Character | Who they are |
| --- | --- |
| Кирилл (Kirill) | A late-night podcast host |
| Елена Сергеевна (Elena Sergeyevna) | A tired doctor |
| Оксана (Oksana) | A flirtatious bank teller |
| Витя (Vitya) | A gruff gas-station attendant |
| Лейтенант Громов (Lt. Gromov) | A seasoned police lieutenant |
| Незнакомец (The Stranger) | An unstable customer at 2 AM |

Add dozens more voices and the stories stop being read and start being *performed*. Characters speak in their own voices inside the narration. A crowd is three voices layered on top of one another.

**And when my eyes are done for the day**, every story has a row marked **«Прослушать всю историю»**: listen to the whole thing. Cover art, skip back 15 seconds, skip ahead 30, any speed from 0.25× to 2×. It keeps playing with the screen dark and the controls on my lock screen, and underneath it I can run an ambient soundtrack chosen to match the genre: horror, news, comedy, action or study.

[[ M7 | media/final/m07-audiobook.jpg | Audiobook mode, playing The McDonald's Prison: one of the stories in the library that I wrote. ]]

## They answer back

Reading and listening have a blind spot. You can do both for years and still freeze the moment someone asks you a simple question.

Those previously mentioned six characters have a second job. In **Сценарии** (Scenarios) they stop performing and start *interacting*.

There are seven situations so far. Live on air with a late-night podcast host. A doctor's office. A bank. A gas station. A police station. A night shift interrupted by a very odd customer at 2 a.m. And the oral exam itself.

There is no text on the screen and no list of answers to choose from. A painted character looks out at me, opens their mouth, and says something in Russian. I answer out loud. Speech recognition running on the phone decides whether what I said makes sense at this point in the conversation. If it doesn't, they get confused. Then they offer a hint. Then a bigger one.

[[ M8 | media/final/m08-bank.mp4 | At the bank with Оксана. Sound on: that's me, answering her in Russian. ]]

My favorite part is that they understand me even when I'm struggling:

| I say | What happens |
| --- | --- |
| «Повтори» / «Ещё раз» | They say the line again |
| «Помедленнее» | They say it again, slower |
| «Что значит …?» | I get an explanation of the word |
| «Как сказать …?» | I'm told how to say it in Russian |
| «Я не понимаю» | I get a hint |

With «как сказать» I can even say the missing word in English. A second speech model on the phone goes back over the same recording, listening for English this time, to work out what I was reaching for.

And no, nobody in these scenes is a chatbot making it up as it goes. Every line was written ahead of time and recorded in that character's voice, on a script that branches with what I say, and my answers are judged on the phone itself. I built it that way on purpose. It is why Оксана still answers even when I'm completely offline.

When the scene ends, the debrief begins: a recording of every attempt, a ✓ or ✗ on every word, and a model answer to hold mine up against. It stings a little sometimes. But it's supposed to.

[[ M9 | media/final/m09-scenarios.jpg | Сценарии. Every character comes with a face, a voice and a place to find them. ]]

---

## Feeding the flame

A library this size is worth nothing if I don't show up and actually use it. So the first screen I see, **Сегодня** (Today), has two jobs: get me to practice and make improvements today, and get me to come back tomorrow.

At the top of the screen in its center sit **three rings**. Red for reviews. Grey for minutes read. Gold for the daily quest. I set the targets myself. And inside the rings burns a **flame**, with my streak counted underneath it.

On a day I haven't opened the app, it is a cold outline. Start anything and it catches, pale yellow. Close one ring and it burns yellow. Close two, orange. Close all three and it glows red inside a halo of light.

Miss a day and the streak dies. But I earn one **freeze** for every seven days I keep it alive, and I can hold two. They spend themselves automatically, and only when they can actually save the streak.

Then there is the **daily plan**. I tell Сумрак how much time I have, 15, 30 or 60 minutes, and it lays out the session: the words that are due come first, then one task that makes me produce Russian, out loud or in writing, and the rest goes to whichever skill I have neglected most over the last seven days.

[[ M10 | media/final/m10-today.jpg | Сегодня: three rings, one flame, and a plan cut to fit the time I have. ]]

Press **Start session** and the review begins. A scheduling algorithm called FSRS has been watching every word I have ever saved, and it knows which ones are about to slip out of my memory today. The session comes at me with five kinds of exercises: flashcards, multiple choice, fill in the blank, sentence building, and listening; so it never hardens into a wall of flashcards.

[[ M11 | media/final/m11-review.jpg | One review session, four of its faces: listen, choose, build, recall. ]]

Around the session sit the games:

- **Pronunciation.** I say a phrase and the phone marks every word ✓ or ✗. It is strict on purpose. The best grade it will ever give me is *Good*. *Easy* is not on the menu.
- **Числа** (Numbers). A voice reads out prices, times, dates and years, and I type the digits. Nothing humbles you in a new language like a price said at full speed.
- **Молния** (Lightning). Sixty seconds, a grid of words, as many matching pairs as I can find. Every wrong match burns two seconds off the clock.

[[ M12 | media/final/m12-games.jpg | Pronunciation, Числа and Молния. ]]

[[ M22 | media/final/m22-molniya.mp4 | Молния: sixty seconds, and every wrong match costs two. ]]

**Then there is the journal.** Every day brings a prompt at my level, and I answer it in Russian. When I ask for feedback, AI hands the entry back corrected, with every change laid out as before and after and the reason for each one in English. If I'm offline, the request waits and sends itself later.

[[ M13 | media/final/m13-journal.jpg | Журнал, with the day's prompt on top. My own entries are blurred. ]]

Everything I save along the way lands in **Словарь**, my word bank, where each word shows how well I know it from four directions: Russian to English, English to Russian, by ear, and out loud.

[[ M21 | media/final/m21-wordbank.jpg | Словарь: the word bank, one word seen from four directions, and the achievements so far. ]]

There are 29 achievements to earn, with names like «Неделя во тьме» (*A Week in the Dark*) and «Сто ночей» (*A Hundred Nights*). And there is a widget on my home screen with the rings and the flame, so that even when the app is closed, the streak is watching.

---

## Check in at Отель «Сумрак»

The stories made me *want* to study. What they could not do was teach me grammar in any sensible order. On practice exam questions I was, in my own words at the time, "basically just guessing."

A sensible person would have bought a textbook.

I built a (haunted 👻) hotel.

Tap the second tab and you are standing in a lobby, facing a lift: Art Deco brass doors, a glowing floor indicator, two buttons. Every floor above you teaches one piece of the exam. Floor 3 is the prepositional case. Floor 9 is verbs of motion. Floor 12 is writing. And the up button stays dark until you have passed the exam for the floor you are standing on.

[[ M14 | media/final/m14-hotel.jpg | Отель «Сумрак»: the lobby, a floor's lessons, and the two buildings. ]]

Every floor is a set of lessons, and every lesson unfolds the same way:

1. **The explanation**, with ending tables and examples read aloud
1. **Проверь себя** (Check yourself): quick questions that don't count
1. **Ловушки** (Traps): the classic mistakes, wrong ✗ beside right ✓
1. **Тонкости** (Fine points): the edge cases
1. **Из библиотеки** (From the library): real sentences from the stories I have read, in the narrator's voice
1. **The exercises**: 12 to 15 scored questions, where every answer, right or wrong, comes with the full explanation of *why*

Then come the gates. A lesson needs **80%**. A floor exam is 25 questions I have never seen; it needs 80% too, and it locks for 20 minutes if I fail. If I'm sure I already know a floor, I can long-press it and test out, but that takes **90%**. And whatever I get wrong follows me home: it goes into my review deck and turns up again in the daily session.

[[ M15 | media/final/m15-hotel-lesson.jpg | Inside a lesson: the explanation, an ending table, and examples read aloud. ]]

The hotel has two buildings so far, **A1** and **A2**, fifteen floors each. Between them: **171 lessons**, **6,595 exercises**, and about **19,000** voiced sentences.

The curriculum was built backwards from the real exam. The A2 building began as a question-by-question count of 310 grammar questions across three official practice tests, and every topic received floor space in proportion to how often the exam actually asks about it.

### The floor that isn't there

There is something I haven't told you about the lift.

The floors run 0, then 1 through 12, then 14 and 15. There is no 13.

But when the lift passes between 12 and 14, the indicator flickers. For a fraction of a second, with a faint electric buzz, it reads «13». Then it is gone, and you could almost believe you imagined it.

Pass the exam on floor 15 and a third button appears. It glows, saying **13**.

Press it. The lights stutter. Somewhere overhead, a cable snaps. The indicator spins backwards, 15, 14, 13, as the car falls and the screen shakes in your hand.

Then silence. And the doors creak open on **Номер 13**.

[[ M16 | media/final/m16-lift-ride.mp4 | Going up. ]]

I know exactly what is waiting in Room 13, and it's terrifying... if you get nerves before taking a big exam, that is...

## The exam before the exam

Room 13 holds a complete exam; the official exam.

It is one of **ten full mock exams** inside Сумрак, five for each level: one that mirrors the official demo test, three originals, and the fifth, sealed behind that door on floor 13.

Each one follows the format St. Petersburg University uses for the real thing. This is A1:

| Subtest | Time | What it is |
| --- | --- | --- |
| Письмо (Writing) | 30 min | One letter, 13 to 15 sentences |
| Лексика. Грамматика (Vocabulary and Grammar) | 40 min | 70 questions |
| Чтение (Reading) | 40 min | 25 questions |
| Аудирование (Listening) | 30 min | 20 questions |
| Говорение (Speaking) | 20 min | 12 tasks, ending in a monologue |

Two hours and forty minutes. The A2 exam runs three hours twenty-five.

I wanted these to feel as much like exam day as software can manage:

- The timers run on the real clock. Closing the app doesn't pause them, and when time runs out, the paper hands itself in.
- There is no feedback of any kind until the very end.
- Listening audio plays **exactly twice**, at normal speed, with no rewinding.
- I can look up a word only in the sections where the real exam allows a dictionary.
- Writing and speaking are graded by AI against the exam's own rubric. I auditioned the graders on a deliberately weak practice letter. One model gave it 74.5. Claude Opus 5.5 gave it 58. I hired the strict one.

To pass, every subtest needs **66%**, and one of them is allowed to land between 60 and 66. Then the verdict arrives on a single card: «Сертификат: выдан бы», *the certificate would have been issued*. Or else a list of the subtests I would be sitting again.

And if I fail Room 13? The door locks for six hours, and the floors I need to revisit begin to glow.

[[ M17 | media/final/m17-exam.jpg | The mock exams: the variants, one paper's five subtests, and Письмо with the clock running. ]]

---

## The app says «пока нет»

So. Am I ready?

I didn't want to find that out on exam day, so I built Сумрак to tell me the truth every day before it.

The exam hub has a section called **Готовность**, *Readiness*: one bar for each subtest, colored red, amber, green or gold, with a predicted verdict underneath. The bars come from my most recent mock exam. When I don't have a recent one, they are estimated from my practice drills, using a formula I made pessimistic on purpose:

$$\text{readiness} = \frac{\text{correct} + 15}{\text{answered} + 30}$$

That extra 15 and 30 drag small samples toward 50%, so three lucky answers can't talk me into thinking I'm ready.

As I write this, the verdict under my own bars reads **«пока нет»**.

*Not yet.*

It takes a certain kind of app to look its own maker in the eye and say that. But that same line also names what I need to pull up. A card picks my next step, weakest topic first, and once I set an exam date, a countdown starts running.

[[ M18 | media/final/m18-readiness.jpg | Готовность today: one bar filled, four to go, and the verdict «пока нет». ]]

The **Progress** page keeps the rest of the ledger:

- My vocabulary, sorted by how firmly each word is holding
- How much of the roughly 1,900 core A1 and A2 words I have met so far
- My shakiest words and weakest grammar topics, each with a *Drill now* button
- A 30-day forecast of the reviews heading my way
- A year-long heatmap of the days I showed up
- A weekly AI assessment that estimates my level separately for reading, listening, writing, and speaking, and tells me what to work on next

[[ M19 | media/final/m19-progress.jpg | The Progress page: vocabulary by how firmly it is holding, a year of activity, and the AI's read on my level. ]]

And underneath everything, quietly, Сумрак takes notes. About **470** kinds of events get recorded, from a single word lookup to a failed floor exam. It is a private app, so those notes go nowhere except my own database and my own encrypted backups. The only one watching me study is myself.

## No signal required

One design decision holds all of this up: Сумрак is **offline first**.

The stories, the audio, the dictionary, the reviews, the games, the scenarios, the Hotel, the mock exams: all of it works with no connection at all. Everything lives in a database on the phone. The speech recognition runs on the phone. So do four offline Russian voices.

The internet is needed for exactly three things: downloading new content, the AI features (feedback, word forms, lessons, grading), and keeping my two phones in sync. Backups are encrypted on the phone with my passphrase before they ever leave it, so the server holding them only ever sees files it cannot read.

And since the entire user base is currently just myself, every opinion the app holds is a setting I can change. There are about twenty sections of them. Here are a few I'm fond of:

- The dark «Сумрак» theme, or a light one called "Warm paper"
- The reader's typeface, size and line height
- How long a character waits before deciding I have finished speaking: 0.8, 1.1 or 1.6 seconds
- Scenario subtitles, labelled "training wheels" and switched off by default
- How long a session runs, and how much of each exercise goes into it
- How many new words I meet per day, and how well I want to remember a word by the time it comes back (90% by default)
- Which AI model does which job, and how hard it thinks
- An evening reminder that says «Серия под угрозой», *your streak is in danger*, with quiet hours so it can't say it at 3 a.m.

[[ M20 | media/final/m20-settings.jpg | A few of the settings. ]]

## Three months of building

I made the first commit on August 20, 2026. Three months later, this is where things stand:

| What | How Much? |
| --- | --- |
| First commit | August 20, 2026 |
| Commits to the app | 484 |
| Commits to the content | 956 |
| TypeScript in the app, excluding tests | about 119,000 lines |
| Automated tests in the app | 2,906 |
| Content packs | 154 (1.8 GB) |
| Annotated sentences | 65,171 |
| Hotel lessons | 171 |
| Full mock exams | 10 |

Under the hood it is an Expo and React Native app written in TypeScript, with SQLite on the phone and a small Go server for sync and backups. I built it side by side with Claude, one written ticket at a time. There are 373 of those tickets so far, and I can't see the last one from here.

## Twilight comes twice

**Что дальше?** *What's next?*

The A2 building opened its doors this month. B1 comes after it, then B2, then C1. And before any of them, the real thing: the official A1 exam. I'll book it once I have climbed every floor of the A1 building and walked out of a mock exam or two with a pass.

Сумрак will indeed eventually be in app stores (Google PlayStore for Android first, later it will also be in the AppStore for iOS as well). Follow me if you want to keep up with updates on when this is ready to be launched in app stores.

Language apps have always been built for millions of people at once. I believe the next great one will be built for an audience of one: a school made out of a single learner's own stories, voices, goals and pace. That is what Сумрак is. And I'm certain it is what language learning can be, should be, and will be.

So if the thing you are looking for doesn't exist yet, that's actually really good news. Stop looking. Start building and fill it with whatever you already can't get enough of. If your language learning app was filled with all of your favorite content that you already love and that's what is being used to help you learn your target language you'd probably be way more interested and motivated to learn, right?

I began this story at dusk, in the hour when familiar things lose their shape. But twilight keeps a secret, and it took me six years to notice it.

It comes twice a day. Once before the dark. And once just before the dawn.

I know which one I'm standing in now.

I'll be writing more about how Сумрак is built as well as some of my other major projects/products, so if you're interested then give me a follow. Next up: the story of Media Manipulator.

Until then, I'd love to know: **what's your target language what kind of content would you build yours with?**
