"""Teach the tiny base one new skill three ways: full fine-tuning, LoRA, and QLoRA (NF4 base).

    python tinylab.py            # once, makes the base
    python compare_methods.py --method qlora --seed 1 [--rows 1000] [--steps 400] [--rank 8]

Prints one JSON line with three scores in percent: "seen" (up to 200 of its own training rows), "new" (500 unseen
rows of the new skill) and "old" (500 rows of the four old skills).
"""
import argparse
import json
import random

import torch
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
from transformers import AutoModelForCausalLM, BitsAndBytesConfig

import tinylab as lab


def load(method):
    if method != "qlora":
        return AutoModelForCausalLM.from_pretrained(lab.BASE, dtype=torch.float32)
    bnb = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                             bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=torch.float32)
    model = AutoModelForCausalLM.from_pretrained(lab.BASE, quantization_config=bnb, device_map="cpu")
    return prepare_model_for_kbit_training(model, use_gradient_checkpointing=False)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--method", choices=("full", "lora", "qlora"), required=True)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--rows", type=int, default=1000)
    ap.add_argument("--steps", type=int, default=400)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--rank", type=int, default=8)
    ap.add_argument("--lr", type=float, help="default: 2e-3 for adapters, 2e-4 for full")
    ap.add_argument("--mix-old", type=float, default=0.0, help="fraction of each batch that rehearses old skills")
    ap.add_argument("--no-mask", action="store_true", help="also compute loss on the prompt")
    ap.add_argument("--save", help="save the adapter here")
    args = ap.parse_args()
    lr = args.lr or (2e-4 if args.method == "full" else 2e-3)

    data = random.Random("data")                          # the same rows for every method and seed
    test_new = lab.make_rows(lab.NEW, 500, data)
    test_old = lab.make_rows(lab.SKILLS, 500, data)
    held = {p for p, _ in test_new}
    train_rows = [r for r in lab.make_rows(lab.NEW, args.rows * 2, data) if r[0] not in held][:args.rows]

    torch.manual_seed(args.seed)                          # adapter init; the next line: batch order
    rng = random.Random(args.seed)
    model = load(args.method)
    if args.method != "full":
        model = get_peft_model(model, LoraConfig(r=args.rank, lora_alpha=2 * args.rank, lora_dropout=0.0,
                                                 target_modules="all-linear", task_type="CAUSAL_LM"))

    def make_batch():
        n_old = sum(rng.random() < args.mix_old for _ in range(args.batch))
        old = [lab.make_rows({k: lab.SKILLS[k]}, 1, rng)[0] for k in rng.choices(sorted(lab.SKILLS), k=n_old)]
        rows = rng.choices(train_rows, k=args.batch - n_old) + old
        return lab.batch_of(rows, mask_prompt=not args.no_mask)

    lab.train(model, make_batch, args.steps, lr)
    if args.save:
        model.save_pretrained(args.save)
    print(json.dumps(dict(
        method=args.method, seed=args.seed, rows=len(train_rows), rank=args.rank, lr=lr, steps=args.steps,
        mix_old=args.mix_old, masked=not args.no_mask,
        seen=round(100 * lab.accuracy(model, train_rows[:200]), 1),
        new=round(100 * lab.accuracy(model, test_new), 1), old=round(100 * lab.accuracy(model, test_old), 1),
        trainable=sum(p.numel() for p in model.parameters() if p.requires_grad))))


if __name__ == "__main__":
    main()
