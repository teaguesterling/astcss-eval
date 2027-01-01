"""A complete QLoRA run: check the rows, train, merge, and prove that the merge applied.

On a GPU, with your own data (JSON lines, each {"prompt": [chat messages], "completion": [one assistant message]}):

    python recipe_qlora.py --base Qwen/Qwen3.5-0.8B --train train.jsonl --val val.jsonl --out out/run1 --seed 1

If the model fits in 16 bits, add --quant none. Then score it with score.py.

On any computer, as a test of the recipe itself (practice model, CPU, under a minute):

    python tinylab.py 3000 && python recipe_qlora.py --smoke
"""
import argparse
import gc
import os
import sys

import torch
from datasets import load_dataset
from peft import LoraConfig
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from trl import SFTConfig, SFTTrainer

from merge import merge


def check_rows(tok, rows, max_len, allow=0.0):
    """Refuse to train when rows do not fit."""
    lengths = sorted(len(tok.apply_chat_template(r["prompt"] + r["completion"], tokenize=True, return_dict=True)["input_ids"])
                     for r in rows)
    cut = sum(n > max_len for n in lengths)
    pick = lambda q: lengths[int(q * (len(lengths) - 1))]
    print("rows %d   tokens: median %d, p99 %d, max %d   over the %d cap: %d (%.1f%%)"
          % (len(rows), pick(.5), pick(.99), lengths[-1], max_len, cut, 100 * cut / len(rows)))
    if cut > allow * len(rows):
        raise SystemExit("Some rows are longer than --max-len. Raise it, or shorten the rows, before you train.")


def show_labels(tok, dataset):
    """Decode only the tokens that the trainer will score. Read this line before every run."""
    row = dataset[0]
    print("row    %r" % tok.decode(row["input_ids"]))
    print("scored %r" % tok.decode([t for t in row["labels"] if t != -100]))


def load_base(path, quant, cpu):
    dtype = torch.float32 if cpu else torch.bfloat16
    bnb = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True,
                             bnb_4bit_compute_dtype=dtype) if quant == "4bit" else None
    return AutoModelForCausalLM.from_pretrained(path, quantization_config=bnb, dtype=dtype,
                                                device_map="cpu" if cpu else {"": 0})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base")
    ap.add_argument("--train", help="rows to learn from")
    ap.add_argument("--val", help="rows kept aside, only to watch the loss. This is not your eval")
    ap.add_argument("--out", default="out/recipe")
    ap.add_argument("--quant", choices=("4bit", "none"), default="4bit")
    ap.add_argument("--max-len", type=int, default=1024)
    ap.add_argument("--allow-cut", type=float, default=0.0, help="fraction of rows that may be over the cap")
    ap.add_argument("--epochs", type=float, default=2)
    ap.add_argument("--max-steps", type=int, default=-1, help="stop early, for a rehearsal")
    ap.add_argument("--longest-first", action="store_true", help="for a memory test, with --max-steps 10")
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--batch", type=int, default=4)
    ap.add_argument("--accum", type=int, default=4)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--smoke", action="store_true", help="practice model and practice data, on the CPU")
    if "--smoke" in sys.argv:
        ap.set_defaults(max_len=32, lr=2e-3, rank=8, batch=16, accum=2, epochs=5)
    args = ap.parse_args()

    if args.smoke:
        import smoke
        args.base, train, val, tok = smoke.setup()
    else:
        tok = AutoTokenizer.from_pretrained(args.base)
        train = load_dataset("json", data_files=args.train, split="train")
        val = load_dataset("json", data_files=args.val, split="train")
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token

    check_rows(tok, train, args.max_len, args.allow_cut)
    check_rows(tok, val, args.max_len, args.allow_cut)
    if args.longest_first:
        size = lambda r: len(str(r["prompt"])) + len(str(r["completion"]))
        train = train.select(sorted(range(len(train)), key=lambda i: -size(train[i]))[:args.batch * args.accum * 10])

    trainer = SFTTrainer(
        model=load_base(args.base, args.quant, cpu=args.smoke),
        processing_class=tok,
        train_dataset=train,
        eval_dataset=val,
        peft_config=LoraConfig(r=args.rank, lora_alpha=2 * args.rank, lora_dropout=0.05,
                               target_modules="all-linear", task_type="CAUSAL_LM"),
        args=SFTConfig(
            output_dir=args.out, seed=args.seed, max_length=args.max_len,
            num_train_epochs=args.epochs, max_steps=args.max_steps,
            learning_rate=args.lr, lr_scheduler_type="cosine", warmup_steps=0.05, max_grad_norm=1.0,
            per_device_train_batch_size=args.batch, gradient_accumulation_steps=args.accum,
            eval_strategy="epoch", save_strategy="epoch", logging_steps=10, report_to="none",
            bf16=not args.smoke, use_cpu=args.smoke, gradient_checkpointing=not args.smoke),
    )
    show_labels(tok, trainer.train_dataset)
    trainer.model.print_trainable_parameters()
    trainer.train()
    if torch.cuda.is_available():
        print("peak memory on the card: %.1f GB" % (torch.cuda.max_memory_allocated() / 1e9))
    adapter = os.path.join(args.out, "adapter")
    trainer.save_model(adapter)
    if args.smoke:
        print("adapter on the %s base: " % args.quant, end="")
        smoke.score_rows(trainer.model)

    del trainer                                       # free the card before the merge
    gc.collect()
    torch.cuda.empty_cache()
    merged_dir = os.path.join(args.out, "merged")
    merged = merge(args.base, adapter, merged_dir, dtype=torch.float32 if args.smoke else torch.bfloat16)
    tok.save_pretrained(merged_dir)
    if args.smoke:
        print("merged model:            ", end="")
        smoke.score_rows(merged)
    print("Next: python score.py --model %s --eval your_eval.jsonl" % merged_dir)


if __name__ == "__main__":
    main()
