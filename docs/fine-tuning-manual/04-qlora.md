# 4. QLoRA: a 4-bit base model

LoRA removes the cost of training the big matrices. You must still hold them in memory. At 16 bits, a model with 7 billion parameters takes
14 GB before you start.

QLoRA ([Dettmers et al., 2023](https://arxiv.org/abs/2305.14314)) stores the frozen matrices in 4 bits and trains LoRA adapters on top. The adapters stay in 16 or 32 bits.
This works because nobody needs to update the 4-bit numbers. They are only read.

## How to store a number in 4 bits

Four bits can name 16 things, so each weight becomes one of 16 levels. Three choices make this good enough to train on.

**One scale for each small block.** Take 64 weights. Divide them by the largest one, so that they all lie between -1 and 1. Store that largest value once.

**Levels where the weights are.** Weights in a block look roughly like a bell curve: many near zero and few at the edges. **NF4** (4-bit NormalFloat)
takes its levels from the quantiles of a bell curve, so they crowd near zero. One level is exactly zero.

![Sixteen NF4 levels crowd near zero under a bell curve. Sixteen even levels do not.](figures/nf4.svg)

**A second pass over the scales.** One 32-bit scale for 64 weights costs half a bit for each weight. **Double quantization** stores the scales in 8 bits
too, which cuts that cost to 0.127 bits.

[`code/nf4_by_hand.py`](code/nf4_by_hand.py) builds all of this from the definition and compares it with the `bitsandbytes` library:

```
NF4 levels: -1.0000 -0.6962 -0.5251 -0.3949 -0.2844 -0.1848 -0.0910 0.0000 0.0796 0.1609 0.2461 0.3379 0.4407 0.5626 0.7230 1.0000
relative error, NF4        0.092
relative error, even steps 0.101
largest difference from bitsandbytes: 1.5e-08 (weights are about 2e-2)
bits per weight: 4.500, or 4.127 with double quantization
```

The hand-made version matches the library to rounding error. NF4 beats even steps by about a tenth on bell-shaped weights, which is useful and not
magic. Each weight is still off by around 9% of a typical weight. The matrix is rougher, and the adapter trains around it.

## What happens on each step

1. Read a block of 4-bit weights and turn it back into 16-bit numbers.
2. Compute `W x`, add the adapter's part, and throw the 16-bit copy away.
3. On the way back, compute gradients for `A` and `B` only.

Step 1 is extra work, so QLoRA saves memory and costs time.

## Where the memory goes

The QLoRA paper measured a 7-billion-parameter LLaMA at batch size 1:

| Part | Memory |
|---|---|
| The 4-bit base model | 5,048 MB |
| Values kept for the backward pass (input gradients) | 567 MB |
| The same, with gradient checkpointing | 18 MB for each sequence, on average |
| The LoRA adapters, at 0.2% of the model's weights | 26 MB |

The first lesson is to turn on **gradient checkpointing**. It discards intermediate values and computes them again when needed.

The second is about rank. Small adapters are almost free. Large ones are not, because each trained number also needs a gradient and two running averages. Count 16 bytes for each in 32-bit training. Rank 64 on every layer of a 7B model is about 160 million numbers, or 2.6 GB. Rank 16 is about a quarter of that.

The simple sum "7 billion × 4.127 bits" gives 3.6 GB, and the measured base model is larger. Some parts of a model are not quantized, such as the embeddings. Use the sum as a lower
limit, and then measure.

## Does it cost accuracy?

The paper compared 4-bit and 16-bit bases on a knowledge test (MMLU, a public multiple-choice exam), over four model sizes and two datasets. The means were 53.1 for NF4 with double quantization and 53.0
for 16-bit. The authors also say what they did not show: they could not afford to compare QLoRA with *full* 16-bit fine-tuning on the 33B and 65B models.

On the practice model, LoRA and QLoRA both scored 100.0%. That task is too easy to show a small difference, so count it only as a check that the code
works.

## Do you need the Q?

Use 4 bits when the model does not fit otherwise. If it fits, plain LoRA is simpler and faster, and it avoids a mismatch when you merge ([chapter 11](11-ship.md)).

The astcss project worked on a card with 11 GB. It used NF4 for its 9B model, and for its 4B model in the early stages. Its 0.8B model takes about 1.6 GB in 16 bits, so it trained that one with no quantization. Its
later six-seed results are therefore LoRA and not QLoRA. Its trainer makes this one flag, `--quant 4bit` or `--quant none`, and the recipe in chapter 7 does the same.

> **Warning.** Compare like with like. The same project once compared a 4-bit 9B with a 16-bit 0.8B. That test changed the size and the precision together, so it could not say which
> one mattered.

## The configuration

```python
bnb = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
)
```

`compute_dtype` is the type for step 1. Use `bfloat16` if your card supports it. `float16` has a smaller range, and it can overflow. The QLoRA authors' own
README warns that with `fp16` only 80% of their 7B LLaMA runs finished without an error. The astcss project got Qwen models to train in `float16` only
after it removed the usual loss scaler (a trick that multiplies small `float16` gradients so that they do not vanish), and its first Gemma-3 run produced an invalid gradient on every step.

## Try it

1. In `nf4_by_hand.py`, change the block size from 64 to 1024. What happens to the error, and why?
2. Put one weight of `1.0` into the first block. Every other weight in that block is near 0.02. What do they become? This is why blocks are small. ([Answers](reference.md#answers))

Next: [Build the eval first](05-measure.md)
