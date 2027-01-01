# 6. Build the dataset

The dataset is the work. The largest gains in this manual came from rows, and not from settings.

## Where rows come from

| Source | Good for | Watch for |
|---|---|---|
| **People write them** | Judgment, tone, open questions | Slow and costly. Two people will disagree |
| **Your own logs** | Real requests in real words | Private data, and answers that were wrong the first time |
| **A program writes them** | Anything you can compute | The rows cover only what the program covers |
| **A larger model writes them** | Variety of wording, drafts of answers | It repeats itself, and it is wrong with confidence |

The three examples use three of these. Volunteers wrote Guanaco's rows. A program wrote Goat's. Models drafted most of astcss's, and a program checked
them.

## Let a machine refuse bad rows

If you can check an answer by running something, do it for every row. A small, checked set beats a large, unchecked one, because the model will learn your mistakes as
faithfully as the rest.

The astcss project accepts an eval question only if all of these are true ([`SCHEMA.md`](../../SCHEMA.md)):

1. **It runs.** The selector executes without an error.
2. **The result is a sensible size.** It returns 1 to 50 matches, never zero and never everything.
3. **Every part matters.** Remove any one piece of the selector, and the result must change.
4. **Near misses fail.** At least two similar but wrong selectors must return something else.

Its training rows also had to run. Many of them skipped rule 4, and the project's own review lists that as a mistake.

Rule 1 alone is not enough. The engine silently ignores parts that it does not understand, so a wrong selector can run and return something. Rules 3 and 4 catch
that.

[`code/goat_rows.py`](code/goat_rows.py) shows the same habit for arithmetic. One function writes the worked steps. A second function shares none of that code, and recomputes everything. Then the script damages each row by one digit and checks it again:

```
rows accepted: 20000   rows refused: 0
the same rows with one digit changed, refused: 20000 of 20000
```

> **Tip.** The second line is the important one. A checker that has never refused anything may not be checking. The first version of this script accepted correct steps that did not lead to the answer, and only a reader who tried to fool it found that.

## Keep the test out of the training set

A model that has seen the question gives you a false score. Three habits prevent most leaks:

- **Split by source and not by row.** If one answer has four phrasings, all four go to the same side. The same is true for pages of one document and turns of one
  conversation.
- **Check for overlap by machine, and stop the build on a hit.** The astcss build does this, and its notes say that the check caught four real leaks in one session.
- **Hold out a whole part of the world.** One astcss suite uses code repositories that no training row touched. It shows whether the model learned the
  language or only the examples.

## How many rows?

It depends on how much of the behavior is new. So measure a curve: train on a quarter, a half and all of your rows, and look at the slope.

Here is the practice model learning one new skill, three seeds for each size:

| Training rows | Score for each seed | Mean |
|---|---|---|
| 10 | 0.4, 0.2, 0.0 | 0.2% |
| 30 | 88.2, 48.6, 71.2 | 69.3% |
| 100 | 98.8, 99.6, 99.2 | 99.2% |

Every one of these models scored 100% on its own training rows. Only unseen questions tell them apart.

Now look at the middle row. The same 30 rows gave 48.6% and 88.2%. Near the edge of "enough data", luck decides. One run there would have told you nothing.

On a real task, astcss trained a 9B model on three sizes, one run each: 579 rows scored 59.1%, 1,116 scored 68.1% and 2,205 scored 75.5%. The line was still going up, so
more rows were worth making.

## Coverage beats volume

Count what your rows *contain*, and not only how many there are.

The astcss language included parts that no training row used. The model scored about 11% on a suite for them. The project wrote 491 new pairs that used those parts. After its limits on repeats, they added 360 rows to a set of 15,928. The score rose to 82%, averaged
over six seeds. That was 2.3% more rows for 71 points.

- **Make a list of cases**, and count the rows for each. A zero in that list is your next job.
- **Limit repeats.** If "calls to X" has 57 pairs and a rare case has two, the model will see calls everywhere. astcss keeps at most 8 pairs for each combination of question
  pattern and answer shape.
- **Vary the wording.** Ask for short, long, polite, blunt and misspelled requests by name. The astcss notes record that four models, given no instruction about style, wrote almost no questions, although 45% of the project's original phrasings were
  questions.

## Match the real world

A dataset can be large, clean and wrong. The astcss project mined 11,550 rows of code edits from version history. The 0.8B model trained on them scored about 54% on held-out rows from the same mine. On 20 tasks written by hand it got none right. The same model with no training got 2. A 4B model went from 9 right to none, although a length cap had also damaged its rows. Each is one run on 20 questions,
so the numbers are rough. They all point the same way: the rows had taught the mine and not the task.

So write your test questions yourself, from real use, before you make training rows.

## Teach it to say no

If every row has an answer, the model learns that every question has one. In an astcss test with 33 impossible requests, the fine-tuned model invented an answer
33 times. The project then added 553 rows, 3.4% of the set, where the right answer was to decline. The model declined 26 of the 33, and it did not refuse any of 16
ordinary requests. Each side of that comparison is one run.

It did not learn a general idea of "impossible". On the kinds of impossible request that it had never seen, it declined 4 of 8. The same run also scored 9 points lower on ordinary held-out questions, and one run cannot
say whether the new rows, a changed prompt or the seed caused that.

Add ordinary rows next to the refusals, so that the model learns the border and not the word "no".

## Rights and privacy

- **Read two licenses:** one for the base model and one for the data. They are separate. The QLoRA code is under the MIT license, but the Guanaco models also need access to LLaMA and use within its license.
- **Check the terms of any model that writes rows for you.** Some limit what you may train.
- **Remove private data before training, and not after.** A model can repeat its rows. You cannot delete one row from finished weights.

## Write down what you built

Save a small file beside each dataset: the source of each row, the seed, the counts, the limits, the template and a hash of any long prompt. In three months you will compare two scores, and
this file will tell you whether you may.

## Try it

1. Run `python goat_rows.py`. Change `multiply` so that it writes a wrong step or leaves one out. How many rows does the checker refuse? Then try to write a bad row by hand that it accepts.
2. Take your own 20 questions from chapter 1. List the cases that they cover. Which case has none?

Next: [Run it](07-run.md)
