"""How much of a score is luck? Uses this repository's six-seed runs (runs/s1-* and runs/s1b-*).

For each test suite it prints the mean and spread of six seeds, and then a paired test of one change:
adding 491 vocabulary pairs to the training data. No model and no GPU needed.

    python seed_noise.py
"""
import json
import os
from statistics import mean, stdev

RUNS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "runs")
SEEDS = range(18, 24)
SUITES = ("eval_vocab", "holdout", "holdout_rw", "holdout_noise", "eval_t5")
T_95 = 2.571              # two-sided 95% critical value of Student's t, 5 degrees of freedom


def scores(pattern, suite):
    out = []
    for s in SEEDS:
        r = json.load(open(os.path.join(RUNS, pattern % s + "-" + suite, "summary.json")))[0]
        out.append(100 * r["exec_match"] / r["n"])
    return out


def main():
    for title, base, pairs in (("One epoch", "s1-base-s%d", "s1-pairs-s%d"),
                               ("Two epochs", "s1b-base-s%d-epoch2", "s1b-pairs-s%d-epoch2")):
        print("%s\n%-14s %-22s %-22s %s" % (title, "suite", "without the pairs", "with the pairs", "paired difference"))
        for suite in SUITES:
            a, b = scores(base, suite), scores(pairs, suite)
            d = [y - x for x, y in zip(a, b)]
            t = mean(d) / (stdev(d) / len(d) ** 0.5)
            print("%-14s %5.1f  (sd %4.2f)       %5.1f  (sd %4.2f)       %+6.2f  t %6.2f  %s"
                  % (suite, mean(a), stdev(a), mean(b), stdev(b), mean(d), t,
                     "real" if abs(t) > T_95 else "inside the noise"))
        print()
    a = scores("s1-base-s%d", "holdout")
    print("Same recipe, same data, six seeds, holdout: " + "  ".join("%.1f" % v for v in a))
    print("Best minus worst: %.1f points" % (max(a) - min(a)))


if __name__ == "__main__":
    main()
