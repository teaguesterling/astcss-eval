"""Fold an adapter into unquantized weights, and prove that every adapted layer changed.

    python merge.py --base Qwen/Qwen3.5-0.8B --adapter out/run1/adapter --out out/run1/merged

It works on the CPU, so the graphics card can stay busy. It needs about as much RAM as the base model's 16-bit size.
"""
import argparse

import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer


def sample(weight):
    """A few thousand entries are enough to see whether a matrix moved."""
    return weight.detach().flatten()[::101].clone()


def merge(base, adapter, out, dtype=torch.bfloat16):
    # Load with the same class as in training, or the adapter's layer names will not match.
    model = AutoModelForCausalLM.from_pretrained(base, dtype=dtype, device_map="cpu")
    before = {n: sample(p) for n, p in model.named_parameters() if p.ndim == 2}
    model = PeftModel.from_pretrained(model, adapter)
    adapted = sum(1 for _, m in model.named_modules() if getattr(m, "lora_A", None))
    model = model.merge_and_unload()
    moved = [(sample(p) - before[n]).abs().max().item() for n, p in model.named_parameters() if n in before]
    changed = sum(d > 0 for d in moved)
    print("adapted layers %d, matrices that changed %d of %d, largest change seen %.2g" % (adapted, changed, len(moved), max(moved)))
    if changed != adapted:
        raise SystemExit("The merge did not apply to every adapted layer. Check that the adapter's layer names "
                         "match the way the base was loaded.")
    model.save_pretrained(out)
    return model


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--adapter", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    merge(args.base, args.adapter, args.out)
    AutoTokenizer.from_pretrained(args.base).save_pretrained(args.out)
    print("wrote", args.out)
