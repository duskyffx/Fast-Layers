# Python runtime locks

`whisper.lock.txt` (Speech2Subs) and `vocal.lock.txt` (Vocal Remover) pin every Python
package, including dependencies, with SHA-256 hashes. The panel installs them with
`uv pip install --require-hashes`, so a changed or replaced package on PyPI fails the
install instead of silently landing on users' machines.

The marker in each environment (`.fasttools-ready`) contains a hash of its lock file:
editing a lock file makes the next run update the environment automatically.

`*.in` are the top-level requirements. To regenerate a lock (Windows, from this folder):

```bash
uv pip compile whisper.in -o whisper.lock.txt --generate-hashes --python-version 3.11 --python-platform x86_64-pc-windows-msvc --torch-backend cpu --default-index https://pypi.org/simple --no-header
```

Use the same command with `vocal.in` / `vocal.lock.txt`. `vocal-cuda.lock.txt` is the
NVIDIA build of the Vocal Remover engine: compile `vocal-cuda.in` with `--torch-backend cu128`
(the panel installs it with the same backend). Test the result on a clean environment
before publishing.
