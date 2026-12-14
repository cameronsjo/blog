---
title: Twelve minutes of amnesia
description: I went looking for a faster inference engine. The model was the bigger win, and the slowest thing on the machine turned out to be forgetting.
pubDate: 2026-12-13
draft: true
tags: [homelab, llm]
---

I run language models on a laptop: an M5 Max with 128 GB of memory, serving a coding agent that likes to open one enormous session and then spawn three helpers beside it. It had gotten slow. So when a pull request for [mlx-serve](https://github.com/ddalcu/mlx-serve/pull/1692) showed up with benchmarks from my exact hardware, I had my question ready. Do I stay on llama.cpp, or switch?

It was the wrong first question.

## The model was the bigger lever

I handed the whole thing to Claude, which built a test out of my real workload: one session with 190,000 tokens of context, three more with 51,000 each, all running at once. Then it timed how long each setup took to finish.

| Setup | Time |
|---|---:|
| Qwen3.8 on llama.cpp (what I was running) | not done at 14.4 minutes |
| Qwen4 on llama.cpp | 4.2 minutes |
| Qwen4 on mlx-serve | **2.1 minutes** |

The engine is worth a factor of two, and that's real. I'll probably chase it. But swapping the model on the engine I already had was worth more than three, and it didn't ask me to trust a new server with an open crash report.

Four minutes also took an upgrade to get to. My llama.cpp build was too old to load Qwen4 at all.

## Bigger wasn't better, at least not to me

I wanted a toggle: a fast model for agents, and a deep one for hard problems. The deep one was the same Qwen4, stored at higher precision and told to think harder.

Before shipping it, I judged six pairs of answers blind. Four ties, one win each. The deep one took up to six and a half times as long.

That doesn't prove they're equally good. I skimmed a couple of those answers, and six pairs is a small pile. But if I can't tell which one is the expensive one, I don't need a button for it. I cut it.

My actual note on both was that they talk too much.

## The one that kept forgetting

Then I asked about Inkling 2 Mini, a model I like and had written off as slow on long sessions.

It *is* slow. At 146,000 tokens it needs almost 13 minutes to read the conversation. Fine. You pay that once, the server keeps its place, and the next message is quick.

Except the next message also took almost 13 minutes.

When a session goes idle, llama.cpp moves its state out to a cache in ordinary memory, so other sessions can use the space. I had capped that cache at 4 GB, for what was a sensible reason at the time. A session that long doesn't fit in 4 GB, so the server dropped it. No error reached me. It just read the whole thing again, every time another session got a word in.

I'd been blaming the model for a number in my own config file.

## The fix that moved the problem

There's a flag that leaves idle sessions where they are. Claude tested it on a 19,000-token session, watched the rereading disappear, and shipped it.

Then it ran the real size. The long session came back in 8 seconds instead of 764. And every *other* session on the box dropped from 25 tokens a second to 5.

Inkling slows down as the shared pool fills up, and now a 146,000-token session was parked in it, doing nothing, making everyone else walk around it. The small test couldn't have shown that. It had nothing big enough to get in the way.

The better fix was the dull one: make the cache large enough to hold the thing it's caching.

| Setup | Long session returns | Other session writes |
|---|---:|---:|
| 4 GB cache | 764 s | 24.9 tok/s |
| Leave it in the pool | 8.1 s | 5.4 tok/s |
| 8 GB cache | **4.3 s** | 24.6 tok/s |

I'm running 12 GB now, which holds the big session and all three helpers. These are single runs, so don't frame them. A gap of 764 to 4 doesn't need error bars.

## What I'm keeping from this

We tried the advice from the internet, too. The recommended sampling settings did no better than what I had. Bigger batches made Inkling slower. A draft model, which is supposed to speed up writing, helped one session and hurt four. None of it was bad advice. It was advice for somebody else's workload.

So: test at the size you actually use, and watch the sessions next to the one you're fixing. And when something is exactly as slow the second time as it was the first, go look at the cache before you go shopping for an engine.

One more thing. There's [an open llama.cpp patch](https://github.com/ggml-org/llama.cpp/pull/32808) that gives Inkling a faster path on Mac GPUs, and I had it built while this post was still a draft. That 13-minute read now takes three and a half, and the writing is five times faster. No maintainer has reviewed it yet, so it isn't what I'm running day to day. I'm tempted.
