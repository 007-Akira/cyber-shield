"""Extract only inference artifacts from the owner's model archive."""
import argparse
from pathlib import Path
import shutil
import zipfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path)
parser.add_argument("--output", type=Path, default=Path(".local/models/cybershield-model"))
args = parser.parse_args()
required = {"model.safetensors", "config.json", "cybershield_metadata.json", "tokenizer_config.json", "tokenizer.json", "special_tokens_map.json", "vocab.txt"}
with zipfile.ZipFile(args.archive) as archive:
    members = {Path(item.filename).name: item for item in archive.infolist() if not item.is_dir() and Path(item.filename).name in required}
    if set(members) != required or sum(item.file_size for item in members.values()) > 2_000_000_000:
        raise ValueError("Archive lacks required artifacts or exceeds the supported size")
    if any(args.output.joinpath(name).exists() for name in required):
        raise FileExistsError("Model artifacts already exist. Choose a fresh --output directory to install another version.")
    args.output.mkdir(parents=True, exist_ok=True)
    for name, info in members.items():
        if ((info.external_attr >> 16) & 0o170000) == 0o120000:
            raise ValueError("Symlink artifacts are not supported")
        with archive.open(info) as source, args.output.joinpath(name).open("xb") as target:
            shutil.copyfileobj(source, target)
print(f"Extracted inference artifacts to {args.output}; no training data extracted.")
