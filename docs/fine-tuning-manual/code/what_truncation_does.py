"""Three ways to lose part of a row without an error message, and what the trainer then scores.

    python tinylab.py && python what_truncation_does.py
"""
import logging
import warnings

from peft import LoraConfig
from transformers import AutoModelForCausalLM
from trl import SFTConfig, SFTTrainer

import recipe_qlora
import smoke

warnings.filterwarnings("ignore")
logging.disable(logging.WARNING)


def prepared(rows, tok, base, cap):
    trainer = SFTTrainer(
        model=AutoModelForCausalLM.from_pretrained(base), processing_class=tok, train_dataset=rows,
        peft_config=LoraConfig(r=2, target_modules="all-linear", task_type="CAUSAL_LM"),
        args=SFTConfig(output_dir="out/trunc", max_length=cap, bf16=False, use_cpu=True, report_to="none"))
    return trainer.train_dataset


def main():
    base, rows, _, tok = smoke.setup()
    for cap in (32, 16, 12):
        d = prepared(rows, tok, base, cap)
        scored = [tok.decode([t for t in r["labels"] if t != -100]) for r in d]
        print("cap %2d: kept %d of %d rows; %d rows still teach the model to stop"
              % (cap, len(d), len(rows), sum(s.endswith("$") for s in scored)))
    text = rows[0]["prompt"][0]["content"] + "=" + rows[0]["completion"][0]["content"] + "$"
    print("cut from the end,   cap 12: %r" % text[:12])
    print("cut from the front, cap 12: %r   (the instruction is gone)" % text[-12:])
    try:
        recipe_qlora.check_rows(tok, rows, 16)
    except SystemExit as e:
        print("check_rows says:", e)


if __name__ == "__main__":
    main()
