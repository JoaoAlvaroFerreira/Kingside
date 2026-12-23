"""Writes the Maia-3 5M checkpoint in the form android/app/src/main/cpp/maia/maia.cpp reads.

    python scripts/convert-maia.py maia3-5m.pt android/app/src/main/assets/maia3-5m.bin

The checkpoint is maia3-5m.pt from https://huggingface.co/UofTCSSLab/Maia3-5M (revision b6559de),
by CSSLab, AGPL-3.0. Needs torch. Half precision, move prediction only: the value and time heads
are left out.
"""
import sys
import torch

checkpoint = torch.load(sys.argv[1], map_location="cpu", weights_only=True)
state = checkpoint.get("model_state_dict", checkpoint)

names = ["smolgen_shared_weight", "elo_embedding_low.weight", "elo_embedding_high.weight",
         "token_projection.weight", "token_projection.bias"]
for block in range(8):
    names += [f"transformer.layers.{block}.{name}" for name in (
        "self_attn.mha.in_proj_weight", "self_attn.mha.out_proj.weight",
        "self_attn.sm2.weight", "self_attn.sm2.bias", "self_attn.ln1.weight", "self_attn.ln1.bias",
        "self_attn.sm3.weight", "self_attn.sm3.bias", "self_attn.ln2.weight", "self_attn.ln2.bias",
        "linear1.weight", "linear1.bias", "linear2.weight", "linear2.bias",
        "norm1.weight", "norm2.weight")]
names += ["transformer.norm.weight", "transformer.norm.bias",
          "proj_sq_from.weight", "proj_sq_to.weight", "promo_bias_proj.weight"]

with open(sys.argv[2], "wb") as out:
    out.write(b"MAIA3-5M")
    for name in names:
        out.write(state[name].half().numpy().astype("<f2").tobytes())
