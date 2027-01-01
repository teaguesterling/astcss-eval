#!/bin/sh
# Every practice-model result that the manual quotes, four runs at a time (about 5 minutes).
# Writes out/sweep.jsonl, and stops with an error if any run is missing.
set -e
export OMP_NUM_THREADS=1
mkdir -p out
for s in 1 2 3; do
  for m in full lora qlora; do
    echo "--method $m --seed $s"
    echo "--method $m --seed $s --mix-old 0.25"
  done
  for r in 1 2 4; do echo "--method qlora --seed $s --rank $r"; done
  for n in 10 30 100; do echo "--method qlora --seed $s --rows $n"; done
  echo "--method qlora --seed $s --no-mask"
done > out/sweep.txt
xargs -P 4 -I {} sh -c 'python compare_methods.py {}' < out/sweep.txt > out/sweep.jsonl 2> out/sweep.err
want=$(wc -l < out/sweep.txt); got=$(wc -l < out/sweep.jsonl)
[ "$want" = "$got" ] || { echo "only $got of $want runs finished, see out/sweep.err"; exit 1; }
echo "$got runs in out/sweep.jsonl"
