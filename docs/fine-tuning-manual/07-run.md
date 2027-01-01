# 7. Run it

You have an eval, a baseline and checked rows. Now the run is mostly a matter of not fooling yourself.

The full script is [`code/recipe_qlora.py`](code/recipe_qlora.py). Test it on the practice model first. Building the model takes about two minutes on a laptop, and the recipe takes less than one:

```sh
python tinylab.py 3000           # skip this if you have done it
python recipe_qlora.py --smoke
```

The libraries print progress bars and warnings around the lines shown below. One warning says "Failed to load CPU gemm_4bit_forward" and suggests `trust_remote_code=True`. Ignore it, and do not set that option. It only means that a faster CPU routine was not downloaded.

Three Hugging Face libraries share the work. `transformers` loads the model. **PEFT** adds, saves and merges adapters. **TRL** runs the training loop.

Then run it on your own data. These commands have **not** been run for this manual, because they need a GPU:

```sh
python recipe_qlora.py --base Qwen/Qwen3.5-0.8B --train train.jsonl --val val.jsonl \
    --out out/run1 --max-len 1024 --epochs 2 --seed 1 --quant none
python score.py --model out/run1/merged --eval eval.jsonl
```

This small model fits in 16 bits on most cards, so the command uses plain LoRA. For a larger one, leave out `--quant none` and you get QLoRA.

`val.jsonl` holds the validation rows from [chapter 5](05-measure.md): a few hundred rows that you kept out of training, split by source. Each line of the files is one row:

```json
{"prompt": [{"role": "system", "content": "..."}, {"role": "user", "content": "calls to sleep"}],
 "completion": [{"role": "assistant", "content": ".call#sleep"}]}
```

## What the script does

**1. It refuses rows that do not fit.**

```
rows 600   tokens: median 16, p99 22, max 22   over the 32 cap: 0 (0.0%)
```

It stops on the first row over the cap. If you have looked at the long rows and decided to lose them, `--allow-cut 0.01` lets 1% through.

**2. It loads the base model and adds an adapter to every linear layer except the last, which produces the words.**

```python
trainer = SFTTrainer(
    model=load_base(args.base, args.quant, cpu=args.smoke),
    processing_class=tok,
    train_dataset=train,
    eval_dataset=val,
    peft_config=LoraConfig(r=args.rank, lora_alpha=2 * args.rank, lora_dropout=0.05,
                           target_modules="all-linear", task_type="CAUSAL_LM"),
    args=SFTConfig(...),
)
```

Rows with `prompt` and `completion` tell TRL to score only the completion. Older guides call `prepare_model_for_kbit_training` first. With the versions used here, `SFTTrainer` handles a 4-bit model
itself. Call that function yourself if you write your own training loop, as [`code/compare_methods.py`](code/compare_methods.py) does.

**3. It prints the scored part of one row.** Read it. If it is not exactly the answer and the stop token, press Ctrl-C.

```
row    'rvs:jhhch=idiia$'
scored 'idiia$'
```

**4. It trains, merges the adapter on the CPU, and proves that the merge was applied** ([chapter 11](11-ship.md)).

```
adapter on the 4bit base: 97.7% on 300 held-out rows
adapted layers 21, matrices that changed 21 of 23, largest change seen 0.061
merged model:            96.7% on 300 held-out rows
```

## First settings

Start with the middle column. Change one thing at a time, and only when a measurement asks for it.

| Setting | Start here | Change it when |
|---|---|---|
| Rank | 16 | Training loss stays high with many rows. Try 64 |
| `alpha` | 2 × rank | Rarely. Tune the learning rate instead |
| Layers | `all-linear` | Rarely |
| Learning rate | 2e-4 | Loss jumps: halve it. Loss hardly moves: double it |
| Rows for each step | 16 | Memory is short. Use a smaller batch and more **accumulation**, which adds up several batches before one step. Keep the product at 16 |
| Passes over the data (epochs) | 2 | The eval is still rising, or seeds still disagree |
| Dropout: the share of adapter inputs that are switched off at random | 0.05 | The set is small and the eval falls while training loss falls |

The three examples show how much room there is. All of them worked:

| | astcss 0.8B | Goat 7B | Guanaco 7B |
|---|---|---|---|
| Base weights | 16-bit | 8-bit | 4-bit NF4 |
| Rank, `alpha` | 16, 32 | 64, 64 | 64, 16 |
| Layers | All linear | Attention only | All linear |
| Learning rate | 2e-4 | 3e-4 in the paper, 1e-4 in the README | 2e-4 |
| Rows for each step | 16 | 128 | 16 |
| Training rows | 16,288 | About 1 million | 9,209 |
| Length | 2 epochs, 2,036 steps | 1 epoch | 1,875 steps, about 3 epochs |

Check your own arithmetic in the same way: `16,288 rows × 2 epochs ÷ 16 rows for each step = 2,036 steps`. If the trainer prints another number, one of your beliefs is wrong.

## Does it fit?

Memory follows the length of a row. So run ten steps with your **longest** rows, and not with the first ones:

```sh
python recipe_qlora.py ... --longest-first --max-steps 10
```

The script prints the peak memory. If the run does not fit, try these in order:

1. Turn on gradient checkpointing. The recipe already does.
2. Use a smaller batch and more accumulation steps.
3. Use a shorter cap, if your rows allow it.
4. Use 4-bit weights.
5. Use a smaller model.

Check that the card is empty before you start. The astcss project lost five of six queued runs in four minutes, because a test was still holding the memory. The queue logged each failure and
moved on to the next one.

## How long does it take?

These are measurements from the astcss notebook, on one 11 GB card from 2018 (an RTX 2080 Ti), at rank 16 with 2,205 rows:

| Model | Base weights | Time for one epoch | Peak memory |
|---|---|---|---|
| 0.8B | 16-bit | 27 minutes | 1.8 GiB |
| 2B | 16-bit | 27 minutes | 4.1 GiB |
| 4B | 4-bit | 49 minutes | 3.8 GiB |
| 9B | 4-bit | About 75 minutes (from a short test) | 8.5 GiB |

Time grows with the number of rows and with their length. Multiply by your seeds before you plan your week: two recipes, six seeds and 30 minutes each is six hours.

## Three cheap rehearsals

1. **Overfit 20 rows.** Train on them until the loss is almost zero, and then ask the same 20 questions. If the model cannot repeat them, the fault is in your code or template, and more data
   will not help.
2. **Score the base model with `score.py` and with your real server code.** The two must agree. If they do not, the prompts differ, and every later comparison is false.
3. **Do a short run from start to finish.** Train for a few minutes, merge, load and score. Most surprises are at the end, so meet them on day one.

## Read the log

| You see | It usually means |
|---|---|
| Loss falls fast and then slowly | Normal |
| Loss is `nan`, or steps are skipped | A number type that overflows. Use `bfloat16`, or lower the rate |
| Loss falls and the adapter does not change | Steps are being skipped. Compare the saved adapter with its starting values |
| Median length equals the cap | At least half of your rows are cut |
| Training loss falls and validation loss rises | The model is memorizing. Stop earlier or add rows |

## Validation loss is not the result

Validation loss asks how probable the right tokens were. Your eval asks whether the answer was right. They often agree within one run. They can disagree between runs: in one astcss comparison, a 9B model had the lower
validation loss at both epochs, and at the last epoch it did not score higher than a 4B model (one run each).

Use the loss to notice a broken run. Use the eval to choose a model.

## Try it

1. Run `python recipe_qlora.py --smoke` with two other seeds (`--seed 2`, `--seed 3`). How far apart are the scores?
2. Run `python compare_methods.py --method lora --rows 20`. In the output, `seen` is the score on its own training rows and `new` is the score on unseen rows. What do the two numbers tell you? ([Answer](reference.md#answers))

Next: [astcss: when six seeds change the story](08-astcss.md)
