# Checklist, glossary and sources

## Checklist

**Before the dataset**

- [ ] I wrote down the bar: the score that would be useful.
- [ ] I have an eval, and I wrote its questions from real use.
- [ ] I locked half of it away.
- [ ] I scored the scorer on answers that I know.
- [ ] I scored my best prompt. It is below the bar.

**Before the run**

- [ ] A machine has checked every row that a machine can check.
- [ ] No test question, and no rewording of one, is in the training set.
- [ ] I counted the rows for each case. No important case has zero.
- [ ] No row is longer than the cap, or I looked at the ones that are.
- [ ] I decoded the scored tokens of one row and read them.
- [ ] The model can repeat 20 rows after a short run.
- [ ] I wrote down what I expect, and what would prove me wrong.

**After the run**

- [ ] I compared the recipes with the same seeds: two for a very large gain, five or six for a small one.
- [ ] For a small gain, the paired `t` passes the test in chapter 5.
- [ ] I tested old skills as well as new ones.
- [ ] I read at least 20 failures.
- [ ] The merged weights differ from the base.
- [ ] I scored the merged model on the locked questions, in the format that I ship, on the real server.
- [ ] The model card says what the model cannot do.

## Glossary

| Term | Meaning in this manual |
|---|---|
| **Accumulation** | Adding up the gradients of several small batches before one step |
| **Adapter** | The small trained matrices that LoRA adds to a frozen model |
| **Base model** | The model that you start from |
| **Chat template** | The rule that turns a list of messages into one string |
| **Double quantization** | Storing the scales of a 4-bit model in 8 bits as well |
| **Dropout** | Switching off a random share of inputs during training, to reduce memorizing |
| **Epoch** | One pass over all training rows |
| **Eval** | A fixed set of questions with a fixed way to score them |
| **Full fine-tuning** | Training every weight of the model |
| **Gradient checkpointing** | Discarding values and computing them again, to save memory |
| **LoRA** | Low-rank adaptation: training a small correction beside frozen weights |
| **Loss** | The negative logarithm of the probability given to the right token |
| **Mask** | To mark tokens that are not scored |
| **Merge** | To add the adapter into the base weights |
| **MMLU** | A public multiple-choice exam for language models |
| **NF4** | A 4-bit format whose levels follow a bell curve |
| **PEFT** | The Hugging Face library that adds, saves and merges adapters |
| **QLoRA** | LoRA on a base model that is stored in 4 bits |
| **Rank** | The number of directions in which an adapter can change a layer |
| **Row** | One training example: a prompt and its answer |
| **Seed** | The number that fixes the random choices of a run |
| **Step** | One update of the weights, after a fixed number of rows |
| **System card** | In astcss, the page of vocabulary that is sent with every request |
| **Token** | A piece of text that the model reads or writes as one unit |
| **TRL** | The Hugging Face library that runs the training loop |
| **Validation rows** | Rows kept out of training, used to watch the loss |

## The code

| File | What it does | Time on 4 CPU cores |
|---|---|---|
| [`tinylab.py`](code/tinylab.py) | Builds the practice model | 2 minutes |
| [`what_truncation_does.py`](code/what_truncation_does.py) | Shows what three length caps remove | Under 1 minute |
| [`lora_from_scratch.py`](code/lora_from_scratch.py) | LoRA by hand, and four checks | 1 to 2 minutes |
| [`nf4_by_hand.py`](code/nf4_by_hand.py) | NF4 by hand, compared with `bitsandbytes` | Seconds |
| [`compare_methods.py`](code/compare_methods.py) | Full, LoRA or QLoRA training, one run | Under 1 minute |
| [`score.py`](code/score.py) | Scores any model on an eval file | Depends on the model |
| [`merge.py`](code/merge.py) | Merges an adapter and checks it | Seconds here. Minutes for a real model |
| [`sweep.sh`](code/sweep.sh) | The 39 practice runs quoted in chapters 2, 3, 4 and 6 | 5 to 10 minutes |
| [`goat_rows.py`](code/goat_rows.py) | Writes and checks arithmetic rows | Seconds |
| [`seed_noise.py`](code/seed_noise.py) | Seed tables from this repository's runs | Seconds |
| [`judge_order.py`](code/judge_order.py) | Tests a judge for order, on the QLoRA ratings | Seconds |
| [`recipe_qlora.py`](code/recipe_qlora.py) | The full recipe. `--smoke` needs no GPU | Under 1 minute with `--smoke` |
| [`smoke.py`](code/smoke.py) | The practice data and tokenizer for the recipe | Seconds |
| [`make_figures.py`](code/make_figures.py) | Redraws the figures | Seconds |

## Answers

These cover the exercises with a result to compare. Your numbers on the practice model will differ a little.

**Chapter 2, exercise 1.** At a cap of 20, all 600 rows are kept and 509 still have a stop token. At 14, all 600 are kept and 212 still have one.

**Chapter 3, exercise 1.** Line 1 now prints a difference of about 20 and not 0, because a large random change was added to every layer. Training does not recover: the new skill scored 0.6%. A zero start is not a detail.

**Chapter 3, exercise 2.** With 2% old rows, the old skills scored 94.8%. With 5% they scored 99.4%. Without any, they scored 0.6%. One seed each. A few reminders do most of the work, at least for this model.

**Chapter 4, exercise 1.** The NF4 error rises from 0.092 to 0.105. The largest of 1,024 weights is bigger than the largest of 64, so the levels are spread over a wider range.

**Chapter 4, exercise 2.** Of the 64 weights, 61 become exactly 0 and 2 become 0.0796. Only the large one survives. One outlier spoils its block, and a small block limits the damage.

**Chapter 5, exercise 1.** Run more seeds. The test needed 2.57, so you cannot claim it. Five suites were tested, so one value near the line is not surprising. Nor can you drop it, because a real gain of 3 points would look like this. Decide how many seeds you will add *before* you
see them.

**Chapter 7, exercise 2.** The model scored 100% on its 20 training rows and about 10% on unseen rows. Your code works, because the model can learn what it is shown. You need more rows, and not more training.

**Chapter 8, exercise 2.** 16 of the 36 pairs, with one pass over the data. A single pair of runs is close to a coin toss here.

**Chapter 10, exercise 1.** Yes. When GPT-4's own answer was one of the two, the first answer won both times in 6.8% of pairs. For all other pairs it was 23.9%. Order matters most when the choice is close, and a close choice is when you need a judge.

**Chapter 11, exercise 2.** The first merge scored 100% and the second scored 0%. The second merge adds the same change again, so every layer goes too far. The check passes because every layer did change. It tests that a merge was applied, and only an eval tests that the model is right.

## Sources

Read in December 2026. Papers were read through a tool that extracts text, so check a figure at its source before you quote it.

**Methods**

- Hu et al. (2021). [LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685)
- Dettmers, Pagnoni, Holtzman and Zettlemoyer (2023). [QLoRA: Efficient Finetuning of Quantized LLMs](https://arxiv.org/abs/2305.14314), and [the repository](https://github.com/artidoro/qlora) (MIT license), commit `7f4e95a`
- Biderman et al. (2024). [LoRA Learns Less and Forgets Less](https://arxiv.org/abs/2405.09673)
- Thinking Machines Lab (2025). [LoRA Without Regret](https://thinkingmachines.ai/blog/lora/)

**Examples**

- astcss: [`FINDINGS.md`](../../FINDINGS.md), [`SCHEMA.md`](../../SCHEMA.md), [`FOUNDATION.md`](../../FOUNDATION.md), [`tune/`](../../tune/) and `runs/` in this repository, and the [model card](https://huggingface.co/teaguesterling/qwen3.5-0.8b-astcss-t5)
- Liu and Low (2023). [Goat: Fine-tuned LLaMA Outperforms GPT-4 on Arithmetic Tasks](https://arxiv.org/abs/2305.14201), and [the repository](https://github.com/liutiedong/goat), commit `1a4a9e1`

**Libraries**

- Hugging Face [PEFT: Quantization](https://huggingface.co/docs/peft/developer_guides/quantization)
- Hugging Face [TRL: LoRA Without Regret](https://huggingface.co/docs/trl/main/en/lora_without_regret)
- The source code of the library versions in [`requirements.txt`](code/requirements.txt), for every statement about a default value

[Back to the contents](README.md)
