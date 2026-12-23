"""Install the per-user, socket-activated Sketchpad tab helper on macOS."""
import ctypes
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys

LABEL = "com.kespinoza.composer.sketchpad"
HOME = Path.home()
PLIST = HOME / "Library" / "LaunchAgents" / (LABEL + ".plist")
SUPPORT = HOME / "Library" / "Application Support" / "Composer Sketchpad"
DOMAIN = "gui/" + str(os.getuid())


def serve(node, frontend):
    sockets = ctypes.POINTER(ctypes.c_int)()
    count = ctypes.c_size_t()
    err = ctypes.CDLL(None).launch_activate_socket(
        b"Sketchpad", ctypes.byref(sockets), ctypes.byref(count)
    )
    if err or count.value != 1:
        raise RuntimeError("Expected a single Sketchpad loopback socket")
    os.dup2(sockets[0], 3)
    os.set_inheritable(3, True)
    os.execv(node, [node, str(SUPPORT / "browser.cjs"), frontend])


def unload():
    if not PLIST.exists():
        return
    if plistlib.loads(PLIST.read_bytes())["Label"] != LABEL:
        raise RuntimeError("Unrecognized LaunchAgent")
    if subprocess.run(["launchctl", "print", DOMAIN + "/" + LABEL],
                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        subprocess.run(["launchctl", "bootout", DOMAIN, str(PLIST)], check=True)


def install(node, frontend, bundle):
    node = str(Path(node).resolve(strict=True))
    root = Path(frontend).resolve(strict=True)
    if not (root / "sketchpad.html").is_file() or not Path(bundle).is_file():
        raise RuntimeError("Build Sketchpad and its browser helper first")
    os.umask(0o077)
    SUPPORT.mkdir(parents=True, exist_ok=True)
    PLIST.parent.mkdir(parents=True, exist_ok=True)
    launcher = SUPPORT / "launch.py"
    spec = {
        "Label": LABEL,
        "ProgramArguments": ["/usr/bin/python3", "-I", str(launcher), "serve", node, str(root)],
        "Sockets": {"Sketchpad": {
            "SockFamily": "IPv4", "SockNodeName": "127.0.0.1",
            "SockServiceName": "43127", "SockType": "stream",
        }},
    }
    unload()
    shutil.copyfile(__file__, launcher)
    shutil.copyfile(bundle, SUPPORT / "browser.cjs")
    PLIST.write_bytes(plistlib.dumps(spec))
    subprocess.run(["launchctl", "bootstrap", DOMAIN, str(PLIST)], check=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["remove"]:
        unload()
        for file in [PLIST, SUPPORT / "launch.py", SUPPORT / "browser.cjs"]:
            file.unlink(missing_ok=True)
    elif sys.argv[1] == "serve":
        serve(*sys.argv[2:])
    else:
        install(*sys.argv[1:])
