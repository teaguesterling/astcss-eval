# 8. astcss: when six seeds change the story

**Task.** Turn "functions that never call anything" into `.fn:not(:has(.call))`. The output is a selector, in the style of CSS, that the
[sitting_duck](https://github.com/teaguesterling/sitting_duck) engine runs over source code.

**Why fine-tune.** The language is small, strict and almost unknown to general models. The target was a model small enough to run on a desktop card or a small device. Answers can be checked by running them.

**Sources.** Everything here comes from this repository. [`FINDINGS.md`](../../FINDINGS.md) is the lab notebook. It corrects itself as it goes, so this chapter uses its latest entry on each question.

## The setup

| | |
|---|---|
| Base model | Qwen3.5-0.8B, 16-bit weights |
| Method | LoRA, rank 16, `alpha` 32, all linear layers: 10.8 million numbers to train |
| Rows | 2,205 at first, and 16,288 in the final recipe, in nine programming languages |
| Prompt | A one-page vocabulary card for the language, and then the request |
| Scorer | Run the selector. It is correct if it returns the same matches as the reference |
| Hardware | One RTX 2080 Ti with 11 GB |

## The small model became useful

On the first 108-question suite, the 0.8B model scored 0.0% without the card and 26.9% with it. Fine-tuned on the first 2,205 rows, with the card, it averaged 81.1% over five seeds.

The card still mattered. The published version was always trained with it, and it scores zero without it. **A model that has only seen its prompt depends on its prompt.** If you plan to ship
without the long prompt, train without it.

## Then the results stopped agreeing

For some weeks the project ran one seed for each idea, and it built explanations for the differences. A new card seemed to cost 3.6 points. The new pairs seemed to make the model fragile: it lost 6.7 points when questions were reworded, and the older recipe lost none. Five different causes were
proposed, tested and rejected.

Then it ran both recipes with six seeds each. The older recipe alone scored anything from 67.5% to 79.1%, with nothing changed but the seed. The best of those six was seed 18, which every earlier experiment in that line had used. **The whole line of work had been built on its luckiest seed.**

With six seeds, *both* recipes lose about 4 points on reworded questions, and the difference between them is under 1 point. The new pairs had not made the model fragile. Five explanations had been tested for a difference that was not there.

The notebook had also reported that the small model beat a commercial model, Claude Haiku 4.5, by 5.6 points on `holdout`. That was seed 18 too. Over six seeds, the recipe with the new pairs averages 74.0%, against one Haiku run at 74.7%. The fair reading is "about level".

> **The lesson.** One run gives you an anecdote. The cheapest experiment in any project is to run the same thing twice.

## What survived

**The new pairs.** They covered parts of the selector language that no earlier row had used. They raised the matching suite by 71 points with one pass over the data and by 74 points with two. Six seeds
agree, twice. Nothing else in the notebook is as certain.

**A second pass steadies the noisy suites.** It cut the standard deviation between seeds on `holdout` from 4.42 to 2.64 points, and it did the same on the two suites made from `holdout`. On the two quiet suites, the spread went up a little. Six seeds make this likely and not certain.

**A bigger model buys two things.** Six seeds of a 4B model were compared with six seeds of the 0.8B, with the same rows and the same precision:

| Suite | 0.8B | 4B | Difference |
|---|---|---|---|
| New vocabulary (`eval_vocab`) | 85.0% | 84.7% | Inside the noise |
| Unseen repositories (`holdout`) | 75.7% | 75.8% | Inside the noise |
| The same, reworded (`holdout_rw`) | 72.8% | 72.7% | Inside the noise |
| Hard structural questions (`eval_t5`) | 81.1% | 88.3% | **+7.1** |
| The same as `holdout`, misspelled (`holdout_noise`) | 63.4% | 72.7% | **+9.4** |

If your requests are clean and simple, ship the small one. If people type on a phone, or ask hard structural questions, the larger one may earn its cost.

## Three faults worth stealing

**Every row was cut.** The 11,550-row edit dataset of chapters 2 and 6 was trained with a cap of 1,024 tokens, and every row was longer. The first report blamed the data. The second withdrew that and blamed the cut. A new run with a longer cap showed that both were partly right:
the cut had cost about 7 points, and the data was still wrong for the task. *Fix the known fault first, and then draw the conclusion.*

**The merge did nothing.** A merged model was written with no error, only a warning. It was identical to the base model. The script had loaded the base through a different class, the layer names did not match, and all 372 adapter tensors were ignored. The project now compares the merged weights with the base and stops if they
are equal. So does this manual's recipe.

**The filter left a fingerprint.** The rule "1 to 50 matches" kept useless rows out. It also refused correct rows that returned more than 50, so the writers of one batch narrowed those questions to a single class to pass. On a later test, the model named a class that the question had not
mentioned, and the class came from a training fixture. That is one example and not a count, but the route is clear. *Your filter is part of your data.*

## What you can reuse

- A scorer that runs the answer
- Rules that remove a piece and check that the result changes
- A paired, six-seed test for any claim that you plan to publish
- A notebook that keeps its mistakes, with the correction beside them

## Try it

1. Open [`FINDINGS.md`](../../FINDINGS.md) and search for "CORRECTION". Choose one. What check, made earlier, would have prevented it?
2. In `code/seed_noise.py`, compare one seed of each recipe and not six. For how many of the 36 possible pairs does the recipe with the new pairs look *worse* on `holdout`? ([Answer](reference.md#answers))

Next: [Goat: teach the steps, not only the answer](09-goat.md)
