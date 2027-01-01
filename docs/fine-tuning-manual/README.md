# Fine-tuning small models: a hands-on manual

This manual takes you from "should I fine-tune at all?" to a merged model with an honest score.
It uses LoRA and QLoRA, the two methods that let one person do this on one graphics card.

It is for an engineer who can read Python and has not fine-tuned a model before.

If you want the ideas first, with sliders to move, open the [interactive primer](../fine-tuning-primer/index.html).
GitHub shows only its source, so clone this repository and open the file in a browser. The primer takes minutes. This manual
is the long version, and it has the code.

## Three fine-tunes, three lessons

| Example | Task | Where the rows came from | How an answer is scored | What it teaches |
|---|---|---|---|---|
| [astcss](08-astcss.md) | Turn a request into a code selector | Written by models, then run through an engine | Run the selector and compare the results | Seeds can fool you |
| [Goat](09-goat.md) | Whole-number arithmetic | Written by a program | Compare the text exactly | The shape of an answer decides what a model can learn |
| [Guanaco](10-guanaco.md) | Open conversation | Written and ranked by volunteers | People and GPT-4 choose between two answers | The judge needs a test too |

astcss is this repository's own project. Goat and Guanaco are public work by other people, chosen because their papers, code
and settings can be read.

## Chapters

**Part 1. Before you train**

1. [Should you fine-tune?](01-should-you.md)
2. [What a training row teaches](02-rows-and-loss.md)
3. [LoRA from scratch](03-lora.md)
4. [QLoRA: a 4-bit base model](04-qlora.md)
5. [Build the eval first](05-measure.md)
6. [Build the dataset](06-data.md)

**Part 2. The run**

7. [Run it](07-run.md)

**Part 3. Three examples**

8. [astcss: when six seeds change the story](08-astcss.md)
9. [Goat: teach the steps, not only the answer](09-goat.md)
10. [Guanaco: when there is no right answer](10-guanaco.md)

**Part 4. After you train**

11. [Merge and ship](11-ship.md)
12. [When it goes wrong](12-troubleshooting.md)

**Reference**

- [Checklist, glossary and sources](reference.md)

```mermaid
flowchart LR
    A[Write the eval] --> B[Score the base model with a good prompt]
    B -->|good enough| S[Stop. Ship the prompt]
    B -->|not good enough| C[Build and check rows]
    C --> D[Train, two seeds or more]
    D --> E[Score on the eval]
    E -->|read the failures| C
    E -->|better than the noise| F[Merge, then score on the locked questions]
    F --> G[Ship]
```

## The practice model

You need no graphics card for chapters 2 to 7. The [`code/`](code/) folder builds a practice model with 647,552 parameters.
It is a real Llama-style model in Hugging Face `transformers`, and it learns four small string skills in a few minutes on a laptop CPU.
You then fine-tune it with the same libraries and the same calls that you would use on a large model. 4-bit training works on it too.

The code was tested with Python 3.13. You also need a few gigabytes of free disk space, mostly for PyTorch.

```sh
git clone https://github.com/teaguesterling/astcss-eval
cd astcss-eval/docs/fine-tuning-manual/code
python -m venv venv && . venv/bin/activate
pip install -r requirements.txt
python tinylab.py 3000           # builds the practice model
```

The model reads and writes short strings of the letters `a` to `j`. A row looks like this:

```
rvs:jhhch=idiia$
```

`rvs` names the skill, `jhhch` is the input, and `=` ends the prompt. `idiia` is the answer, and `$` is the stop token. The base model knows four skills:

| Skill | What it does | Example |
|---|---|---|
| `cpy` | Copy | `cpy:bad=bad$` |
| `rev` | Reverse | `rev:bad=dab$` |
| `sft` | Replace each letter with the next one (`j` becomes `a`) | `sft:bad=cbe$` |
| `srt` | Sort | `srt:bad=abd$` |

Fine-tuning teaches it a fifth, `rvs`: reverse, and then shift. The base model has never seen that name, and it scores 0% on it.

> **A practice model is for learning the method.** Its results show that a mechanism exists. They do not predict the size of
> the effect on a large model.

## What was run, and what was not

| | Status |
|---|---|
| Every script in `code/`, on a 4-core CPU | Run. Chapters quote the output. |
| The recipe in `code/recipe_qlora.py`, with `--smoke` | Run from start to finish on the practice model, with 4-bit weights on the CPU |
| The same recipe, and `code/score.py`, on a GPU with a real model | **Not run.** No GPU was available while this manual was written |
| astcss results | Not repeated. `code/seed_noise.py` recomputes the seed tables from the run records in this repository. Other figures are quoted from [`FINDINGS.md`](../../FINDINGS.md) |
| Goat results | Not repeated. Quoted from the paper |
| Guanaco results | Training not repeated. `code/judge_order.py` recomputes the judge results from the authors' released ratings |

Library versions are in [`code/requirements.txt`](code/requirements.txt). Library calls change often, so check yours first if a
script fails.
