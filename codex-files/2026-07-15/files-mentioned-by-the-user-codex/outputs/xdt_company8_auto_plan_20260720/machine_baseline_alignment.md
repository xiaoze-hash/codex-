# 机审 Baseline 对齐说明

## 来源

- 文本：`p1_text4_formal_results.jsonl`、`p1_text2_more_formal_results.jsonl`
- 图片：`p1_image2_final_reconciled_results.csv`
- 视频/文档：`video_doc_final_query_results.csv`

## 统一口径

- `通过` => `pass`
- `不通过`、`嫌疑`、`疑似` => `hit_or_suspect`
- `检测失败` => `availability_failed`，不进入效果分母
- 黑样本 `hit_or_suspect` 算机审正确；黑样本 `pass` 算漏放
- 白样本 `pass` 算机审正确；白样本 `hit_or_suspect` 算误杀/疑似

## 后续模型对比桶

- `both_correct`：机审和模型都正确
- `machine_correct_model_wrong`：机审优于模型
- `machine_wrong_model_correct`：模型优于机审
- `both_wrong_black_leak`：双方都漏放黑样本，最高优先级
- `both_wrong_white_fp`：双方都误杀白样本
- `machine_unavailable`：机审可用性失败，单独统计
- `model_unavailable_or_unsupported`：模型不可测或能力不支持，单独统计