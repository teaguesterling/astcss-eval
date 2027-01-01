# 1. Should you fine-tune?

Fine-tuning changes a model's weights so that it does one thing better. It costs a dataset, an eval and days of your attention.
The graphics card is usually the cheap part.

So try the cheaper things first, and measure each one.

## Four tools, in order of cost

| Tool | Use it when | Its limit |
|---|---|---|
| **A better prompt** | The model can do the task but does not know what you want | Long prompts cost time on every call |
| **Examples in the prompt** | The format is hard to describe and easy to show | Examples take up room, and the choice of examples matters |
| **Retrieval** | The model lacks facts, or the facts change | The model must still use what you hand it |
| **Fine-tuning** | You need a behavior, a format or a small language, many times, from a small model | You now own a model |

> **Rule of thumb.** Use retrieval for facts and fine-tuning for behavior. A fact in the weights goes out of date, and you cannot
> see it or edit it.

## What the evidence looks like

The astcss project turned requests such as "calls to sleep" into code selectors such as `.call#sleep`. It measured the cheap tools
before it trained anything. These scores come from one 108-question test, with one run each except where noted
([`FINDINGS.md`](../../FINDINGS.md), stages 5 to 7 and the five-seed entry):

| Model | Setup | Score |
|---|---|---|
| Qwen3.5-0.8B | No instructions | 0.0% |
| Qwen3.5-0.8B | A one-page vocabulary card in the prompt | 26.9% |
| Qwen3.5-0.8B | Fine-tuned, card in the prompt | 81.1% (mean of 5 seeds) |
| Qwen3.6-27B | Card, plus 8 retrieved examples | 93.5% |

Read that table twice. Fine-tuning made a very small model useful. A model more than 30 times larger did better with no training at all. Fine-tuning won
here only because the project wanted a model small enough to run locally and answer quickly.

## Choose a base model

If you go on, choose the base model before you build rows. Ask five things:

1. **Is it a chat model or a plain one?** A chat model (often named "Instruct" or "it") already answers requests, and it needs fewer rows. Start there.
2. **Is it the smallest that might work?** Score two or three sizes with your best prompt.
3. **Does its license allow your use?** Read it before you spend a week.
4. **How does its tokenizer split your answers?** Print twenty of them ([chapter 9](09-goat.md) shows why).
5. **Can your target run it?** Check that the server or device supports this exact model.

## Good reasons

- **The model must be small.** It runs on a phone, on a private server, or thousands of times a minute.
- **The output has strict rules.** It is a query language, a schema or a house style with many cases.
- **The prompt has grown past what you can pay for.** Training can move part of a long prompt into the weights.
- **You can check answers by machine.** This makes rows cheap and scores honest. It is the best predictor of an easy project.

## Poor reasons

- "It should know our documents." Use retrieval.
- "The prompt works 95% of the time." Read the other 5% first. Many such failures are unclear requests.
- "We have a lot of data." Logs are not rows. A row needs an answer that you would be happy to see again.

## The stop rule

Before you train, write down two numbers:

1. **The bar.** The score that would make this useful.
2. **The baseline.** The score of your best prompt on the same eval.

If the baseline is above the bar, you are finished. If you cannot write the bar down, build the eval first ([chapter 5](05-measure.md)).

## Try it

1. Pick a task that you do with a model today. Write 20 questions with answers that you would accept.
2. Score your current prompt on them, by hand if needed. Sort the failures into "did not know a fact", "did not follow the format"
   and "the question was unclear". Only the second pile is a clear case for fine-tuning.

Next: [What a training row teaches](02-rows-and-loss.md)
