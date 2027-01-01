# 10. Guanaco: when there is no right answer

**Task.** Be a helpful chat assistant.

**Why this example.** It is QLoRA's own demonstration, by the people who invented the method. It also has the hardest problem in this manual: two good answers can differ, and two honest people can disagree about which is better. So most of this chapter is about
judging.

**Sources.** Dettmers, Pagnoni, Holtzman and Zettlemoyer, [QLoRA: Efficient Finetuning of Quantized LLMs](https://arxiv.org/abs/2305.14314) (2023), and [the code, outputs and ratings](https://github.com/artidoro/qlora), read at commit `7f4e95a`. The training was not
repeated here. The ratings were analyzed again.

## The setup

| | 7B | 65B |
|---|---|---|
| Base weights | LLaMA, NF4 with double quantization | The same |
| Method | LoRA, rank 64, `alpha` 16, all linear layers | The same |
| Learning rate | 2e-4 | 1e-4 |
| Length | 1,875 steps of 16 rows | 1,875 steps of 16 rows |
| Rows | 9,209 conversations | The same |

The 65B model trained on one GPU in 24 hours.

## Nine thousand good rows

The rows come from OpenAssistant (OASST1), where volunteers wrote conversations and ranked each other's replies. The full set has 161,443 messages. The authors kept only the **top-ranked reply at each turn**, which left 9,209 conversations.

They compared eight datasets, some of them far larger. The small, selected one made the best chat model. *For behavior, choose the best rows before you collect more rows.*

Chapter 2 told you to mask the prompt. Guanaco did not: it trained on the whole conversation, including the user's turns. For conversation data that is a choice and not a law. Test it on your own.

## Two scores that disagree

The authors gave their models a knowledge exam (MMLU) and a chat test, and the order changed. Models tuned on FLAN v2, a set of academic tasks, did best on the exam and worst in conversation:

| 65B model tuned on | Exam (MMLU) | Chat test, against ChatGPT at 100% |
|---|---|---|
| FLAN v2 | 63.9 | 48.4% |
| OASST1 (Guanaco) | 62.2 | 99.3% |

Neither score is false. They measure different things. *A public benchmark does not tell you whether your model does your job.*

## "99.3% of ChatGPT"

This is the paper's best-known number, so look at how it was made. GPT-4 read two answers to each of 80 questions and gave each one a score. The result has a margin of ± 4.4 points, and it says how much GPT-4 liked the text. It does not say that the two models can do
the same things.

The authors are direct about this. They write that current chatbot benchmarks "are not trustworthy to accurately evaluate the performance levels of chatbots". They also publish examples of failure that they picked by hand: wrong arithmetic, wrong facts stated with confidence, and a
secret that the model gives away when asked as part of a game.

## Test the judge

The authors released their ratings, so you can test the judge yourself:

```sh
git clone --depth 1 https://github.com/artidoro/qlora
python judge_order.py path/to/qlora
```

GPT-4 saw each pair of answers twice, in both orders. A fair judge should choose the same answer each time:

```
GPT-4 verdicts: 4467   first answer wins 56.2%, second 30.3%, tie 13.4%
Pairs judged in both orders: 2227
  same winner in both orders          1272  57.1%
  the first answer won both times      437  19.6%
  a tie in one order only              404  18.1%
  tie in both orders                    95  4.3%
  the second answer won both times      19  0.9%
Human raters: 2240 comparisons, 3 people each.  All agree 32.4%.  All three differ 10.1%.
```

In one pair out of five, the judge liked whichever answer came first. The instructions had told it not to let the order matter. Counting only the cases where it contradicted itself, it leaned toward the first answer 437 times and toward the second 19 times.

People are not a perfect yardstick either. Three people gave the same verdict on only a third of the comparisons. The paper reports the same thing with a standard measure of agreement, where 0 is chance and 1 is perfect: 0.42 among people, and 0.25 between GPT-4 and people. It
also found that GPT-4 rated its own answers higher than people did.

## How to use a judge safely

1. **Ask twice, in both orders.** Count a win only if both agree. Call the rest a tie.
2. **Do not let a model judge itself** or a close relative.
3. **Check the judge against people.** Have two people rate 50 pairs, and compare the judge with both. If the people disagree with each other, the question is unclear and no judge can fix it.
4. **Split the question.** "Which is better?" invites taste. "Does the answer name the deadline?" has an answer. Use as many of the second kind as you can.
5. **Report the margin.** Compare two models on the same questions, and count how many pairs each one wins.
6. **Read fifty outputs.** The failures in the paper's list came from people who sat and read.

These numbers describe the GPT-4 of 2023 with one prompt. A newer judge may be better. You now have a short script that can tell you.

## What you can reuse

- A few thousand selected rows can set a model's manner
- The QLoRA settings, as a tested starting point: NF4, double quantization, adapters on all linear layers
- Both orders, every time, for any judge
- A published list of your own failures

## Try it

1. Run `judge_order.py`. Then change it to count one system only. Does the first-place advantage shrink when one answer is much better? ([Answer](reference.md#answers))
2. Take ten pairs from your own task. Judge them yourself today, and again in a week with the order swapped. How often do you agree with yourself?

Next: [Merge and ship](11-ship.md)
