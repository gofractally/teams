"""Run the Teams plugin, terminal, and binary protocol tests in a temporary Cargo workspace.

Requires Python 3.12+, Git and Rust 1.100.0. Use --psibase and --psio to supply
local clones containing the pinned revisions. Set CARGO_NET_OFFLINE=true with
a populated Cargo cache. The two checkouts and this project are read-only.
"""
import argparse
import os
import runpy
from pathlib import Path
import shutil
import subprocess
import tarfile
from tempfile import TemporaryDirectory

PROJECT = Path(__file__).resolve().parents[1]
# The Cargo manifests and dependency lock precede the removal of app crates
# from the platform tree. All Teams application code comes from this checkout.
PSIBASE = "dcea9c728f779e3fd1c2b515b4c639d3470f5dba"
PSIO = "c9504032f069cdb49c6d6b7f6cf6a7add4a0413d"
TESTS = ["teams-client-plugin", "teams-client-api", "teams-cli-view"]


def export(repo, revision, destination, *paths):
    destination.mkdir(parents=True, exist_ok=True)
    archive = destination.parent / (revision + ".tar")
    subprocess.run(["git", "--no-replace-objects", "-C", repo.resolve(), "archive",
                    "-o", archive, revision, *paths], check=True)
    with tarfile.open(archive) as files:
        files.extractall(destination, filter="data")
    archive.unlink()


def stage(root, psibase, psio, inputs):
    export(psibase, PSIBASE, root, "packages", "rust", "external/psizam-artifact-codec",
           "apps", "APPS.toml")
    export(psio, PSIO, root / "external/psio", "rust")
    workspace = root / "packages/user"
    app = workspace / "Teams"

    def replace(source, target):
        if target.exists():
            shutil.rmtree(target)
        shutil.copytree(source, target)

    for crate, target in [
        ("teams-client-plugin", "client-plugin"),
        ("teams-client-api", "client-plugin/api"),
        ("teams-cli-view", "cli-view"),
        ("psibase_app_keys", "../../../rust/psibase_app_keys"),
        ("ipfs-client-api", "../Ipfs/client-plugin/api"),
        ("profiles-client-api", "../Profiles/client-plugin/api"),
        ("key-roots-client-api", "../KeyRoots/client-plugin/api"),
        ("xfiles-client-api", "../../local/XFiles/client/api"),
    ]:
        source = inputs.crate(crate)
        replace(source / "src", app / target / "src")
        for schema in ("schema.bin", "schema.graphql"):
            if (source / schema).is_file():
                shutil.copyfile(source / schema, app / target / schema)
        if (source / "tests").is_dir():
            replace(source / "tests", app / target / "tests")
    inputs.link(workspace, {
        "Teams/client-plugin": ["civility-client"],
        "Teams/cli-view": ["civility-term"],
        "KeyRoots/client-plugin/api": ["contacts-key-schema"],
    })
    replace(PROJECT / "tests/data", app / "tests/data")
    shutil.copyfile(PROJECT / "site/message-schema", app / "site/message-schema")
    return workspace


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--psibase", required=True, type=Path)
    parser.add_argument("--psio", type=Path, help="Defaults to PSIBASE/external/psio")
    parser.add_argument("--source", type=Path, help="Directory of provider CIDs or materialized library roots")
    parser.add_argument("--psidk", default="psidk", help="Path to the matching CID-aware SDK")
    parser.add_argument("--psinet", type=Path, help="Psinet checkout, defaults to PSIBASE/..")
    args = parser.parse_args()
    psinet = args.psinet or args.psibase.resolve().parent
    helper = psinet / "tools/native-workspace.py"
    if not helper.is_file():
        parser.error("Use --psinet to select the Psinet native test adapter")
    fixture = runpy.run_path(str(helper))["Fixture"]
    env = dict(os.environ, RUSTUP_TOOLCHAIN="1.100.0")
    with TemporaryDirectory(prefix="teams-native-") as tmp:
        scratch = Path(tmp)
        inputs = fixture(PROJECT, scratch, args.psidk, args.source)
        target = Path(env.get("CARGO_TARGET_DIR", scratch / "target")).resolve()
        if target.is_relative_to(PROJECT):
            parser.error("choose CARGO_TARGET_DIR outside this checkout")
        workspace = stage(scratch / "platform", args.psibase, args.psio or args.psibase / "external/psio", inputs)
        version = subprocess.check_output(["rustc", "-vV"], env=env, text=True)
        host = next(line.split()[1] for line in version.splitlines() if line.startswith("host: "))
        packages = [arg for name in TESTS for arg in ("-p", name)]
        subprocess.run(["cargo", "test", "--locked", "--target", host, "--target-dir", target,
                        *packages], cwd=workspace, env=env, check=True)


if __name__ == "__main__":
    main()
