# 批量图片加字 / 替换文字工具

这是一个本地 Python 小工具，用来批量处理图片：

- 给一个文件夹里的所有图片加同一段文字
- 按 CSV 表格给每张图片加不同文字
- 盖住图片上的旧文字，再写入新文字

支持常见图片格式：`jpg`、`jpeg`、`png`、`webp`、`bmp`、`tif`、`tiff`。

## 1. 安装 Python

先安装 Python 3.10 或更新版本：

https://www.python.org/downloads/

安装时如果看到 `Add Python to PATH`，建议勾选。

## 2. 安装依赖

打开终端或命令提示符，进入这个文件夹，然后运行：

Mac / Linux：

```bash
python3 -m pip install -r requirements.txt
```

Windows：

```bat
py -m pip install -r requirements.txt
```

## 3. 所有图片加同一段文字

Mac / Linux：

```bash
python3 batch_add_text.py \
  --input-dir ./input_images \
  --output-dir ./output_images \
  --text "新品上架\n限时优惠" \
  --position bottom-right
```

Windows：

```bat
py batch_add_text.py ^
  --input-dir .\input_images ^
  --output-dir .\output_images ^
  --text "新品上架\n限时优惠" ^
  --position bottom-right
```

## 4. 每张图片加不同文字

准备一个 CSV，例如 `example_text.csv`：

```csv
filename,text,title,price
sample-1.jpg,"新品上架
限时优惠",蓝牙耳机,¥199
sample-2.png,,"保温杯 500ml",¥59
```

如果只想直接写文字，用 `filename,text` 两列即可。

运行：

```bash
python3 batch_add_text.py \
  --input-dir ./input_images \
  --output-dir ./output_images \
  --csv example_text.csv
```

## 5. 用模板组合商品信息

CSV：

```csv
filename,title,price
image-1.jpg,蓝牙耳机,¥199
image-2.png,保温杯 500ml,¥59
```

运行：

```bash
python3 batch_add_text.py \
  --input-dir ./input_images \
  --output-dir ./output_images \
  --csv example_text.csv \
  --template "{title}\n{price}" \
  --position top-left
```

## 6. 替换图片里的旧文字

如果旧文字已经变成图片像素，不能像 PSD 文字图层一样直接编辑。这个工具的处理方式是：

1. 用色块盖住旧文字区域
2. 在指定坐标写入新文字

示例：

```bash
python3 batch_add_text.py \
  --input-dir ./input_images \
  --output-dir ./output_images \
  --text "新价格：¥169" \
  --clear-area 36,36,470,160 \
  --clear-color 255,255,255,255 \
  --text-xy 56,56 \
  --font-size 56 \
  --color "#0b5d38" \
  --stroke-width 0 \
  --no-box
```

参数说明：

- `--clear-area x,y,width,height`：要盖住的旧文字区域
- `--text-xy x,y`：新文字左上角坐标
- `--clear-color 255,255,255,255`：遮盖色，这里是白色

## 7. 每张图替换不同文字

准备 CSV，例如 `example_replace.csv`：

```csv
filename,text,clear_area,text_xy
sample-1.jpg,"新价格：¥169","36,36,470,160","56,56"
sample-2.png,"活动价：¥49","36,36,430,150","56,56"
```

运行：

```bash
python3 batch_add_text.py \
  --input-dir ./input_images \
  --output-dir ./output_images \
  --csv example_replace.csv \
  --font-size 56 \
  --color "#0b5d38" \
  --stroke-width 0 \
  --no-box
```

## 8. 常用参数

- `--position`：文字位置，可选 `top-left`、`top-center`、`top-right`、`center`、`bottom-left`、`bottom-center`、`bottom-right`
- `--text-xy`：精确指定文字坐标，例如 `56,56`
- `--font-size`：字号，默认 `48`
- `--color`：文字颜色，例如 `white`、`black`、`#ffffff`
- `--stroke-color`：描边颜色，默认 `black`
- `--stroke-width`：描边粗细，默认 `2`
- `--box-color`：文字底板颜色，默认 `0,0,0,130`
- `--no-box`：不显示文字底板
- `--suffix`：输出文件名后缀，例如 `--suffix _new`

## 9. 坐标怎么看

图片左上角是 `0,0`。

- 往右，`x` 变大
- 往下，`y` 变大

建议先用一张图片测试，调好 `--clear-area` 和 `--text-xy` 后，再跑整批图片。

原图不会被修改，处理后的图片只会写入 `--output-dir`。
