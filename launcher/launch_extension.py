"""
Launcher for Messenger Lock & Intruder Guard on Chrome and Microsoft Edge.

Usage:
    pythonw.exe launch_extension.py [chrome|edge|both]

Note:
    --load-extension only applies when starting a fresh browser process.
    If Chrome or Edge is already running in the background (including system
    tray / Startup Boost), close it first or use a separate --user-data-dir.
"""

import os
import subprocess
import sys
from pathlib import Path

EXTENSION_DIR = Path(__file__).resolve().parent.parent

BROWSER_PATHS = {
    "chrome": [
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / r"Google\Chrome\Application\chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / r"Google\Chrome\Application\chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / r"Google\Chrome\Application\chrome.exe",
    ],
    "edge": [
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / r"Microsoft\Edge\Application\msedge.exe",
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / r"Microsoft\Edge\Application\msedge.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / r"Microsoft\Edge\Application\msedge.exe",
    ],
}


def find_executable(browser: str) -> Path | None:
    for candidate in BROWSER_PATHS.get(browser, []):
        if candidate.is_file():
            return candidate
    return None


def launch_browser(browser: str) -> bool:
    exe = find_executable(browser)
    if not exe:
        return False

    args = [
        str(exe),
        f"--load-extension={EXTENSION_DIR}",
    ]

    creationflags = 0
    if os.name == "nt":
        creationflags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP

    subprocess.Popen(args, creationflags=creationflags)
    return True


def main() -> None:
    target = sys.argv[1].lower() if len(sys.argv) > 1 else "both"
    targets = ["chrome", "edge"] if target == "both" else [target]

    for browser in targets:
        launch_browser(browser)


if __name__ == "__main__":
    main()
