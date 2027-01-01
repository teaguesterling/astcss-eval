# 12. When it goes wrong

Start with the symptom. Check the causes in the order given, because the first ones are the cheapest to test.

## The model is no better than the base

1. **The adapter is not loaded.** Compare an output with the adapter on and off. They must differ.
2. **The merge did nothing.** Compare the weights ([chapter 11](11-ship.md)).
3. **The prompt in the eval is not the prompt in training.** Print both strings.
4. **Steps were skipped.** Look for `nan` in the log.
5. **The rows do not contain the case.** Count them ([chapter 6](06-data.md)).

## It repeats the training rows and fails on new questions

1. **Too few rows, or too much repetition.** Plot the learning curve.
2. **The rows do not look like real questions.** Put the two side by side.
3. **Too many passes.** Score the model from the earlier epoch.

## Training loss is fine and the eval is poor

1. **The scored tokens are not the answer.** Decode them ([chapter 2](02-rows-and-loss.md)).
2. **Rows are cut.** Compare the median length with the cap.
3. **The scorer is wrong.** Score ten known answers by hand.
4. **The answer format hides the work.** Write the steps into the rows ([chapter 9](09-goat.md)).

## It never stops, or it writes the next question

1. **No row teaches the stop token.** It was cut or masked.
2. **The server watches for another token.** Compare the config with the template.

## It forgot how to do other things

1. **No rows for the old skills.** Mix some in ([chapter 3](03-lora.md)).
2. **The adapter is on for requests that do not need it.** Send those to the base model.
3. **The learning rate is too high.** Halve it and compare.

## The score moved and you do not know why

1. **The seed.** Run the old recipe again with a new one.
2. **The eval changed.** Check its version, and the version of any engine that it runs.
3. **Two things changed at once.** Go back and change one.

## It runs out of memory

1. **Another process has the card.** Look before you blame the model.
2. **One very long row.** Sort by length, and test the longest first.
3. **Gradient checkpointing is off.**
4. Then use a smaller batch, a shorter cap, 4-bit weights or a smaller model, in that order.

## The loss is `nan`

1. **`float16` overflowed.** Use `bfloat16`.
2. **The learning rate is too high.** Divide it by ten and see whether the problem goes away.
3. **A row has nothing to score.** Count the labels that are not `-100`.

## It works in the notebook and not on the server

Work through the five checks under "Serve the prompt that you trained" in [chapter 11](11-ship.md). The answer is almost always the template, the stop token or the system prompt.

## The question to ask when nothing fits

> What is the smallest run in which I can see this fail?

Use the practice model, 20 rows and one minute. A fault that you can repeat in a minute is a fault that you will fix today.

Next: [Checklist, glossary and sources](reference.md)
