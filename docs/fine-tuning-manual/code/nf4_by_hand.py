"""NF4 from its definition, checked against bitsandbytes.

Shows where the 16 levels come from, why zero is exact, what one block costs in bits, and how
NF4 compares with evenly spaced 4-bit levels on bell-shaped weights.

    python nf4_by_hand.py
"""
from statistics import NormalDist

import torch

OFFSET = 0.9677083          # the outermost quantile that bitsandbytes uses


def nf4_levels():
    """8 positive quantiles, 7 negative ones and an exact zero, scaled so the largest is 1."""
    ppf = NormalDist().inv_cdf
    pos = [ppf(OFFSET + (0.5 - OFFSET) * i / 8) for i in range(8)]
    neg = [-ppf(OFFSET + (0.5 - OFFSET) * i / 7) for i in range(7)]
    top = max(pos)
    return torch.tensor(sorted(v / top for v in pos + [0.0] + neg))


def quantize(w, levels, block=64):
    """One scale per block of 64 weights, then the nearest level. Returns the restored weights."""
    b = w.reshape(-1, block)
    scale = b.abs().amax(1, keepdim=True)
    index = ((b / scale).unsqueeze(-1) - levels).abs().argmin(-1)      # this is the 4-bit number
    return (levels[index] * scale).reshape(w.shape)


def main():
    levels = nf4_levels()
    print("NF4 levels:", " ".join("%.4f" % v for v in levels))

    torch.manual_seed(0)
    w = torch.randn(512, 512) * 0.02                                   # bell-shaped, like real weights
    mine = quantize(w, levels)
    even = quantize(w, torch.linspace(-1, 1, 16))
    err = lambda a: ((a - w).pow(2).mean().sqrt() / w.std()).item()
    print("relative error, NF4        %.3f" % err(mine))
    print("relative error, even steps %.3f" % err(even))

    try:
        import bitsandbytes.functional as bf
        q, state = bf.quantize_4bit(w, blocksize=64, compress_statistics=False, quant_type="nf4")
        theirs = bf.dequantize_4bit(q, state, quant_type="nf4")
        print("largest difference from bitsandbytes: %.1e (weights are about 2e-2)" % (mine - theirs).abs().max())
    except ImportError:
        print("bitsandbytes is not installed, so the cross-check was skipped")

    plain = 4 + 32 / 64
    double = 4 + 8 / 64 + 32 / (64 * 256)
    print("bits per weight: %.3f, or %.3f with double quantization" % (plain, double))
    for name, n in (("0.8B", 0.8e9), ("7B", 7e9), ("65B", 65e9)):
        print("  %-5s 16-bit %6.1f GB   NF4 %5.1f GB   double-quantized NF4 %5.1f GB"
              % (name, n * 2 / 1e9, n * plain / 8e9, n * double / 8e9))


if __name__ == "__main__":
    main()
