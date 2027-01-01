"""Ask a model every question in an eval file, score the answers, and save them so that you can read the failures.

    python score.py --model Qwen/Qwen3.5-0.8B --eval eval.jsonl                          # the baseline
    python score.py --model Qwen/Qwen3.5-0.8B --adapter out/run1/adapter --eval eval.jsonl
    python score.py --model out/run1/merged --eval eval.jsonl

Each line of the eval file is {"prompt": [chat messages], "completion": [one assistant message]}.
Replace `is_right` with the strictest check that is fair for your task: run the code, compare the fields, and so on.
"""
import argparse
import json
import math

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer


def is_right(answer, expected):
    return answer.strip() == expected.strip()


def stop_ids(tok, model):
    """Stop on the tokenizer's end token, on the config's, and on the chat template's end of turn."""
    ids = {tok.eos_token_id}
    for e in (model.generation_config.eos_token_id, model.config.get_text_config().eos_token_id):
        ids |= set(e if isinstance(e, list) else [e])
    ids |= {tok.convert_tokens_to_ids(t) for t in ("<|im_end|>", "<|eot_id|>", "<end_of_turn>") if t in tok.get_vocab()}
    return sorted(i for i in ids if i is not None)


@torch.no_grad()
def ask(model, tok, messages, max_new=256):
    x = tok.apply_chat_template(messages, add_generation_prompt=True, return_tensors="pt", return_dict=True).to(model.device)
    y = model.generate(**x, max_new_tokens=max_new, do_sample=False, eos_token_id=stop_ids(tok, model),
                       pad_token_id=tok.pad_token_id if tok.pad_token_id is not None else tok.eos_token_id)
    return tok.decode(y[0, x["input_ids"].shape[1]:], skip_special_tokens=True)


def score(model, tok, rows, save=None):
    model.eval()
    done = []
    for r in rows:
        want = r["completion"][0]["content"]
        got = ask(model, tok, r["prompt"])
        done.append({"prompt": r["prompt"], "expected": want, "answer": got, "right": is_right(got, want)})
    if save:
        with open(save, "w") as f:
            f.writelines(json.dumps(d, ensure_ascii=False) + "\n" for d in done)
    n, k = len(done), sum(d["right"] for d in done)
    p, near = k / n, (k + 1) / (n + 2)               # `near` keeps the error above zero at 0% and 100%
    print("%d of %d right: %.1f%%   one question = %.1f points, standard error %.1f points"
          % (k, n, 100 * p, 100 / n, 100 * math.sqrt(near * (1 - near) / n)))
    return p


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--adapter")
    ap.add_argument("--eval", required=True)
    ap.add_argument("--save", default="answers.jsonl")
    args = ap.parse_args()
    tok = AutoTokenizer.from_pretrained(args.model)
    gpu = torch.cuda.is_available()
    model = AutoModelForCausalLM.from_pretrained(args.model, dtype=torch.bfloat16 if gpu else torch.float32,
                                                 device_map={"": 0} if gpu else "cpu")
    if args.adapter:
        from peft import PeftModel
        model = PeftModel.from_pretrained(model, args.adapter)
    score(model, tok, [json.loads(l) for l in open(args.eval) if l.strip()], args.save)
