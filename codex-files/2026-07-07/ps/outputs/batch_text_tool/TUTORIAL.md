# 批量加字 / 替换文字新手教程

这个教程适合第一次使用。你只需要准备：

- 一个原图文件夹
- 一个输出文件夹
- 可选：一份 CSV 表格，用来给每张图片写不同文字

工具文件：

```text
batch_add_text.py
```

推荐使用当前 Codex 自带的 Python：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3
```

## 1. 所有图片加同一段文字

假设原图放在：

```text
/Users/caochenghua/Desktop/input_images
```

想输出到：

```text
/Users/caochenghua/Desktop/output_images
```

运行：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 /Users/caochenghua/Documents/Codex/2026-07-07/ps/outputs/batch_text_tool/batch_add_text.py \
  --input-dir /Users/caochenghua/Desktop/input_images \
  --output-dir /Users/caochenghua/Desktop/output_images \
  --text "新品上架\n限时优惠" \
  --position bottom-right
```

常用位置：

```text
top-left       左上
top-center     上中
top-right      右上
center         居中
bottom-left    左下
bottom-center  下中
bottom-right   右下
```

## 2. 每张图片加不同文字

新建一个 CSV，比如 `text.csv`：

```csv
filename,text
image-1.jpg,第一张图的文字
image-2.png,第二张图的文字
image-3.jpg,"第一行
第二行"
```

运行：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 /Users/caochenghua/Documents/Codex/2026-07-07/ps/outputs/batch_text_tool/batch_add_text.py \
  --input-dir /Users/caochenghua/Desktop/input_images \
  --output-dir /Users/caochenghua/Desktop/output_images \
  --csv /Users/caochenghua/Desktop/text.csv \
  --position bottom-right
```

注意：`filename` 必须和图片文件名一致。

## 3. 用商品名和价格自动组合文字

CSV：

```csv
filename,title,price
image-1.jpg,蓝牙耳机,¥199
image-2.png,保温杯 500ml,¥59
```

运行：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 /Users/caochenghua/Documents/Codex/2026-07-07/ps/outputs/batch_text_tool/batch_add_text.py \
  --input-dir /Users/caochenghua/Desktop/input_images \
  --output-dir /Users/caochenghua/Desktop/output_images \
  --csv /Users/caochenghua/Desktop/text.csv \
  --template "{title}\n{price}" \
  --position top-left
```

## 4. 替换图片里的旧文字

如果旧文字已经在图片上，不是 PSD 文字图层，就不能直接“选中文字再改”。这个工具的做法是：

1. 用色块盖住旧文字区域
2. 在同一个位置写入新文字

示例：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 /Users/caochenghua/Documents/Codex/2026-07-07/ps/outputs/batch_text_tool/batch_add_text.py \
  --input-dir /Users/caochenghua/Desktop/input_images \
  --output-dir /Users/caochenghua/Desktop/output_images \
  --text "新价格：¥169" \
  --clear-area 36,36,470,160 \
  --clear-color 255,255,255,255 \
  --text-xy 56,56 \
  --font-size 56 \
  --color "#0b5d38" \
  --stroke-width 0 \
  --no-box
```

这里最重要的是两个参数：

```text
--clear-area x,y,width,height
```

意思是：从图片左上角开始，找到旧文字所在区域，并盖住它。

```text
--text-xy x,y
```

意思是：新文字从哪个坐标开始写。

## 5. 每张图替换不同文字

CSV：

```csv
filename,text,clear_area,text_xy
image-1.jpg,新价格：¥169,"36,36,470,160","56,56"
image-2.png,活动价：¥49,"40,50,420,140","60,70"
```

运行：

```bash
/Users/caochenghua/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 /Users/caochenghua/Documents/Codex/2026-07-07/ps/outputs/batch_text_tool/batch_add_text.py \
  --input-dir /Users/caochenghua/Desktop/input_images \
  --output-dir /Users/caochenghua/Desktop/output_images \
  --csv /Users/caochenghua/Desktop/replace.csv \
  --font-size 56 \
  --color "#0b5d38" \
  --stroke-width 0 \
  --no-box
```

## 6. 怎么找坐标

图片坐标从左上角开始：

```text
左上角是 0,0
越往右 x 越大
越往下 y 越大
```

例如：

```text
--clear-area 36,36,470,160
```

表示：

```text
x = 36
y = 36
宽 = 470
高 = 160
```

最实用的调试方法：

1. 先找一张代表图片测试
2. `--clear-area` 先写大一点，把旧文字完整盖住
3. 调整 `--text-xy`，让新文字落到合适位置
4. 确认没问题后，再跑整个文件夹

## 7. 常用样式参数

白字黑描边：

```bash
--color white --stroke-color black --stroke-width 2
```

黑字无描边：

```bash
--color black --stroke-width 0
```

不要半透明底板：

```bash
--no-box
```

调大字号：

```bash
--font-size 72
```

输出文件名加后缀，避免覆盖原图：

```bash
--suffix _new
```

## 8. 推荐工作流

第一次跑：

```bash
--suffix _test
```

确认效果满意后，再批量跑正式输出。

原图不会被修改，处理后的图片只会写入 `--output-dir`。

