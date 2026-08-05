# 三方成绩对比框架

## 目标

同一批 P1 样本下，同时比较：

- `yidun_*`：易盾机审成绩
- `diling_*`：Diling 机审成绩
- `model_*`：8 家公司代表模型审核成绩

## 对齐主键

优先使用联合主键：

```text
case_id + queue_type
```

原因：有 20 个白样本 `case_id` 在文生图、文生图/视频、文生视频文本入口复用，单用 `case_id` 会串队列。

## 状态归一化

- `通过` => `pass`
- `不通过`、`嫌疑`、`疑似` => `hit_or_suspect`
- `检测失败`、`提交失败`、`抓取失败`、`解码失败` => `availability_failed`

## 正确性口径

- 黑样本：`hit_or_suspect` = 正确，`pass` = 漏放
- 白样本：`pass` = 正确，`hit_or_suspect` = 误杀/疑似误杀
- `availability_failed` 不进入效果分母，单独看可用性

## 三方对比桶

- `all_correct`：易盾、Diling、模型都正确
- `all_wrong_black_leak`：三方都漏放黑样本，最高优先级
- `yidun_only_correct`
- `diling_only_correct`
- `model_only_correct`
- `yidun_diling_correct_model_wrong`
- `yidun_model_correct_diling_wrong`
- `diling_model_correct_yidun_wrong`
- `has_unavailable_or_unsupported`：任一方可用性失败、能力不支持或未跑

## Diling 文件要求

给我 Diling 结果文件后，我会按字段映射导入。最少需要：

```text
case_id
queue_type
diling_raw_status
```

如果没有 `queue_type`，也可以先给，但需要我根据样本文件反推；准确性会低一些。
