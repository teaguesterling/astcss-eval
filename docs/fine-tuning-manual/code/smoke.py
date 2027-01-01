"""The practice model, a character tokenizer and a chat template, for recipe_qlora.py --smoke.

    python smoke.py        # writes out/practice_eval.jsonl, and the tokenizer beside the practice model
"""
import json
import os
import random

import tinylab as lab
from datasets import Dataset
from tokenizers import Regex, Tokenizer, decoders, models, pre_tokenizers
from transformers import PreTrainedTokenizerFast

TEST = lab.make_rows(lab.NEW, 300, random.Random("smoke-test"))


def chat(prompt, answer):
    return {"prompt": [{"role": "user", "content": prompt[:-1]}],
            "completion": [{"role": "assistant", "content": answer[:-1]}]}


def tokenizer():
    t = Tokenizer(models.WordLevel(lab.STOI, unk_token="_"))
    t.pre_tokenizer = pre_tokenizers.Split(Regex("."), "isolated")
    t.decoder = decoders.Fuse()
    tok = PreTrainedTokenizerFast(tokenizer_object=t, pad_token="_", eos_token="$", unk_token="_")
    tok.chat_template = "{% for m in messages %}{{ m['content'] }}{% if m['role'] == 'assistant' %}$" \
                        "{% else %}={% endif %}{% endfor %}"
    return tok


def setup():
    if not os.path.exists(lab.BASE):
        raise SystemExit("Run `python tinylab.py 3000` first, to make the practice model.")
    held = {p for p, _ in TEST}
    rows = [chat(p, a) for p, a in lab.make_rows(lab.NEW, 800, random.Random("smoke")) if p not in held]
    return lab.BASE, Dataset.from_list(rows[:600]), Dataset.from_list(rows[600:700]), tokenizer()


def score_rows(model):
    print("%.1f%% on 300 held-out rows" % (100 * lab.accuracy(model, TEST)))


if __name__ == "__main__":
    setup()
    tokenizer().save_pretrained(lab.BASE)
    path = os.path.join(lab.HERE, "out", "practice_eval.jsonl")
    with open(path, "w") as f:
        f.writelines(json.dumps(chat(p, a)) + "\n" for p, a in TEST)
    print("wrote", path)
