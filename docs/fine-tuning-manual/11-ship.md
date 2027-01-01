# 11. Merge and ship

Training ends with an **adapter**: a small folder that means nothing without its base model. On the practice model the adapter file is 0.25 MB and the base is 2.6 MB. You now choose how to serve it.

## Keep the adapter, or merge it?

| | Keep it separate | Merge it |
|---|---|---|
| Size | One base, many small adapters | A full model for each task |
| Speed | A little extra work on each call | None |
| Undo | Switch it off | Keep the old file |
| Choose it when | One server handles several tasks | The target accepts only whole models, or you want one simple file |

## Merge, and prove it

Merging computes `W + (α / r) · B A` and saves the result. In PEFT:

```python
base = AutoModelForCausalLM.from_pretrained(path, dtype=torch.bfloat16)     # 16-bit, not 4-bit
merged = PeftModel.from_pretrained(base, adapter).merge_and_unload()
```

The recipe does this for you, and [`code/merge.py`](code/merge.py) does it alone. Both use the CPU, so you need ordinary memory and not a larger card.

**Load the base without quantization.** PEFT can merge into 4-bit weights, but it must then round the result back to 4 bits.

**Load it through the same class that you trained with.** Otherwise the layer names may not match, and PEFT will give you a warning and an unchanged model. This happened to the astcss project. It is easy to repeat: rename the layers in a saved adapter and merge it.
`merge.py` then reports this, and stops:

```
adapted layers 21, matrices that changed 0 of 23, largest change seen 0
The merge did not apply to every adapted layer. Check that the adapter's layer names match the way the base was loaded.
```

So compare the merged weights with the base. The number of matrices that changed must equal the number of layers with an adapter. This proves that the merge was applied. It does not prove that the model is right, so the next step is a score.

## Score it again

An adapter trained on a 4-bit base learned to correct the *rounded* weights. In a merge it meets the exact ones. The fit is close and not perfect. Here are six seeds of the recipe on the practice model, scored on 300 questions:

| Seed | Adapter on the 4-bit base | Merged into the exact base |
|---|---|---|
| 1 | 97.7% | 96.7% |
| 2 | 100.0% | 100.0% |
| 3 | 99.3% | 99.0% |
| 4 | 99.0% | 97.7% |
| 5 | 97.7% | 95.7% |
| 6 | 99.7% | 99.7% |

The merge never helped here, and it cost up to 2 points. In a repeat on other processor settings it helped once or twice. Either way the merged model is a different model, and its score is the one to report.

Every later change needs its own score too: a conversion to another format, a second quantization for the device, a new server. Use the same eval each time, and read the answers and not only the total.

## Serve the prompt that you trained

Most "it worked in the notebook" reports come from here. Check these five things on the real server:

1. **The same system prompt**, to the letter. In an early astcss test, a longer version of the card cost a tuned 0.8B model 8 points with the same weights.
2. **The same chat template.** Compare the final strings and not the message lists.
3. **The right stop tokens.** Look for answers that end and then start a new turn.
4. **The same sampling.** `score.py` always takes the most probable token. Do the same in service, which most servers call a temperature of 0.
5. **The same limit on length.** An input that is cut in service is a question that you never tested.

The cheapest check is to send 20 eval questions through the real server and compare the answers with your saved ones.

## Where to run it

A merged folder works in any server that loads Hugging Face models, such as vLLM or Hugging Face `transformers` itself. Tools such as llama.cpp and Ollama use their own file format (GGUF), so you convert the merged model first. Many servers can also load an adapter beside its base model. Each tool supports only
some models, so check yours before you train. None of these was tested for this manual.

## What to save with the model

- The name and exact version of the base model
- The adapter, even if you ship the merged model
- The dataset's description file and its hash
- Every training setting, and the seed
- The library versions
- The eval, its version and every score, with the number of questions and seeds
- What the model cannot do

The last line belongs on the model card, near the top. The [published astcss model](https://huggingface.co/teaguesterling/qwen3.5-0.8b-astcss-t5) says in its card that it scores 0.0% without its system prompt. That sentence will save a stranger an afternoon.

## After it ships

Keep real inputs, if your users agree, and read a sample every week. Look for three things: requests of a kind that you did not train, wrong answers that look right, and refusals. Use them to write new rows and new questions. Put each one in the training rows *or* in the eval, and never in both.

Keep the best prompt on a current base model as a rival. Score it again when a new base model appears. Some day it will win, and then you can retire your model with a clear conscience.

## Try it

1. Run `python compare_methods.py --method lora --save out/adapter`. Look at the size of each file.
2. Merge that adapter, and then merge it a second time into the result. Score both. What happens, and why does the check not stop you? ([Answer](reference.md#answers))

```sh
python smoke.py                  # gives the practice model its tokenizer, and writes an eval file
python merge.py --base out/base --adapter out/adapter --out out/m1
python merge.py --base out/m1 --adapter out/adapter --out out/m2
python score.py --model out/m1 --eval out/practice_eval.jsonl
python score.py --model out/m2 --eval out/practice_eval.jsonl
```

Next: [When it goes wrong](12-troubleshooting.md)
