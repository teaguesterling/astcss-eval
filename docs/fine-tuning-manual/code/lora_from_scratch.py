"""LoRA in about 20 lines, then the four facts that the manual relies on, each one checked.

    python tinylab.py && python lora_from_scratch.py
"""
import math
import random

import torch
from torch import nn
from transformers import AutoModelForCausalLM

import tinylab as lab


class LoRALinear(nn.Module):
    """y = W x + (alpha / r) * B (A x), with W frozen."""

    def __init__(self, base, r=8, alpha=16):
        super().__init__()
        self.base = base.requires_grad_(False)
        self.A = nn.Parameter(torch.empty(r, base.in_features))
        self.B = nn.Parameter(torch.zeros(base.out_features, r))       # zero, so training starts at the base
        nn.init.kaiming_uniform_(self.A, a=math.sqrt(5))
        self.scale = alpha / r

    def forward(self, x):
        return self.base(x) + (x @ self.A.T @ self.B.T) * self.scale

    def delta(self):
        return self.scale * self.B @ self.A


def add_lora(model, r=8, alpha=16):
    model.requires_grad_(False)
    for parent in list(model.modules()):
        for name, child in list(parent.named_children()):
            if isinstance(child, nn.Linear) and name != "lm_head":
                setattr(parent, name, LoRALinear(child, r, alpha))
    return model


def merge(model):
    for parent in list(model.modules()):
        for name, child in list(parent.named_children()):
            if isinstance(child, LoRALinear):
                child.base.weight.data += child.delta().data
                setattr(parent, name, child.base)
    return model


def main():
    torch.manual_seed(1)
    rng = random.Random(1)
    base = AutoModelForCausalLM.from_pretrained(lab.BASE)
    model = add_lora(AutoModelForCausalLM.from_pretrained(lab.BASE))
    probe = lab.batch_of(lab.make_rows(lab.NEW, 64, rng))
    out = lambda m: m(input_ids=probe["input_ids"], attention_mask=probe["attention_mask"]).logits.detach()

    print("1. Before training, the adapter changes nothing: max difference %.1g" % (out(model) - out(base)).abs().max())

    model(**probe).loss.backward()
    layer = model.model.layers[0].self_attn.q_proj
    print("2. First step: gradient on A %.1g, gradient on B %.1g" % (layer.A.grad.abs().max(), layer.B.grad.abs().max()))
    model.zero_grad()

    rows = lab.make_rows(lab.NEW, 1000, random.Random("data"))
    lab.train(model, lambda: lab.batch_of(rng.sample(rows, 32)), 400, 2e-3)
    test = lab.make_rows(lab.NEW, 500, random.Random("test"))
    print("   After 400 steps the new skill scores %.1f%%" % (100 * lab.accuracy(model, test)))

    d = layer.delta().detach()
    s = torch.linalg.svdvals(d)
    print("3. The change to a %dx%d matrix has rank %d: singular values %s"
          % (*d.shape, int((s > s[0] * 1e-5).sum()), " ".join("%.2f" % v for v in s[:10])))

    before = out(model)
    merged = merge(model)
    print("4. Merged into plain weights: max difference %.1g, and the merge moved the weights by up to %.2g"
          % ((out(merged) - before).abs().max(), d.abs().max()))


if __name__ == "__main__":
    main()
