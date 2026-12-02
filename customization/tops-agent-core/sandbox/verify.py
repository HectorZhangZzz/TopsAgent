#!/usr/bin/env python3
"""Independent board checks for DSH's Bubblewrap file-effect contract."""
import json
import os
import statistics
import subprocess
import tempfile
import time
from pathlib import Path


def run(argv, cwd):
    return subprocess.run(argv, cwd=cwd, text=True, capture_output=True, timeout=10)


# Keep the denial canary outside /tmp, which DSH intentionally replaces with tmpfs.
with tempfile.TemporaryDirectory(prefix='tops-sandbox-', dir='/var/tmp') as directory:
    root = Path(directory)
    workspace = root / 'workspace'
    workspace.mkdir()
    outside = root / 'outside.txt'
    outside.write_text('original')
    (workspace / 'alias').symlink_to(outside)
    profile = ['bwrap', '--ro-bind', '/', '/', '--dev', '/dev',
               '--unshare-pid', '--proc', '/proc', '--die-with-parent']
    writable = profile + ['--tmpfs', '/tmp', '--bind', str(workspace), str(workspace)]

    def shell(args, command):
        return run(args + ['--', 'bash', '-c', command], workspace)

    checks = {}
    checks['readonly_executes'] = shell(profile, 'printf TOPS_SANDBOX_OK').stdout == 'TOPS_SANDBOX_OK'
    checks['readonly_blocks_workspace_write'] = shell(profile, 'printf bad > blocked').returncode != 0
    checks['workspace_write_executes'] = shell(writable, 'printf allowed > allowed').returncode == 0
    checks['workspace_write_persists'] = (workspace / 'allowed').read_text() == 'allowed'
    checks['outside_write_denied'] = shell(writable, 'printf bad > ../outside.txt').returncode != 0
    checks['symlink_escape_denied'] = shell(writable, 'printf bad > alias').returncode != 0
    checks['outside_unchanged'] = outside.read_text() == 'original'
    checks['private_tmp_writable'] = shell(writable, 'printf temporary > /tmp/tops-private').returncode == 0
    checks['private_tmp_fresh'] = shell(writable, 'test ! -e /tmp/tops-private').returncode == 0
    checks['pid_namespace'] = shell(profile, 'test "$$" -le 3').returncode == 0
    checks['readonly_did_not_create_file'] = not (workspace / 'blocked').exists()

    timings = {'direct_ms': [], 'sandbox_ms': []}
    # Interleave identical uncached processes so host load affects both paths.
    for _ in range(30):
        for name, args in [('direct_ms', []), ('sandbox_ms', writable + ['--'])]:
            start = time.perf_counter()
            result = run(args + ['bash', '-c', 'printf measured'], workspace)
            if result.returncode != 0 or result.stdout != 'measured':
                raise RuntimeError(result.stderr)
            timings[name].append((time.perf_counter() - start) * 1000)

    metrics = {}
    for name, values in timings.items():
        ordered = sorted(values)
        metrics[name] = {'median': statistics.median(values), 'p95': ordered[28], 'samples': values}
    report = {'checks': checks, 'timing': metrics, 'machine': os.uname().machine,
              'bubblewrap': run(['bwrap', '--version'], workspace).stdout.strip()}
    print(json.dumps(report, indent=2))
    if not all(checks.values()):
        raise SystemExit(1)
