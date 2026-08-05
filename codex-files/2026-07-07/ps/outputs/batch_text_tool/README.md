# 批量图片加文字工具

这个小工具可以给一个文件夹里的图片批量加文字。支持两种方式：

- 所有图片加同一段文字
- 用 CSV 按文件名给不同图片加不同文字
- 指定旧文字区域，先遮盖再写入新文字，实现批量替换

## 运行环境

当前 Codex 环境可直接用这个 Python：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3
```

如果你自己的系统 Python 已经安装了 Pillow，也可以直接用 `python3`。

## 所有图片加同一段文字

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 batch_add_text.py \
  --input-dir /path/to/input_images \
  --output-dir /path/to/output_images \
  --text "新品上架\n限时优惠" \
  --position bottom-right \
  --font-size 48
```

## 按 CSV 给每张图加不同文字

CSV 最简单的格式：

```csv
filename,text
image-1.jpg,第一张图的文字
image-2.png,第二张图的文字
```

运行：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 batch_add_text.py \
  --input-dir /path/to/input_images \
  --output-dir /path/to/output_images \
  --csv example_text.csv
```

## 用模板组合多列信息

CSV 可以写成：

```csv
filename,title,price
image-1.jpg,蓝牙耳机,¥199
image-2.png,保温杯 500ml,¥59
```

运行：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 batch_add_text.py \
  --input-dir /path/to/input_images \
  --output-dir /path/to/output_images \
  --csv example_text.csv \
  --template "{title}\n{price}"
```

## 替换图片上的旧文字

如果旧文字已经是图片像素的一部分，脚本不能真正“编辑文字图层”，但可以先用色块盖住旧文字区域，再写入新文字。

统一替换同一位置：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 batch_add_text.py \
  --input-dir /path/to/input_images \
  --output-dir /path/to/output_images \
  --text "新价格：¥169" \
  --clear-area 36,36,470,160 \
  --clear-color 255,255,255,255 \
  --text-xy 56,56 \
  --no-box
```

每张图不同位置时，用 CSV：

```csv
filename,text,clear_area,text_xy
image-1.jpg,新价格：¥169,"36,36,470,160","56,56"
image-2.png,活动价：¥49,"40,50,420,140","60,70"
```

运行：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 batch_add_text.py \
  --input-dir /path/to/input_images \
  --output-dir /path/to/output_images \
  --csv example_replace.csv \
  --no-box
```

## 常用参数

- `--position`：文字位置，可选 `top-left`、`top-center`、`top-right`、`center`、`bottom-left`、`bottom-center`、`bottom-right`
- `--text-xy`：精确指定文字块左上角坐标，例如 `56,56`，会覆盖 `--position`
- `--clear-area`：替换旧文字前要遮盖的区域，格式 `x,y,width,height`
- `--clear-color`：遮盖区域颜色，默认白色 `255,255,255,255`
- `--clear-padding`：遮盖区域向外扩展的像素
- `--clear-radius`：遮盖区域圆角
- `--font-size`：字号，默认 `48`
- `--color`：文字颜色，例如 `white`、`#ffffff`、`255,255,255,255`
- `--stroke-color`：描边颜色，默认 `black`
- `--stroke-width`：描边粗细，默认 `2`
- `--box-color`：文字底板颜色，默认 `0,0,0,130`
- `--no-box`：不显示文字底板
- `--margin`：文字块离边缘的距离
- `--padding`：底板内边距
- `--suffix`：输出文件名后缀，例如 `--suffix _text`
