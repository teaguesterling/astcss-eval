"""A fine-tuning lab small enough for a laptop CPU, with nothing to download.

It builds a real (but tiny) Llama-architecture model with Hugging Face transformers, teaches it
four string skills from scratch, and saves it. That model is the "base" that the other scripts
fine-tune, so every step of the QLoRA recipe runs on real library code.

    python tinylab.py            # pretrain the base into ./out/base (a few minutes on 4 cores)

A row looks like   rev:badc=cdab$   The prompt ends at "=", and "$" ends the answer.
"""
import os
import random
import sys

import torch
from transformers import LlamaConfig, LlamaForCausalLM

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.join(HERE, "out", "base")

LETTERS = "abcdefghij"
CHARS = "_$=:" + LETTERS + "klmnopqrstuvwxyz"   # "_" pads, "$" ends a row
STOI = {c: i for i, c in enumerate(CHARS)}
PAD, EOS = STOI["_"], STOI["$"]
IGNORE = -100                                    # the label that cross-entropy skips


def shift(s):
    return "".join(LETTERS[(LETTERS.index(c) + 1) % len(LETTERS)] for c in s)


SKILLS = {                                       # what the base model learns
    "cpy": lambda s: s,
    "rev": lambda s: s[::-1],
    "sft": shift,
    "srt": lambda s: "".join(sorted(s)),
}
NEW = {"rvs": lambda s: shift(s[::-1])}          # what fine-tuning adds: reverse, then shift


def make_rows(skills, n, rng, lo=3, hi=8):
    """n (prompt, answer) pairs, drawn evenly from the skills."""
    names = sorted(skills)
    rows = []
    for i in range(n):
        name = names[i % len(names)]
        s = "".join(rng.choice(LETTERS) for _ in range(rng.randint(lo, hi)))
        rows.append(("%s:%s=" % (name, s), skills[name](s) + "$"))
    return rows


def encode(text):
    return [STOI[c] for c in text]


def batch_of(rows, mask_prompt=True):
    """Right-pad, and put IGNORE on the prompt (and always on the padding)."""
    width = max(len(p) + len(a) for p, a in rows)
    ids, labels, attn = [], [], []
    for p, a in rows:
        pi, ai = encode(p), encode(a)
        gap = width - len(pi) - len(ai)
        ids.append(pi + ai + [PAD] * gap)
        labels.append(([IGNORE] * len(pi) if mask_prompt else pi) + ai + [IGNORE] * gap)
        attn.append([1] * (len(pi) + len(ai)) + [0] * gap)
    return dict(input_ids=torch.tensor(ids), labels=torch.tensor(labels), attention_mask=torch.tensor(attn))


@torch.no_grad()
def accuracy(model, rows):
    """Exact match by greedy decoding: every character of the answer and the stop mark must be right."""
    model.eval()
    right = 0
    by_len = {}
    for r in rows:
        by_len.setdefault(len(r[0]), []).append(r)
    for group in by_len.values():                # equal prompt lengths, so no padding is needed
        x = torch.tensor([encode(p) for p, _ in group])
        start = x.shape[1]
        for _ in range(max(len(a) for _, a in group)):
            x = torch.cat([x, model(input_ids=x).logits[:, -1].argmax(-1, keepdim=True)], 1)
        for out, (_, a) in zip(x[:, start:].tolist(), group):
            right += out[:len(a)] == encode(a)
    return right / len(rows)


def train(model, make_batch, steps, lr, log=0, clip=1.0):
    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(params, lr=lr, weight_decay=0.0)
    warm = max(1, steps // 20)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1.0, (s + 1) / warm) * (1 - s / steps))
    model.train()
    for s in range(steps):
        loss = model(**make_batch()).loss
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, clip)
        opt.step(), sched.step(), opt.zero_grad()
        if log and (s + 1) % log == 0:
            print("step %5d  loss %.4f" % (s + 1, loss.item()), flush=True)
    return loss.item()


def new_model():
    return LlamaForCausalLM(LlamaConfig(
        vocab_size=len(CHARS), hidden_size=128, intermediate_size=384, num_hidden_layers=3,
        num_attention_heads=4, num_key_value_heads=4, max_position_embeddings=64,
        pad_token_id=PAD, eos_token_id=EOS, bos_token_id=None, tie_word_embeddings=False))


def main():
    steps = int(sys.argv[1]) if len(sys.argv) > 1 else 4000
    torch.manual_seed(0)
    rng = random.Random(0)
    model = new_model()
    print("parameters: %d" % sum(p.numel() for p in model.parameters()))
    train(model, lambda: batch_of(make_rows(SKILLS, 64, rng)), steps, 2e-3, log=500)
    test = random.Random("base-test")
    for name in SKILLS:
        print("%s %.1f%%" % (name, 100 * accuracy(model, make_rows({name: SKILLS[name]}, 300, test))))
    print("rvs (never taught) %.1f%%" % (100 * accuracy(model, make_rows(NEW, 300, test))))
    model.save_pretrained(BASE)
    print("saved", BASE)


if __name__ == "__main__":
    main()
