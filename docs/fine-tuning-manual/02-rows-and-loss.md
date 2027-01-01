# 2. What a training row teaches

A language model does one thing. It reads some tokens and gives a probability to every possible next token. Fine-tuning shows
it rows, and changes the weights so that the right next token becomes more probable.

Most failed fine-tunes fail here, in the row, and not in the math. So look at one row closely.

![One training row. Prompt tokens are marked -100 and are not scored. Answer tokens and the end-of-turn token are scored. Cutting the front removes the instructions. Cutting the end removes the stop token.](figures/row.svg)

## The loss, in one paragraph

For each position, the model predicts the next token. The **loss** is the negative logarithm of the probability that it gave to
the right one. A probability of 1 costs 0. A probability of 0.5 costs 0.69. A probability of 0.01 costs 4.6. Training lowers the
average over the positions that count.

"The positions that count" is your choice. You normally want to teach the answer and not the question, so you **mask** the prompt.
In PyTorch, a label of `-100` means "do not score this position". In short, as [`code/tinylab.py`](code/tinylab.py) does it:

```python
labels = [-100] * len(prompt_ids) + answer_ids + [-100] * padding
```

Is masking always needed? No. On the practice model it made almost no difference (100.0% with a mask and 99.9% without, three seeds each). The QLoRA paper tested it on
four datasets and found a small gain from scoring only the answer: 38.6 against 37.5 on a public exam. Mask by default,
because long prompts would otherwise dominate the average.

## The chat template is part of the row

A chat model never sees your list of messages. A **chat template** turns the list into one string with special tokens around each turn.
Use the same template in training and in use. A different space or a missing tag is a different prompt.

Two template mistakes are common:

- **The stop token is missing.** If no scored token says "I am finished", the model learns to keep going.
- **The config names a different stop token.** In the astcss project, Qwen3.5's config named `<|endoftext|>`, but a chat turn
  ends with `<|im_end|>`. The model stopped correctly and the generation loop ran on. The cure was to stop on both.

## The quiet killer: truncation

Every trainer has a length cap. Rows longer than the cap are cut, and the cut is silent. What you lose depends on the end that is cut.

[`code/what_truncation_does.py`](code/what_truncation_does.py) gives 600 good practice rows, each 12 to 22 tokens long, to the TRL library's `SFTTrainer` with three caps:

```
cap 32: kept 600 of 600 rows; 600 rows still teach the model to stop
cap 16: kept 600 of 600 rows; 318 rows still teach the model to stop
cap 12: kept 426 of 600 rows; 86 rows still teach the model to stop
```

At a cap of 16, every row is still there and nearly half have lost their stop token. At a cap of 12, the trainer has also dropped 174
rows, because nothing was left to score. In TRL 1.21 the default cap is 1,024 tokens, and it keeps the start of the row.

The astcss project met the opposite case. Its own trainer kept the end of each row. Its system card (a page of instructions sent with every request) had a median of 1,435 tokens and
the cap was 1,024, so **all 11,550 rows** of one dataset lost the front of their instructions. The log said so, and nobody saw it:

```
train rows 11550 (median 1024 tokens, max 1024)
```

A median equal to the cap means that at least half of the rows were cut. With the cap at 2,048, the score on held-out rows rose by about 7 points (one run each). It did not rescue the
project, which had a second problem in its data. Chapter 8 returns to that.

> **Warning.** Print the longest row, the median row and the cap before every run. If more than a handful of rows are over the cap,
> stop. The recipe in chapter 7 refuses to start.

## Read one row before every run

Decode the tokens that will be scored, and read them. This takes two lines, and it catches a bad mask, a bad template and a bad cap at once:

```python
row = trainer.train_dataset[0]
print(tok.decode([t for t in row["labels"] if t != -100]))
```

On the practice row `rvs:jhhch=idiia$` it prints `idiia$`: the answer, the stop token, and nothing else. If yours shows a piece of the question or no stop token, fix that first. Look
also for an empty "thinking" block, which some chat templates add before each answer.

## Try it

1. Run `python what_truncation_does.py`. Change the caps to 20 and 14, and predict the counts before you look.
2. Run `python compare_methods.py --method lora --no-mask`. Then think of a dataset where the prompt is 50 times longer than
   the answer. Why might masking matter more there?

Next: [LoRA from scratch](03-lora.md)
