#!/usr/bin/env python3
"""Simple GUI launcher for batch_add_text.py."""

from __future__ import annotations

import mimetypes
import re
import subprocess
import sys
import threading
import time
import shutil
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from tkinter import (
    BOTH,
    END,
    HORIZONTAL,
    LEFT,
    RIGHT,
    W,
    BooleanVar,
    Button,
    Checkbutton,
    Entry,
    Frame,
    Label,
    LabelFrame,
    Radiobutton,
    StringVar,
    Text,
    Tk,
    Toplevel,
    filedialog,
    messagebox,
)
from tkinter import ttk
from tkinter.colorchooser import askcolor

try:
    from PIL import Image, ImageTk
except Exception as exc:  # pragma: no cover - user-facing import guard
    raise SystemExit(
        "缺少 Pillow 依赖。请先运行 RUN_MAC.command 或 RUN_WINDOWS.bat，"
        "或者执行：python -m pip install -r requirements.txt"
    ) from exc


ROOT = Path(__file__).resolve().parent
ENGINE = ROOT / "batch_add_text.py"
RUNTIME_INPUTS = ROOT / "_runtime_inputs"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}


class BatchTextApp:
    def __init__(self, root: Tk) -> None:
        self.root = root
        self.root.title("批量图片加字 / 替换文字")
        self.root.geometry("960x860")
        self.root.minsize(900, 760)

        self.image_source_mode = StringVar(value="folder")
        self.input_dir = StringVar(value=str(ROOT / "input_images"))
        self.output_dir = StringVar(value=str(ROOT / "output_images"))
        self.selected_files: list[Path] = []
        self.selected_files_label = StringVar(value="未选择图片")
        self.source_mode = StringVar(value="text")
        self.csv_path = StringVar(value="")
        self.template = StringVar(value="")
        self.position = StringVar(value="bottom-right")
        self.font_size = StringVar(value="48")
        self.text_color = StringVar(value="white")
        self.stroke_color = StringVar(value="black")
        self.stroke_width = StringVar(value="2")
        self.use_box = BooleanVar(value=True)
        self.replace_old = BooleanVar(value=False)
        self.clear_area = StringVar(value="")
        self.text_xy = StringVar(value="")
        self.clear_color = StringVar(value="255,255,255,255")
        self.suffix = StringVar(value="_new")

        self._build()

    def _build(self) -> None:
        outer = Frame(self.root, padx=14, pady=12)
        outer.pack(fill=BOTH, expand=True)

        self._build_paths(outer)
        self._build_text_source(outer)
        self._build_style(outer)
        self._build_replace(outer)
        self._build_actions(outer)

    def _build_paths(self, parent: Frame) -> None:
        section = LabelFrame(parent, text="1. 选择图片来源", padx=10, pady=8)
        section.pack(fill="x", pady=(0, 10))

        modes = Frame(section)
        modes.pack(fill="x", pady=(0, 6))
        Radiobutton(modes, text="选择文件夹", variable=self.image_source_mode, value="folder").pack(side=LEFT)
        Radiobutton(modes, text="多选本地图片", variable=self.image_source_mode, value="files").pack(side=LEFT, padx=(18, 0))
        Radiobutton(modes, text="粘贴图片 URL", variable=self.image_source_mode, value="urls").pack(side=LEFT, padx=(18, 0))

        self._path_row(section, "原图文件夹", self.input_dir, self.choose_input)

        row = Frame(section)
        row.pack(fill="x", pady=3)
        Label(row, text="本地图片", width=10, anchor=W).pack(side=LEFT)
        Entry(row, textvariable=self.selected_files_label, state="readonly").pack(side=LEFT, fill="x", expand=True, padx=6)
        Button(row, text="多选图片", command=self.choose_files, width=10).pack(side=RIGHT)

        Label(section, text="图片 URL，一行一个：").pack(anchor=W, pady=(6, 2))
        self.url_box = Text(section, height=3, wrap="word")
        self.url_box.pack(fill="x")

        self._path_row(section, "输出文件夹", self.output_dir, self.choose_output)

    def _path_row(self, parent: Frame, label: str, var: StringVar, command) -> None:
        row = Frame(parent)
        row.pack(fill="x", pady=3)
        Label(row, text=label, width=10, anchor=W).pack(side=LEFT)
        Entry(row, textvariable=var).pack(side=LEFT, fill="x", expand=True, padx=6)
        Button(row, text="选择", command=command, width=8).pack(side=RIGHT)

    def _build_text_source(self, parent: Frame) -> None:
        section = LabelFrame(parent, text="2. 填写要加上的文字", padx=10, pady=8)
        section.pack(fill="x", pady=(0, 10))

        modes = Frame(section)
        modes.pack(fill="x")
        Radiobutton(modes, text="所有图片用同一段文字", variable=self.source_mode, value="text").pack(side=LEFT)
        Radiobutton(modes, text="从 CSV 表格读取", variable=self.source_mode, value="csv").pack(side=LEFT, padx=(18, 0))

        Label(section, text="直接输入文字，可以换行：").pack(anchor=W, pady=(8, 2))
        self.text_box = Text(section, height=4, wrap="word")
        self.text_box.insert("1.0", "新品上架\n限时优惠")
        self.text_box.pack(fill="x")

        row = Frame(section)
        row.pack(fill="x", pady=(8, 3))
        Label(row, text="CSV 文件", width=10, anchor=W).pack(side=LEFT)
        Entry(row, textvariable=self.csv_path).pack(side=LEFT, fill="x", expand=True, padx=6)
        Button(row, text="选择", command=self.choose_csv, width=8).pack(side=RIGHT)

        row2 = Frame(section)
        row2.pack(fill="x", pady=3)
        Label(row2, text="模板", width=10, anchor=W).pack(side=LEFT)
        Entry(row2, textvariable=self.template).pack(side=LEFT, fill="x", expand=True, padx=6)
        Label(row2, text='可选，例如：{title}\\n{price}').pack(side=RIGHT)

    def _build_style(self, parent: Frame) -> None:
        section = LabelFrame(parent, text="3. 样式", padx=10, pady=8)
        section.pack(fill="x", pady=(0, 10))

        row = Frame(section)
        row.pack(fill="x", pady=3)
        Label(row, text="位置", width=8, anchor=W).pack(side=LEFT)
        ttk.Combobox(
            row,
            textvariable=self.position,
            values=[
                "top-left",
                "top-center",
                "top-right",
                "center",
                "bottom-left",
                "bottom-center",
                "bottom-right",
            ],
            width=16,
            state="readonly",
        ).pack(side=LEFT)
        Label(row, text="字号").pack(side=LEFT, padx=(18, 4))
        Entry(row, textvariable=self.font_size, width=8).pack(side=LEFT)
        Label(row, text="输出后缀").pack(side=LEFT, padx=(18, 4))
        Entry(row, textvariable=self.suffix, width=10).pack(side=LEFT)

        row2 = Frame(section)
        row2.pack(fill="x", pady=3)
        Label(row2, text="文字颜色", width=8, anchor=W).pack(side=LEFT)
        Entry(row2, textvariable=self.text_color, width=16).pack(side=LEFT)
        Button(row2, text="选颜色", command=lambda: self.choose_color(self.text_color), width=8).pack(side=LEFT, padx=(6, 16))
        Label(row2, text="描边颜色").pack(side=LEFT)
        Entry(row2, textvariable=self.stroke_color, width=16).pack(side=LEFT, padx=6)
        Button(row2, text="选颜色", command=lambda: self.choose_color(self.stroke_color), width=8).pack(side=LEFT)
        Label(row2, text="描边粗细").pack(side=LEFT, padx=(16, 4))
        Entry(row2, textvariable=self.stroke_width, width=6).pack(side=LEFT)
        Checkbutton(row2, text="显示半透明底板", variable=self.use_box).pack(side=LEFT, padx=(16, 0))

    def _build_replace(self, parent: Frame) -> None:
        section = LabelFrame(parent, text="4. 替换旧文字，可不填", padx=10, pady=8)
        section.pack(fill="x", pady=(0, 10))

        Checkbutton(section, text="先盖住旧文字，再写新文字", variable=self.replace_old).pack(anchor=W)

        row = Frame(section)
        row.pack(fill="x", pady=4)
        Label(row, text="旧文字区域", width=10, anchor=W).pack(side=LEFT)
        Entry(row, textvariable=self.clear_area).pack(side=LEFT, fill="x", expand=True, padx=6)
        Button(row, text="用样图框选", command=self.open_picker, width=12).pack(side=RIGHT)

        row2 = Frame(section)
        row2.pack(fill="x", pady=4)
        Label(row2, text="新文字坐标", width=10, anchor=W).pack(side=LEFT)
        Entry(row2, textvariable=self.text_xy).pack(side=LEFT, fill="x", expand=True, padx=6)
        Label(row2, text="格式：x,y").pack(side=RIGHT)

        row3 = Frame(section)
        row3.pack(fill="x", pady=4)
        Label(row3, text="遮盖颜色", width=10, anchor=W).pack(side=LEFT)
        Entry(row3, textvariable=self.clear_color, width=20).pack(side=LEFT, padx=6)
        Button(row3, text="选颜色", command=lambda: self.choose_color(self.clear_color, alpha=True), width=8).pack(side=LEFT)
        Label(row3, text="纯白背景用默认值即可").pack(side=LEFT, padx=(12, 0))

    def _build_actions(self, parent: Frame) -> None:
        actions = Frame(parent)
        actions.pack(fill="x", pady=(4, 8))
        Button(actions, text="开始处理", command=self.run, height=2, width=16).pack(side=LEFT)
        Button(actions, text="打开输出文件夹", command=self.open_output, height=2, width=16).pack(side=LEFT, padx=10)
        Label(actions, text="第一次建议先放 1 张图片测试，满意后再整批处理。").pack(side=LEFT, padx=10)

        self.progress = ttk.Progressbar(parent, mode="indeterminate", orient=HORIZONTAL)
        self.progress.pack(fill="x")

        self.log = Text(parent, height=9, wrap="word")
        self.log.pack(fill=BOTH, expand=True, pady=(8, 0))

    def choose_input(self) -> None:
        path = filedialog.askdirectory(title="选择原图文件夹", initialdir=self.input_dir.get() or str(ROOT))
        if path:
            self.input_dir.set(path)
            self.image_source_mode.set("folder")

    def choose_files(self) -> None:
        paths = filedialog.askopenfilenames(
            title="选择多张本地图片",
            filetypes=[("Images", "*.jpg *.jpeg *.png *.webp *.bmp *.tif *.tiff"), ("All files", "*.*")],
            initialdir=self.input_dir.get() or str(ROOT),
        )
        if paths:
            self.selected_files = [Path(p) for p in paths]
            self.selected_files_label.set(f"已选择 {len(self.selected_files)} 张图片")
            self.image_source_mode.set("files")

    def choose_output(self) -> None:
        path = filedialog.askdirectory(title="选择输出文件夹", initialdir=self.output_dir.get() or str(ROOT))
        if path:
            self.output_dir.set(path)

    def choose_csv(self) -> None:
        path = filedialog.askopenfilename(
            title="选择 CSV 文件",
            filetypes=[("CSV files", "*.csv"), ("All files", "*.*")],
            initialdir=str(ROOT),
        )
        if path:
            self.csv_path.set(path)
            self.source_mode.set("csv")

    def choose_color(self, target: StringVar, alpha: bool = False) -> None:
        result = askcolor(title="选择颜色")
        if not result or not result[0]:
            return
        r, g, b = [int(v) for v in result[0]]
        target.set(f"{r},{g},{b},255" if alpha else f"#{r:02x}{g:02x}{b:02x}")

    def append_log(self, text: str) -> None:
        self.log.insert(END, text)
        self.log.see(END)

    def thread_log(self, text: str) -> None:
        self.root.after(0, lambda value=text: self.append_log(value))

    def collect_config(self) -> dict[str, object]:
        input_dir = self.input_dir.get().strip()
        output_dir = self.output_dir.get().strip()
        if not input_dir or not output_dir:
            raise ValueError("请选择图片来源和输出文件夹。")

        image_source_mode = self.image_source_mode.get()
        urls = [line.strip() for line in self.url_box.get("1.0", END).splitlines() if line.strip()]
        if image_source_mode == "folder" and not Path(input_dir).exists():
            raise ValueError("原图文件夹不存在，请重新选择。")
        if image_source_mode == "files" and not self.selected_files:
            raise ValueError("请先点击“多选图片”，选择一张或多张本地图片。")
        if image_source_mode == "urls" and not urls:
            raise ValueError("请在 URL 输入框里粘贴图片链接，一行一个。")

        config: dict[str, object] = {
            "image_source_mode": image_source_mode,
            "input_dir": input_dir,
            "selected_files": [str(path) for path in self.selected_files],
            "urls": urls,
            "output_dir": output_dir,
            "position": self.position.get(),
            "font_size": self.font_size.get().strip() or "48",
            "text_color": self.text_color.get().strip() or "white",
            "stroke_color": self.stroke_color.get().strip() or "black",
            "stroke_width": self.stroke_width.get().strip() or "2",
            "suffix": self.suffix.get().strip(),
            "use_box": self.use_box.get(),
            "text_source_mode": self.source_mode.get(),
            "csv_path": self.csv_path.get().strip(),
            "template": self.template.get().strip(),
            "text": self.text_box.get("1.0", END).strip(),
            "replace_old": self.replace_old.get(),
            "clear_area": self.clear_area.get().strip(),
            "text_xy": self.text_xy.get().strip(),
            "clear_color": self.clear_color.get().strip() or "255,255,255,255",
        }

        if config["text_source_mode"] == "csv":
            if not config["csv_path"]:
                raise ValueError("请选择 CSV 文件，或切换为直接输入文字。")
        elif not config["text"]:
            raise ValueError("请输入要加上的文字。")

        return config

    def build_command(self, config: dict[str, object], input_dir: Path) -> list[str]:
        output_dir = str(config["output_dir"])

        cmd = [
            sys.executable,
            str(ENGINE),
            "--input-dir",
            str(input_dir),
            "--output-dir",
            output_dir,
            "--position",
            str(config["position"]),
            "--font-size",
            str(config["font_size"]),
            "--color",
            str(config["text_color"]),
            "--stroke-color",
            str(config["stroke_color"]),
            "--stroke-width",
            str(config["stroke_width"]),
            "--suffix",
            str(config["suffix"]),
        ]

        if not config["use_box"]:
            cmd.append("--no-box")

        if config["text_source_mode"] == "csv":
            cmd.extend(["--csv", str(config["csv_path"])])
            if config["template"]:
                cmd.extend(["--template", str(config["template"])])
        else:
            cmd.extend(["--text", str(config["text"])])

        if config["replace_old"]:
            clear_area = str(config["clear_area"])
            text_xy = str(config["text_xy"])
            if clear_area:
                cmd.extend(["--clear-area", clear_area])
            if text_xy:
                cmd.extend(["--text-xy", text_xy])
            cmd.extend(["--clear-color", str(config["clear_color"])])

        return cmd

    def run(self) -> None:
        try:
            config = self.collect_config()
        except ValueError as exc:
            messagebox.showwarning("还差一点", str(exc))
            return

        self.log.delete("1.0", END)
        self.append_log("开始处理...\n\n")
        self.progress.start(10)
        threading.Thread(target=self._run_background, args=(config,), daemon=True).start()

    def _run_background(self, config: dict[str, object]) -> None:
        try:
            input_dir = self.prepare_input_dir(config)
            cmd = self.build_command(config, input_dir)
            proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(ROOT), check=False)
            output = (proc.stdout or "") + (proc.stderr or "")
            if proc.returncode == 0:
                self.root.after(0, lambda: self.append_log(output + "\n处理完成。\n"))
                self.root.after(0, lambda: messagebox.showinfo("完成", "处理完成，图片已输出到输出文件夹。"))
            else:
                self.root.after(0, lambda: self.append_log(output + "\n处理失败，请检查上面的提示。\n"))
                self.root.after(0, lambda: messagebox.showerror("处理失败", "处理失败，请检查窗口下方日志。"))
        except Exception as exc:
            message = str(exc)
            self.thread_log(f"\n处理失败：{message}\n")
            self.root.after(0, lambda value=message: messagebox.showerror("处理失败", value))
        finally:
            self.root.after(0, self.progress.stop)

    def prepare_input_dir(self, config: dict[str, object]) -> Path:
        mode = str(config["image_source_mode"])
        if mode == "folder":
            path = Path(str(config["input_dir"]))
            self.thread_log(f"使用文件夹：{path}\n")
            return path

        run_dir = RUNTIME_INPUTS / time.strftime("%Y%m%d_%H%M%S")
        run_dir.mkdir(parents=True, exist_ok=True)

        if mode == "files":
            files = [Path(path) for path in config["selected_files"]]  # type: ignore[index]
            self.thread_log(f"导入本地图片：{len(files)} 张\n")
            copied = 0
            for index, source in enumerate(files, start=1):
                if not source.exists():
                    self.thread_log(f"跳过不存在的文件：{source}\n")
                    continue
                if source.suffix.lower() not in IMAGE_EXTENSIONS:
                    self.thread_log(f"跳过不支持的格式：{source.name}\n")
                    continue
                target = self.unique_path(run_dir, source.name)
                shutil.copy2(source, target)
                copied += 1
                self.thread_log(f"已导入 {index}/{len(files)}：{source.name}\n")
            if copied == 0:
                raise ValueError("没有成功导入任何本地图片。")
            return run_dir

        urls = list(config["urls"])  # type: ignore[arg-type]
        self.thread_log(f"下载 URL 图片：{len(urls)} 张\n")
        downloaded = 0
        for index, url in enumerate(urls, start=1):
            try:
                target = self.download_url_image(url, run_dir, index)
                downloaded += 1
                self.thread_log(f"已下载 {index}/{len(urls)}：{target.name}\n")
            except Exception as exc:
                self.thread_log(f"下载失败 {index}/{len(urls)}：{url}\n原因：{exc}\n")
        if downloaded == 0:
            raise ValueError("没有成功下载任何 URL 图片。")
        return run_dir

    def unique_path(self, directory: Path, filename: str) -> Path:
        path = directory / filename
        if not path.exists():
            return path
        stem = path.stem
        suffix = path.suffix
        counter = 2
        while True:
            candidate = directory / f"{stem}-{counter}{suffix}"
            if not candidate.exists():
                return candidate
            counter += 1

    def download_url_image(self, url: str, directory: Path, index: int) -> Path:
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme not in {"http", "https"}:
            raise ValueError("只支持 http 或 https 图片链接")

        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=30) as response:
            content_type = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
            data = response.read()

        filename = self.filename_from_url(url, content_type, index)
        target = self.unique_path(directory, filename)
        target.write_bytes(data)

        try:
            with Image.open(target) as image:
                image.verify()
        except Exception as exc:
            target.unlink(missing_ok=True)
            raise ValueError("链接内容不是可识别的图片") from exc

        return target

    def filename_from_url(self, url: str, content_type: str, index: int) -> str:
        parsed = urllib.parse.urlparse(url)
        raw_name = Path(urllib.parse.unquote(parsed.path)).name
        stem = Path(raw_name).stem or f"url-image-{index}"
        stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._-") or f"url-image-{index}"
        stem = stem[:80]
        suffix = Path(raw_name).suffix.lower()
        if suffix not in IMAGE_EXTENSIONS:
            suffix = mimetypes.guess_extension(content_type) or ".jpg"
            if suffix == ".jpe":
                suffix = ".jpg"
            if suffix not in IMAGE_EXTENSIONS:
                suffix = ".jpg"
        return f"{stem}{suffix}"

    def open_output(self) -> None:
        path = Path(self.output_dir.get().strip() or ROOT / "output_images")
        path.mkdir(parents=True, exist_ok=True)
        if sys.platform == "darwin":
            subprocess.Popen(["open", str(path)])
        elif sys.platform.startswith("win"):
            subprocess.Popen(["explorer", str(path)])
        else:
            subprocess.Popen(["xdg-open", str(path)])

    def open_picker(self) -> None:
        initial_dir = self.input_dir.get() or str(ROOT)
        if self.selected_files:
            initial_dir = str(self.selected_files[0].parent)
        path = filedialog.askopenfilename(
            title="选择一张样例图片",
            filetypes=[("Images", "*.jpg *.jpeg *.png *.webp *.bmp *.tif *.tiff"), ("All files", "*.*")],
            initialdir=initial_dir,
        )
        if path:
            AreaPicker(self, Path(path))


class AreaPicker:
    def __init__(self, app: BatchTextApp, image_path: Path) -> None:
        self.app = app
        self.image_path = image_path
        self.mode = StringVar(value="area")
        self.start_x = 0
        self.start_y = 0
        self.rect_id = None

        self.image = Image.open(image_path).convert("RGB")
        max_w, max_h = 860, 540
        scale = min(max_w / self.image.width, max_h / self.image.height, 1.0)
        self.scale = scale
        display_size = (int(self.image.width * scale), int(self.image.height * scale))
        self.display = self.image.resize(display_size)

        self.win = Toplevel(app.root)
        self.win.title("框选旧文字区域")
        self.win.geometry(f"{display_size[0] + 40}x{display_size[1] + 150}")

        Label(
            self.win,
            text="先拖动鼠标框住旧文字区域；再点“设置新文字坐标”，在图片上点一下新文字起点。",
        ).pack(pady=(10, 6))

        controls = Frame(self.win)
        controls.pack(fill="x", padx=12)
        Button(controls, text="框选旧文字区域", command=lambda: self.mode.set("area")).pack(side=LEFT)
        Button(controls, text="设置新文字坐标", command=lambda: self.mode.set("text")).pack(side=LEFT, padx=8)
        Button(controls, text="完成", command=self.win.destroy).pack(side=RIGHT)

        self.status = StringVar(value="当前：拖动鼠标框选旧文字区域")
        Label(self.win, textvariable=self.status).pack(anchor=W, padx=12, pady=6)

        from tkinter import Canvas

        self.canvas = Canvas(self.win, width=display_size[0], height=display_size[1], cursor="crosshair")
        self.canvas.pack(padx=12, pady=8)
        self.photo = ImageTk.PhotoImage(self.display)
        self.canvas.create_image(0, 0, image=self.photo, anchor="nw")
        self.canvas.bind("<ButtonPress-1>", self.on_press)
        self.canvas.bind("<B1-Motion>", self.on_drag)
        self.canvas.bind("<ButtonRelease-1>", self.on_release)

    def to_original(self, x: int, y: int) -> tuple[int, int]:
        return (int(x / self.scale), int(y / self.scale))

    def on_press(self, event) -> None:
        if self.mode.get() == "text":
            ox, oy = self.to_original(event.x, event.y)
            self.app.text_xy.set(f"{ox},{oy}")
            self.status.set(f"新文字坐标已设置：{ox},{oy}")
            return

        self.start_x, self.start_y = event.x, event.y
        if self.rect_id:
            self.canvas.delete(self.rect_id)
        self.rect_id = self.canvas.create_rectangle(event.x, event.y, event.x, event.y, outline="red", width=2)

    def on_drag(self, event) -> None:
        if self.mode.get() != "area" or not self.rect_id:
            return
        self.canvas.coords(self.rect_id, self.start_x, self.start_y, event.x, event.y)

    def on_release(self, event) -> None:
        if self.mode.get() != "area":
            return
        x1, y1 = self.to_original(self.start_x, self.start_y)
        x2, y2 = self.to_original(event.x, event.y)
        left, top = min(x1, x2), min(y1, y2)
        width, height = abs(x2 - x1), abs(y2 - y1)
        if width > 0 and height > 0:
            self.app.clear_area.set(f"{left},{top},{width},{height}")
            self.app.replace_old.set(True)
            self.status.set(f"旧文字区域已设置：{left},{top},{width},{height}")


def main() -> None:
    root = Tk()
    app = BatchTextApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
