"""Windows launcher with local settings and a managed loopback server."""
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import threading
import time
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
from urllib.request import Request, urlopen
import webbrowser

STARTUP_ENV = dict(os.environ)

SOURCE_ROOT = Path(__file__).resolve().parents[1]
PACKAGED = getattr(sys, "frozen", False)
BUNDLE = Path(getattr(sys, "_MEIPASS", SOURCE_ROOT))
PROGRAM = Path(sys.executable).parent if PACKAGED else SOURCE_ROOT
EXTENDED = (BUNDLE / "installer" / "edition.txt").read_text(encoding="utf8").strip() == "extended"
TITLE = "Price Change Explainer Extended" if EXTENDED else "Price Change Explainer"
STATE = Path(os.environ.get("APPDATA", str(Path.home()))) / TITLE
SETTINGS = STATE / "settings.json"
AI_SIGNAL = STATE / "verify-ai-key"
SAMPLE = (PROGRAM / "sample_data").resolve()
SETTING_NAMES = {"LLM_API_KEY", "LLM_MODEL", "LEGACY_EXPORTS", "LEGACY_COMPANY"}
if not PACKAGED:
    sys.path.insert(0, str(SOURCE_ROOT / "src" / ("importer" if EXTENDED else "")))

from legacy import import_snapshot


def load_settings():
    if not SETTINGS.exists():
        return {}
    try:
        settings = json.loads(SETTINGS.read_text(encoding="utf8"))
    except (ValueError, OSError) as error:
        raise ValueError("Saved settings could not be read.") from error
    if not isinstance(settings, dict) or any(
        name not in SETTING_NAMES or not isinstance(value, str) for name, value in settings.items()
    ):
        raise ValueError("Saved settings have an unsupported format.")
    return settings


def save_settings(settings):
    STATE.mkdir(parents=True, exist_ok=True)
    temporary = SETTINGS.with_suffix(".tmp")
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf8") as stream:
        json.dump(settings, stream)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, SETTINGS)


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        try:
            probe.bind(("127.0.0.1", 8092 if EXTENDED else 8091))
        except OSError:
            probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def validate_key(key, model):
    body = json.dumps({"model": model, "max_completion_tokens": 24,
                       "messages": [{"role": "user", "content": "Reply with OK."}]}).encode()
    query = Request("https://api.openai.com/v1/chat/completions", body, {
        "Authorization": "Bearer " + key, "Content-Type": "application/json",
    })
    with urlopen(query, timeout=12) as response:
        if response.status != 200:
            raise ValueError("Provider could not verify this key.")


def effective_settings(saved):
    return {name: STARTUP_ENV.get(name, value) for name, value in saved.items()}


class Launcher:
    def __init__(self, window):
        self.window = window
        self.window.title(TITLE)
        self.window.minsize(520, 200)
        self.window.protocol("WM_DELETE_WINDOW", self.close)
        settings_error = False
        try:
            self.saved = load_settings()
        except ValueError:
            self.saved = {}
            settings_error = True
        self.service = None
        self.process = None
        self.generation = 0
        self.dialog = None
        self.frame = ttk.Frame(window, padding=20)
        self.frame.pack(fill="both", expand=True)
        self.status = tk.StringVar(value="Choose the legacy files and verify your AI key in Settings.")
        self.view()
        if self.saved:
            self.start()
        else:
            self.settings()
        if settings_error:
            self.status.set("Saved settings could not be read. Complete setup to replace them; existing portal data is kept.")
        self.window.after(1000, self.check_ai_status)

    def check_ai_status(self):
        try:
            if AI_SIGNAL.exists():
                AI_SIGNAL.unlink()
                self.status.set("The AI provider rejected the key. Verify your settings to use AI again.")
                self.settings()
        except OSError:
            pass
        self.window.after(1000, self.check_ai_status)

    def view(self):
        for child in self.frame.winfo_children():
            child.destroy()
        ttk.Label(self.frame, text=TITLE, font=("Segoe UI", 17, "bold")).pack(anchor="w")
        ttk.Label(self.frame, textvariable=self.status, wraplength=465).pack(anchor="w", pady=12)
        ttk.Button(self.frame, text="Settings", command=self.settings).pack(anchor="w")
        ttk.Label(self.frame, text="Keep this window open while using the browser.").pack(anchor="w", pady=8)

    def settings(self):
        if self.dialog is not None and self.dialog.winfo_exists():
            self.dialog.lift()
            return
        dialog = self.dialog = tk.Toplevel(self.window)
        dialog.title("First-run setup" if not self.saved else "Settings")
        dialog.transient(self.window)
        dialog.grab_set()
        content = ttk.Frame(dialog, padding=18)
        content.pack(fill="both", expand=True)
        content.columnconfigure(1, weight=1)
        values = {}
        tested = [None]

        def field(label, name, row, value="", secret=False, folder=False, parent=content):
            variable = tk.StringVar(value=value)
            values[name] = variable
            ttk.Label(parent, text=label).grid(row=row, column=0, sticky="w", padx=(0, 8), pady=4)
            ttk.Entry(parent, textvariable=variable, show="•" if secret else "", width=36).grid(row=row, column=1, sticky="ew", pady=4)
            if folder:
                ttk.Button(parent, text="Browse…", command=lambda: pick(variable)).grid(row=row, column=2, padx=(8, 0))
            variable.trace_add("write", changed)

        def pick(variable):
            selected = filedialog.askdirectory(parent=dialog, mustexist=True)
            if selected:
                variable.set(selected)

        def changed(*_):
            tested[0] = None
            if "save" in controls:
                controls["save"].state(["disabled"])

        def sample():
            values["LEGACY_EXPORTS"].set(str(SAMPLE / "exports"))
            values["LEGACY_COMPANY"].set(str(SAMPLE / "company_files"))
            notice.set("Sample selected. Test the key to check the files and provider together.")

        def current():
            return {name: value.get().strip() if name != "ADMIN_PASSWORD" else value.get() for name, value in values.items()}

        def check():
            config = effective_settings(current())
            controls["test"].state(["disabled"])
            notice.set("Reading the selected files and testing the API key…")

            def run_checks():
                try:
                    if not config["LLM_API_KEY"] or not config["LLM_MODEL"]:
                        raise ValueError("Enter your API key and model name.")
                    snapshot = import_snapshot(config["LEGACY_EXPORTS"], config["LEGACY_COMPANY"])
                    if "ADMIN_EMAIL" in config and (not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", config["ADMIN_EMAIL"])
                            or len(config["ADMIN_NAME"]) < 2 or len(config["ADMIN_PASSWORD"]) < 12
                            or len(config["ADMIN_PASSWORD"].encode()) > 72):
                        raise ValueError("Enter a name, email and administrator password of 12–72 bytes.")
                except (OSError, ValueError, KeyError) as error:
                    self.window.after(0, completed, None, str(error))
                    return
                try:
                    validate_key(config["LLM_API_KEY"], config["LLM_MODEL"])
                except (OSError, ValueError):
                    self.window.after(0, completed, None, "The provider could not verify this key. Check your key, model and connection.")
                    return
                count = len(snapshot["products"])
                workbooks = sum(1 for path in Path(config["LEGACY_COMPANY"]).rglob("*.xlsx")
                                if not path.name.startswith("~$"))
                suppliers = len(snapshot["vendors"])
                self.window.after(0, completed, config,
                                  f"Key verified. Found {count} products, {suppliers} suppliers and "
                                  f"{workbooks} company workbooks, including {len(snapshot['old'])} prior-year BOMs.")

            threading.Thread(target=run_checks, daemon=True).start()

        def completed(config, message):
            if not dialog.winfo_exists():
                return
            controls["test"].state(["!disabled"])
            notice.set(message)
            if config is not None and config == effective_settings(current()):
                tested[0] = config
                controls["save"].state(["!disabled"])

        def save():
            config = current()
            if effective_settings(config) != tested[0]:
                return
            proposed = {name: value for name, value in config.items() if not name.startswith("ADMIN_")}
            try:
                if EXTENDED and "ADMIN_EMAIL" in config:
                    self.initialize_extended(effective_settings(config))
                save_settings(proposed)
            except (OSError, ValueError, subprocess.SubprocessError):
                notice.set("The settings could not be saved. Check the administrator details and data folder.")
                return
            self.saved = proposed
            dialog.destroy()
            self.start(reimport=True)

        notice = tk.StringVar()
        controls = {}
        field("AI service key", "LLM_API_KEY", 0, self.saved.get("LLM_API_KEY", ""), secret=True)
        ttk.Button(content, text="Get an API key", command=lambda: webbrowser.open("https://platform.openai.com/api-keys")).grid(row=0, column=2, padx=8)
        advanced = ttk.LabelFrame(content, text="Advanced")
        advanced.grid(row=1, column=0, columnspan=3, sticky="ew", pady=4)
        advanced.columnconfigure(1, weight=1)
        advanced_open = tk.BooleanVar(value=False)
        advanced_button = ttk.Button(content, text="Show advanced settings",
                                     command=lambda: toggle_advanced())
        advanced_button.grid(row=2, column=0, columnspan=3, sticky="w")
        field("Model", "LLM_MODEL", 0, self.saved.get("LLM_MODEL", "gpt-4o-mini"), parent=advanced)
        advanced.grid_remove()

        def toggle_advanced():
            if advanced_open.get():
                advanced.grid_remove()
                advanced_button.configure(text="Show advanced settings")
                advanced_open.set(False)
            else:
                advanced.grid()
                advanced_button.configure(text="Hide advanced settings")
                advanced_open.set(True)

        field("SAP export folder", "LEGACY_EXPORTS", 3, self.saved.get("LEGACY_EXPORTS", ""), folder=True)
        field("Company workbook folder", "LEGACY_COMPANY", 4, self.saved.get("LEGACY_COMPANY", ""), folder=True)
        if EXTENDED and not self.saved:
            field("Administrator name", "ADMIN_NAME", 5)
            field("Administrator email", "ADMIN_EMAIL", 6)
            field("Administrator password", "ADMIN_PASSWORD", 7, secret=True)
        ttk.Button(content, text="Use sample data", command=sample).grid(row=8, column=0, sticky="w", pady=8)
        controls["test"] = ttk.Button(content, text="Test key", command=check)
        controls["test"].grid(row=8, column=1, sticky="w")
        controls["save"] = ttk.Button(content, text="Save and start", command=save, state="disabled")
        controls["save"].grid(row=8, column=2, padx=8)
        ttk.Label(content, textvariable=notice, wraplength=450).grid(row=9, columnspan=3, sticky="w", pady=8)

    def extended_env(self, config):
        root = PROGRAM if PACKAGED else SOURCE_ROOT / "src"
        return root, {**os.environ, **config, "DB_PATH": str(STATE / "procurement.sqlite"),
                      "AI_PROMPT_PATH": str(PROGRAM / "prompts" / "reason-themes-v1.txt"),
                      "AI_LOG_PATH": str(STATE / "ai-runs.jsonl"),
                      "AI_SETTINGS_SIGNAL": str(AI_SIGNAL),
                      **({"PYTHON_BIN": sys.executable, "IMPORT_PACKAGED": "true"} if PACKAGED else {})}

    def initialize_extended(self, config):
        root, env = self.extended_env(config)
        node = str(root / "node.exe") if PACKAGED else "node"
        subprocess.run([node, "scripts/operate.mjs", "bootstrap"], cwd=root, env=env, timeout=20,
                       check=True, creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)

    def start(self, reimport=False):
        self.stop()
        generation = self.generation
        port = free_port()
        url = f"http://127.0.0.1:{port}"
        self.status.set("Starting the local portal…")
        config = effective_settings(self.saved)

        def ready():
            if generation == self.generation:
                self.status.set(f"Open in your browser at {url}")
                webbrowser.open(url)

        def run():
            try:
                if EXTENDED:
                    root, env = self.extended_env(config)
                    env.update(HOST="127.0.0.1", NITRO_HOST="127.0.0.1", PORT=str(port), NITRO_PORT=str(port),
                               PUBLIC_ORIGIN=url, COOKIE_SECURE="false", NODE_ENV="production")
                    node = str(root / "node.exe") if PACKAGED else "node"
                    quiet = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
                    command = "import" if reimport else "init"
                    subprocess.run([node, "scripts/operate.mjs", command], cwd=root, env=env,
                                   creationflags=quiet, timeout=60, check=True)
                    if generation != self.generation:
                        return
                    self.process = subprocess.Popen([node, ".output/server/index.mjs"], cwd=root, env=env,
                                                    creationflags=quiet, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    for _ in range(60):
                        try:
                            with urlopen(url + "/api/health", timeout=1) as response:
                                if response.status == 200:
                                    self.window.after(0, ready)
                                    return
                        except OSError:
                            if self.process.poll() is not None or generation != self.generation:
                                break
                            time.sleep(.25)
                    raise RuntimeError("Could not start the local server.")
                from app import create_app
                from waitress import create_server

                os.environ.update(config)
                os.environ["AI_SETTINGS_SIGNAL"] = str(AI_SIGNAL)
                os.environ["AI_LOG_PATH"] = str(STATE / "ai-runs.jsonl")
                os.environ["AI_PROMPT_PATH"] = str(PROGRAM / "prompts" / "reason-themes-v1.txt")
                app = create_app(config["LEGACY_EXPORTS"], config["LEGACY_COMPANY"])
                server = create_server(app, host="127.0.0.1", port=port)
                if generation != self.generation:
                    server.close()
                    return
                self.service = server
                self.window.after(0, ready)
                server.run()
            except (KeyError, OSError, ValueError, RuntimeError, subprocess.SubprocessError):
                if generation == self.generation:
                    self.window.after(0, self.status.set, "The portal could not start. Open Settings and check the data folders.")

        threading.Thread(target=run, daemon=True).start()

    def stop(self):
        self.generation += 1
        if self.service:
            self.service.close()
            self.service = None
        if self.process:
            self.process.terminate()
            try:
                self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.kill()
            self.process = None

    def close(self):
        self.stop()
        self.window.destroy()


if __name__ == "__main__":
    if "--import-json" in sys.argv:
        data = import_snapshot(sys.argv[2], sys.argv[3])
        Path(sys.argv[4]).write_text(json.dumps(data, ensure_ascii=True), encoding="utf8")
    else:
        window = tk.Tk()
        Launcher(window)
        window.mainloop()
