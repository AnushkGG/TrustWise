# Future Directions (to think about)

Notes from discussing TrustWise with sir. Nothing here is decided yet. These are three
possible directions for the next phase. Pick one (or combine) later.

Where it would plug in today: the pipeline already has a `trust` stage
(`validate_structured_data()`) that scores sources by domain and proximity.
Any of the options below would add to or replace that stage with a learned
"real vs fake" judgement.

---

## Option 1: Validation model from existing GitHub repos

Use an existing open-source fake-news classifier (from GitHub) as a validation
model that labels each scraped item as **real** or **fake**.

- Find repos with trained models or training code (fake news detection, claim verification).
- Common public datasets they use: LIAR, FakeNewsNet, ISOT Fake News, FEVER.
- Run the model on each item after scraping and add its score to the trust score.

Pros: fastest to get working, no labelling needed.
Cons: those models are trained on other data (often old US political news), so
they may not match what my agents scrape.

## Option 2: Master agent

Add a master/supervisor agent that sits above the current agents.

- It reviews what the scraping agents return, cross-checks claims across
  sources and decides what is trusted before insights are generated.
- Could use the LLM (FreeLLMAPI) as the judge, with rules for agreement
  between independent sources.

Pros: fits the existing agent/orchestrator design, no training needed.
Cons: depends on LLM quality and cost per query, and is harder to measure.

## Option 3: Build my own dataset and train a model

My agents already scrape sites, so use that output to build a dataset.

1. Collect scraped items from `storage` (SQLite) over time.
2. Label them real/fake (manually, with fact-check sites, or LLM-assisted
   and then reviewed).
3. Train or fine-tune a model (start small, such as a BERT-style classifier, before
   fine-tuning an LLM).
4. Use it as the validation step in the `trust` stage.

Pros: most original, and the model matches my own data, which makes a strong project story.
Cons: labelling takes the most time, and I need enough labelled examples to be useful.

---

## Questions to answer before choosing

- What counts as "fake" for my use case: false claims, unreliable source, or clickbait?
- How much time do I have: weeks (Options 1 and 2) or months (Option 3)?
- How will I evaluate it (accuracy on a held-out set, comparison with the current trust score)?
- What compute do I have for training (local GPU, Colab, cloud)?
- Combination idea: start with Option 1 as a baseline, collect data while it
  runs, then move to Option 3 and compare.
