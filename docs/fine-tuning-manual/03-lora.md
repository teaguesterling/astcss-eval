# 3. LoRA from scratch

Full fine-tuning changes every weight. For each weight it also keeps a gradient and two running averages for the optimizer. In
32-bit numbers that is 16 bytes for each parameter, or 112 GB for a model with 7 billion, before it has read a single token.

LoRA ([Hu et al., 2021](https://arxiv.org/abs/2106.09685)) freezes the model and trains a small correction beside it.

![A large frozen matrix W, plus a scale times a tall thin matrix B and a wide flat matrix A.](figures/lora.svg)

## The idea

Most of a transformer's weights sit in matrices that turn one vector into another: `y = W x`. LoRA replaces that with

```
y = W x + (α / r) · B (A x)
```

`A` squeezes the input down to `r` numbers, and `B` spreads those numbers back out. The product `B A` has the same shape as `W`, but
it can only make changes of **rank** `r`. That means it can only push the output along `r` directions.

For a 1024 × 1024 matrix, `W` has 1,048,576 numbers. With a rank of 16, `A` and `B` together have 32,768, about 3%.

Why should so small a change be enough? The authors' hypothesis is that the change a model needs for a new task is simple, even when the model is not.
That is a claim about tasks, so it can fail. See "When LoRA is not enough" below.

## Twenty lines

From [`code/lora_from_scratch.py`](code/lora_from_scratch.py):

```python
class LoRALinear(nn.Module):
    def __init__(self, base, r=8, alpha=16):
        super().__init__()
        self.base = base.requires_grad_(False)
        self.A = nn.Parameter(torch.empty(r, base.in_features))
        self.B = nn.Parameter(torch.zeros(base.out_features, r))   # zero, so training starts at the base
        nn.init.kaiming_uniform_(self.A, a=math.sqrt(5))
        self.scale = alpha / r

    def forward(self, x):
        return self.base(x) + (x @ self.A.T @ self.B.T) * self.scale
```

Run the script and it checks four facts:

```
1. Before training, the adapter changes nothing: max difference 0
2. First step: gradient on A 0, gradient on B 0.4
   After 400 steps the new skill scores 100.0%
3. The change to a 128x128 matrix has rank 8: singular values 1.23 0.41 0.19 0.13 0.11 0.07 0.07 0.03 0.00 0.00
4. Merged into plain weights: max difference 3e-05, and the merge moved the weights by up to 0.06
```

1. **`B` starts at zero**, so the new model starts as an exact copy of the old one.
2. **`A` cannot move on the first step**, because its gradient passes through `B`. This is why `A` must start random. If both started at zero,
   neither could ever move.
3. **The change really has rank 8.** The ninth singular value is zero. The first few are much larger than the rest, so this task needs few directions.
4. **You can fold the change into `W`** and delete the adapter. The merged model costs nothing extra to run.

Your numbers will differ, because they depend on the processor and on the number of threads. The four facts will not.

## Four settings

**Rank `r`.** More rank is more room. The astcss project used 16, Goat and Guanaco used 64. The QLoRA paper reports that rank did not
affect the final score when every linear layer had an adapter. On the practice model, a rank of 1 was enough. Start at 16.

**`alpha`.** The correction is multiplied by `alpha / r`. The LoRA paper says that tuning `alpha` is roughly the same as tuning the learning rate, so
choose one and tune the other. Keep the ratio in mind when you copy settings. The three examples here used ratios of 2, 1 and 0.25, so their learning rates
do not transfer directly.

**Which layers.** The LoRA paper adapted only the attention matrices. Later work found that this is often too few. The QLoRA paper needed adapters on
all linear layers to match full fine-tuning. [LoRA Without Regret](https://thinkingmachines.ai/blog/lora/) reports that
attention-only adapters did worse, even with the same number of parameters. Use `target_modules="all-linear"`.

**Learning rate.** LoRA usually wants a higher rate than full fine-tuning. LoRA Without Regret found about 10 times higher in its tests.
`2e-4` is a common first value, and both astcss and Guanaco 7B used it.

## When LoRA is not enough

[LoRA Learns Less and Forgets Less](https://arxiv.org/abs/2405.09673) compared the two methods on programming and mathematics. At common ranks, LoRA learned clearly
less than full fine-tuning. It also kept more of the base model's other abilities. LoRA Without Regret found no gap while the dataset was
small enough for the adapter to hold, and a gap beyond that.

The two results fit together. Use LoRA to teach a behavior from thousands of rows. Think again if you want to teach a new field from billions of
tokens.

## LoRA does not protect old skills by itself

It is tempting to read "forgets less" as "forgets nothing". Here is a test. The practice model knows four skills perfectly. We teach it a fifth, with 1,000
rows of the new skill only, and then we test all five. QLoRA is LoRA with a compressed base model, and the next chapter explains it. Each score is the mean of three seeds:

| Method | New skill | Four old skills |
|---|---|---|
| Base model | 0% | 100% |
| Full fine-tuning | 99.7% | 5.3% |
| LoRA, rank 8 | 100.0% | 1.7% |
| QLoRA, rank 8 | 100.0% | 1.5% |
| QLoRA, rank 1 | 99.9% | 25.9% |
| QLoRA, rank 8, one row in four from the old skills | 99.9% | 99.9% |

Do not use this table to rank the methods, because the adapters used a learning rate ten times higher than full fine-tuning did. Read it from top to bottom: every method forgot.

With an adapter, the old skills are still in the base weights. Switch the adapter off and they return. But with it on, the model applies the new skill to
everything, because no row ever told it when *not* to. After full fine-tuning there is nothing to switch off.

This is a practice model with a narrow task, so the collapse is extreme. The cure is ordinary, and it is the last line: **mix in rows for what you want to keep.**
Then test for it. A model that gained on your eval may have lost something that your eval does not ask about.

## Try it

1. In `lora_from_scratch.py`, start `B` random instead of zero. What does line 1 print now? What happens to the score?
2. Run `python compare_methods.py --method lora --mix-old 0.05`. How few old rows are enough? ([Answers](reference.md#answers))

Next: [QLoRA: a 4-bit base model](04-qlora.md)
