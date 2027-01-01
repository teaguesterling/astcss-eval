"""Does an LLM judge prefer whatever it reads first? Measured on the QLoRA authors' own released ratings.

    git clone --depth 1 https://github.com/artidoro/qlora
    python judge_order.py path/to/qlora

Their GPT-4 judge saw each pair of answers in both orders, so the two verdicts can be compared.
"""
import collections
import csv
import glob
import json
import os
import sys

SUFFIX = "-gpt-4-reviewer-threeclass.jsonl"


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    folder = os.path.join(sys.argv[1], "eval", "ratings-gpt4", "vicuna", "pairwise")
    verdict = {}
    for path in glob.glob(os.path.join(folder, "*" + SUFFIX)):
        first, second = os.path.basename(path)[:-len(SUFFIX)].split("-vs-")
        for line in open(path):
            r = json.loads(line)
            verdict[first, second, r["question_id"]] = r["score"]          # 1 first, 2 second, 3 tie
    valid = {k: v for k, v in verdict.items() if v in (1, 2, 3)}
    n = collections.Counter(valid.values())
    print("GPT-4 verdicts: %d   first answer wins %.1f%%, second %.1f%%, tie %.1f%%"
          % (len(valid), *(100 * n[i] / len(valid) for i in (1, 2, 3))))

    both = collections.Counter()
    for (a, b, q), v in valid.items():
        if a < b and (b, a, q) in valid:
            w = valid[b, a, q]
            if {v, w} == {1, 2}:
                both["same winner in both orders"] += 1
            elif v == w == 1:
                both["the first answer won both times"] += 1
            elif v == w == 2:
                both["the second answer won both times"] += 1
            elif v == w == 3:
                both["tie in both orders"] += 1
            else:
                both["a tie in one order only"] += 1
    total = sum(both.values())
    print("Pairs judged in both orders: %d" % total)
    for k, c in both.most_common():
        print("  %-34s %5d  %.1f%%" % (k, c, 100 * c / total))

    csv.field_size_limit(10 ** 9)
    votes = collections.defaultdict(list)
    human = os.path.join(sys.argv[1], "eval", "ratings-human", "vicuna_benchmark_human_annotations.csv")
    for r in csv.DictReader(open(human, newline="")):
        votes[r["hit_id_hash"]].append(r["answer"])
    same = sum(len(set(v)) == 1 for v in votes.values())
    split = sum(len(set(v)) == 3 for v in votes.values())
    print("Human raters: %d comparisons, %d people each.  All agree %.1f%%.  All three differ %.1f%%."
          % (len(votes), len(next(iter(votes.values()))), 100 * same / len(votes), 100 * split / len(votes)))


if __name__ == "__main__":
    main()
