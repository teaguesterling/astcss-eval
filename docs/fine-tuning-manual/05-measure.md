# 5. Build the eval first

An **eval** is a fixed set of questions with a fixed way to score them. Build it before the dataset. It tells you whether to train, when to stop, and whether you improved
anything.

## Choose the strictest scorer that is fair

| Scorer | Use it for | Example here |
|---|---|---|
| **Run the answer** | Code, queries, selectors | astcss: a different selector that returns the same matches is correct |
| **Compare exactly** | Numbers, labels, short fixed answers | Goat |
| **Compare parts** | Forms and records. Score each field on its own | None of the three. A form with 9 of 10 fields right is not worth zero |
| **Ask a judge** | Open text | Guanaco. Test the judge first, as in [chapter 10](10-guanaco.md) |

Prefer a scorer higher in this table. A scorer that runs the answer does not punish a correct answer for being spelled differently.

Then score the scorer. Give it ten answers that you know are right and ten that you know are wrong.

[`code/score.py`](code/score.py) is a complete eval in 80 lines. It asks a model each question in a file, scores the answers, and saves them for you to read. Replace its `is_right` function with your own rule. Run it on the base model today, because that is your
baseline:

```sh
python score.py --model Qwen/Qwen3.5-0.8B --eval eval.jsonl
```

## Keep three piles apart

| Pile | What it is for | How often you look |
|---|---|---|
| **Training rows** | The model learns from them | Every run |
| **Validation rows** | Kept aside from the training rows. You watch the loss on them to spot a broken or overlong run. About 100 to 500 rows | Every run |
| **The eval** | Your questions, from real use, with your scorer. It decides what you keep | Every finished model |

Then split the eval in two. Work with the first half: read its failures and make new rows for the gaps. **Lock the second half away**, and score it only when you believe that you are finished.

The reason is simple. Each time you read a failure and fix it, you fit your data to those questions. After ten rounds the score is high partly because you studied the test. The locked half tells you how much of the gain is real.

## How many questions?

A score is an estimate, and its uncertainty depends on the number of questions. For a true score near 75%:

| Questions | One question is worth | Typical error from the sample alone |
|---|---|---|
| 55 | 1.8 points | ± 5.8 points |
| 100 | 1.0 points | ± 4.3 points |
| 320 | 0.3 points | ± 2.4 points |
| 1,000 | 0.1 points | ± 1.4 points |

The last column is one standard error, `sqrt(0.75 × 0.25 / n)`. On 55 questions, a gain of 2 points is one question. It is not a finding.

## The noise that people forget

Train the same recipe twice with a different random seed and you get two different models. The seed sets the order of the rows and the starting values of `A`. On paper it should not
matter.

It does matter. The astcss project trained one recipe with six seeds and scored a 320-question suite. The best seed scored 79.1% and the worst scored 67.5%. If you had run the worst one, made a useless change and then got the best one, you would have reported a gain of 11.6 points.

![Six seeds for each of two recipes on five suites. The recipes separate on eval_vocab only.](figures/seeds.svg)

## Compare in pairs

To test a change, run both recipes with the same set of seeds. Subtract seed by seed, and then look at the average difference and its spread. [`code/seed_noise.py`](code/seed_noise.py)
does this for one astcss change, using the run records in this repository. The project wrote 491 new question-and-answer pairs for parts of its language that no training row had covered. Did they help, and did they harm anything else?

The five suites ask about different things:

| Suite | Questions | What it asks |
|---|---|---|
| `eval_vocab` | 113 | The newly covered parts of the language |
| `holdout` | 320 | Code repositories that no training row touched |
| `holdout_rw` | 298 | Questions from `holdout`, asked in other words |
| `holdout_noise` | 317 | Questions from `holdout`, misspelled and mangled |
| `eval_t5` | 105 | Harder questions about how pieces of code relate |

```
One epoch
suite          without the pairs      with the pairs         paired difference
eval_vocab      10.9  (sd 1.83)        82.0  (sd 1.55)       +71.09  t  74.02  real
holdout         72.9  (sd 4.70)        74.0  (sd 4.11)        +1.04  t   0.47  inside the noise
holdout_rw      69.1  (sd 5.55)        69.4  (sd 2.61)        +0.22  t   0.12  inside the noise
holdout_noise   61.9  (sd 5.80)        62.5  (sd 4.38)        +0.58  t   0.26  inside the noise
eval_t5         82.9  (sd 0.85)        81.1  (sd 2.37)        -1.75  t  -1.75  inside the noise
```

`t` is the mean difference divided by its standard error. With six seeds, call a difference real only if `t` is above 2.57 or below -2.57. If you test many suites, expect an occasional false alarm,
and raise the bar.

"Inside the noise" does not mean "no effect". It means that this test could not have seen an effect smaller than about 3 to 6 points, depending on the suite.

## How many seeds?

For a rough plan, with `σ` as the standard deviation between seeds and `δ` as the smallest gain that you care about:

```
seeds for each recipe ≈ 16 × (σ / δ)²
```

This gives you about four chances in five of seeing a real gain of that size. With `σ` = 4.4 and `δ` = 3 points, that is about 35 runs for each recipe. This is the cautious plan, because it ignores the pairing. Almost nobody can pay that, so try to reduce `σ` first. In the astcss project, a second pass over the data cut `σ` on `holdout` from 4.42 to 2.64, averaged over both recipes. The
formula then gives about 13.

A practical minimum:

- **Two seeds of each recipe** before you believe a large gain. A gain of 70 points needs no more.
- **Five or six of each**, compared in pairs, before you claim a gain of a few points.
- **Look for large effects first.** They are cheap to see.

## Write the prediction first

Before the run, write one line: what you expect, and which result would prove you wrong. It takes a minute, and it stops you from finding a story in any table of numbers.

The astcss project wrote that a model five times larger would do better on its clean test suite. It did not: the difference was 0.16 points over six seeds. That failed prediction was the most useful result of the test, because it showed that size was not the limit there.

## Keep several suites

One number hides trade-offs. Useful suites are:

- **New cases** that you are trying to teach.
- **Unseen sources**, to test whether the skill transfers.
- **The same questions in other words.**
- **Dirty input**, with typing errors.
- **Old skills** that must not get worse.
- **Questions with no answer.**

And read the failures. Twenty wrong answers on one page will tell you more than the next training run.

## Try it

1. Run `python seed_noise.py`. Look at the two-epoch table. One suite has `t` = 2.51. What would you do next: claim it, drop it or run more seeds? ([Answer](reference.md#answers))
2. Work out `σ` for your own task with three seeds of one recipe. What is the smallest gain that you could see?

Next: [Build the dataset](06-data.md)
