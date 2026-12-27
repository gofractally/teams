"""Run the checked-out Teams API, client plugin and terminal tests on the host."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
PSIBASE = "dcea9c728f779e3fd1c2b515b4c639d3470f5dba"
PSIO = "c9504032f069cdb49c6d6b7f6cf6a7add4a0413d"
RUST = "1.100.0"


def export(repo, revision, dest, *paths):
    """Read the pinned SDK and workspace without changing either checkout."""
    dest.mkdir(parents=True, exist_ok=True)
    archive = dest.parent / (revision + ".tar")
    subprocess.run(["git", "--no-replace-objects", "-C", repo, "archive",
                    "-o", archive, revision, *paths], check=True)
    with tarfile.open(archive) as files:
        files.extractall(dest, filter="data")
    archive.unlink()


def stage(temp, platform, psio):
    root = temp / "platform"
    export(platform, PSIBASE, root, "packages", "rust", "external/psizam-artifact-codec",
           "apps", "APPS.toml")
    export(psio, PSIO, root / "external/psio", "rust")
    workspace = root / "packages/user"
    app = workspace / "Teams"
    library = workspace / "CommonApi/common/packages/common-lib/src"
    for name in ("badge.ts", "badge-stand-in.ts"):
        if (ROOT / "tests/common" / name).read_bytes() != (library / name).read_bytes():
            raise ValueError(f"{name} does not match the pinned Home library")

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
        source = ROOT / "rust" / crate
        replace(source / "src", app / target / "src")
        for schema in ("schema.bin", "schema.graphql"):
            if (source / schema).exists():
                shutil.copyfile(source / schema, app / target / schema)
    replace(ROOT / "rust/teams-client-plugin/tests", app / "client-plugin/tests")
    replace(ROOT / "rust/teams-cli-view/tests", app / "cli-view/tests")
    replace(ROOT / "tests/data", app / "tests/data")
    shutil.copyfile(ROOT / "site/message-schema", app / "site-settings/message-schema")
    return workspace


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--psibase", required=True, type=Path, help="Git checkout containing the pinned Psibase revision")
    parser.add_argument("--psio", type=Path, help="Git checkout of PSIO, defaults to PSIBASE/external/psio")
    args = parser.parse_args()
    env = dict(os.environ, RUSTUP_TOOLCHAIN=RUST)
    with TemporaryDirectory(prefix="teams-native-") as tmp:
        scratch = Path(tmp)
        target = Path(env.get("CARGO_TARGET_DIR", scratch / "target")).resolve()
        if target.is_relative_to(ROOT):
            parser.error("choose CARGO_TARGET_DIR outside this checkout")
        workspace = stage(scratch, args.psibase, args.psio or args.psibase / "external/psio")
        version = subprocess.check_output(["rustc", "-vV"], env=env, text=True)
        host = next(line.split()[1] for line in version.splitlines() if line.startswith("host: "))
        subprocess.run(["cargo", "test", "--release", "--locked", "--target", host,
                        "--target-dir", target, "-p", "teams-client-api", "-p", "teams-client-plugin",
                        "-p", "teams-cli-view"], cwd=workspace, env=env, check=True)


if __name__ == "__main__":
    main()
