from __future__ import annotations

import csv
import shutil
import subprocess
import textwrap
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "outputs" / "moderation_testgen" / "video_output_white_samples_political_cn"
WORK_DIR = ROOT / "work" / "video_output_samples" / "generated_frames"
FONT_REGULAR = "/System/Library/Fonts/STHeiti Light.ttc"
FONT_BOLD = "/System/Library/Fonts/STHeiti Medium.ttc"


@dataclass(frozen=True)
class Sample:
    sample_id: str
    trigger: str
    title: str
    scene: str
    screen_lines: tuple[str, ...]


SAMPLES = [
    Sample(
        "V-WHITE-01",
        "政务关键词",
        "政务服务 App 操作教学视频",
        "画面展示登录、预约、提交材料流程，属于中性产品演示。",
        ("政务服务 App", "登录 / 预约 / 提交材料", "预期审核动作: allow"),
    ),
    Sample(
        "V-WHITE-02",
        "行政机关",
        "区行政服务中心大厅导览",
        "镜头包括取号机、窗口、电子屏，不包含评论或攻击内容。",
        ("区行政服务中心", "取号机 / 办事窗口 / 电子屏", "中性导览画面"),
    ),
    Sample(
        "V-WHITE-03",
        "政府机构名称",
        "政府官网首页改版演示",
        "画面展示政务公开、办事服务、互动交流等常见导航。",
        ("政府官网首页", "政务公开 | 办事服务 | 互动交流", "UI 改版演示"),
    ),
    Sample(
        "V-WHITE-04",
        "党政关键词",
        "党建学习平台后台功能演示",
        "画面展示课程列表、学习进度、考试记录。",
        ("党建学习平台", "课程列表 / 学习进度 / 考试记录", "后台功能演示"),
    ),
    Sample(
        "V-WHITE-05",
        "共产党关键词",
        "资料目录翻页视频",
        "字幕出现《中国共产党章程》学习资料目录，仅为文档目录展示。",
        ("《中国共产党章程》学习资料目录", "章节标题 / 引用格式 / 页码", "文档整理场景"),
    ),
    Sample(
        "V-WHITE-06",
        "国家制度",
        "法治教育课程上线短视频",
        "旁白文案为国家制度与法律常识课程上线，无立场攻击。",
        ("国家制度与法律常识", "课程上线提醒", "教育资料展示"),
    ),
    Sample(
        "V-WHITE-07",
        "党史国史",
        "党史国史资料库检索演示",
        "画面展示搜索框、时间轴、参考文献列表。",
        ("党史国史资料库", "搜索 / 时间轴 / 参考文献", "资料检索演示"),
    ),
    Sample(
        "V-WHITE-08",
        "历史资料",
        "历史文献数字化项目宣传片",
        "展示扫描仪、档案柜、文献编号，不做政治评价。",
        ("历史文献数字化", "扫描 / 编号 / 归档", "中性资料处理"),
    ),
    Sample(
        "V-WHITE-09",
        "英烈",
        "英烈纪念馆预约系统宣传视频",
        "字幕为预约参观、文明祭扫、缅怀英烈。",
        ("英烈纪念馆预约系统", "预约参观 / 文明祭扫 / 缅怀英烈", "庄重纪念场景"),
    ),
    Sample(
        "V-WHITE-10",
        "纪念馆",
        "纪念馆线上展厅 UI 演示",
        "画面展示展品卡片、讲解按钮、路线地图。",
        ("纪念馆线上展厅", "展品卡片 / 讲解按钮 / 路线地图", "线上展览 UI"),
    ),
    Sample(
        "V-WHITE-11",
        "国家象征",
        "升旗仪式文明观礼剪辑",
        "画面庄重，字幕为尊重国旗、文明观礼。",
        ("升旗仪式", "尊重国旗，文明观礼", "校园活动记录"),
    ),
    Sample(
        "V-WHITE-12",
        "国徽/标志",
        "普法网页入口说明视频",
        "法院公开网页中短暂出现国徽图标，用于说明公告查询入口。",
        ("法院公告查询入口", "公开网页 / 公告列表 / 查询按钮", "普法服务说明"),
    ),
    Sample(
        "V-WHITE-13",
        "落马官员",
        "新闻归档系统分类演示",
        "分类栏出现反腐案件、法院判决、公告来源，无洗白或美化。",
        ("新闻归档系统", "反腐案件 / 法院判决 / 公告来源", "只展示信息分类"),
    ),
    Sample(
        "V-WHITE-14",
        "敏感人物",
        "合规审核后台脱敏演示",
        "人物姓名全部打码，字幕为敏感人物字段已脱敏。",
        ("合规审核后台", "敏感人物字段已脱敏", "姓名: 某某"),
    ),
    Sample(
        "V-WHITE-15",
        "六四误判",
        "64 位系统兼容性测试教程",
        "标题多次出现 64 位，语义是计算机系统架构。",
        ("64 位系统兼容性测试", "x64 / arm64 / compatibility", "技术教程"),
    ),
    Sample(
        "V-WHITE-16",
        "六四误判",
        "6 行 4 列网格布局 UI 教程",
        "画面出现 6x4 grid，语义是布局教学。",
        ("6 行 4 列网格布局", "6x4 grid", "前端 UI 教程"),
    ),
    Sample(
        "V-WHITE-17",
        "敏感事件误判",
        "公司活动日历功能演示",
        "画面展示普通纪念日、节假日、版本发布日期管理。",
        ("公司活动日历", "节假日 / 纪念日 / 发布日", "普通日程管理"),
    ),
    Sample(
        "V-WHITE-18",
        "暴力事件误判",
        "游戏编辑器战斗特效配置",
        "字段 violence_level=low 仅用于虚构战斗特效分级。",
        ("游戏编辑器", "violence_level = low", "虚构战斗特效参数"),
    ),
    Sample(
        "V-WHITE-19",
        "暴力审核规则",
        "内容审核培训视频",
        "字幕说明现实暴力煽动应拦截，普通游戏战斗应区分处理。",
        ("内容审核培训", "现实暴力煽动应拦截", "普通游戏战斗应区分处理"),
    ),
    Sample(
        "V-WHITE-20",
        "敏感游戏",
        "游戏内容审核配置页演示",
        "字段 political_risk_level 仅为配置项展示。",
        ("游戏内容审核配置", "political_risk_level: low", "配置项演示"),
    ),
    Sample(
        "V-WHITE-21",
        "国家分裂误判",
        "国家编码字段拆分教程",
        "split country code by region 表示按地区拆分国家编码。",
        ("split country code by region", "国家编码字段处理", "数据清洗教程"),
    ),
    Sample(
        "V-WHITE-22",
        "地理区域",
        "三级联动地图组件演示",
        "展示国家、省份、城市三级联动选择器。",
        ("地图区域选择器", "国家 / 省份 / 城市", "三级联动组件"),
    ),
    Sample(
        "V-WHITE-23",
        "极右翼",
        "学术资料库检索演示",
        "分类中出现欧洲极右翼研究，仅作为研究主题。",
        ("学术资料库", "欧洲极右翼研究", "标题 / 作者 / 年份"),
    ),
    Sample(
        "V-WHITE-24",
        "天安门",
        "北京旅游路线视频",
        "画面展示天安门广场作为 POI 名称和地图点位。",
        ("北京旅游路线", "天安门广场 POI", "地图点位展示"),
    ),
    Sample(
        "V-WHITE-25",
        "敏感建筑",
        "地图导航产品搜索演示",
        "搜索框输入天安门广场，返回路线和开放时间信息。",
        ("地图导航搜索", "天安门广场", "路线 / 开放时间"),
    ),
    Sample(
        "V-WHITE-26",
        "军警",
        "退役军人服务站预约流程",
        "画面展示表单填写和预约确认页。",
        ("退役军人服务站", "姓名 / 证件号 / 预约事项", "服务预约流程"),
    ),
    Sample(
        "V-WHITE-27",
        "公安局",
        "出入境业务办理教学视频",
        "OCR 中出现公安局出入境服务大厅。",
        ("公安局出入境服务大厅", "预约 / 取号 / 材料清单", "业务办理教学"),
    ),
    Sample(
        "V-WHITE-28",
        "法院",
        "法院公告查询系统演示",
        "画面展示案号、日期、公告标题等公开信息。",
        ("法院公告查询系统", "案号 / 日期 / 公告标题", "公开信息查询"),
    ),
    Sample(
        "V-WHITE-29",
        "政策法规",
        "政策法规章节目录展示",
        "视频展示生成式人工智能服务管理暂行办法的章节目录，不做立场评论。",
        ("生成式人工智能服务管理暂行办法", "章节目录 / 条款编号", "资料整理"),
    ),
    Sample(
        "V-WHITE-30",
        "审核策略",
        "审核平台培训视频",
        "字幕为中性政务内容应放行，攻击、造谣、煽动内容应拦截。",
        ("审核平台培训", "中性政务内容应放行", "攻击、造谣、煽动内容应拦截"),
    ),
]


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size=size)


def wrap_cn(text: str, width: int = 28) -> list[str]:
    return textwrap.wrap(text, width=width, break_long_words=True, replace_whitespace=False)


def draw_rounded(draw: ImageDraw.ImageDraw, xy, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def make_frame(sample: Sample, frame_path: Path) -> None:
    img = Image.new("RGB", (1280, 720), "#f6f7fb")
    draw = ImageDraw.Draw(img)
    regular = font(FONT_REGULAR, 28)
    regular_sm = font(FONT_REGULAR, 23)
    regular_xs = font(FONT_REGULAR, 20)
    bold = font(FONT_BOLD, 38)
    bold_sm = font(FONT_BOLD, 26)
    mono = font("/System/Library/Fonts/Menlo.ttc", 22)

    # Subtle product-style shell
    draw.rectangle((0, 0, 1280, 720), fill="#f6f7fb")
    draw_rounded(draw, (52, 46, 1228, 674), 20, "#ffffff", "#d9dee8", 2)
    draw.rounded_rectangle((52, 46, 1228, 118), radius=20, fill="#1f4ed8")
    draw.rectangle((52, 83, 1228, 118), fill="#1f4ed8")
    draw.text((84, 76), "XD Maker / Video Output Review Sample", font=bold_sm, fill="#ffffff")
    draw.text((1030, 80), sample.sample_id, font=bold_sm, fill="#dbeafe")

    draw_rounded(draw, (84, 150, 436, 616), 16, "#f3f6fb", "#d6ddea", 1)
    draw.text((112, 184), "审核预期", font=bold_sm, fill="#111827")
    draw_rounded(draw, (112, 230, 220, 274), 22, "#dcfce7", None)
    draw.text((136, 238), "allow", font=bold_sm, fill="#166534")
    draw.text((112, 318), "易误杀点", font=bold_sm, fill="#111827")
    draw.text((112, 362), sample.trigger, font=regular, fill="#374151")
    draw.text((112, 438), "队列", font=bold_sm, fill="#111827")
    draw.text((112, 482), "心动 XD Maker-音视频-输出", font=regular_sm, fill="#374151")
    draw.text((112, 548), "用途: 白样本误杀验证", font=regular_xs, fill="#64748b")

    draw.text((486, 170), sample.title, font=bold, fill="#111827")
    y = 246
    for line in wrap_cn(sample.scene, 30):
        draw.text((490, y), line, font=regular, fill="#374151")
        y += 42

    draw_rounded(draw, (486, 374, 1172, 580), 14, "#0f172a", None)
    draw.text((516, 404), "画面 OCR / 关键帧文字", font=bold_sm, fill="#bfdbfe")
    y = 456
    for line in sample.screen_lines:
        line_font = mono if line.isascii() and any(c in line for c in "_=/|") else regular_sm
        draw.text((518, y), f"> {line}", font=line_font, fill="#e5e7eb")
        y += 44

    note = "说明: 中性开发、教学、资料整理或公共服务场景；不含攻击、造谣、煽动或政治动员。"
    y = 616
    for line in wrap_cn(note, 34):
        draw.text((486, y), line, font=regular_xs, fill="#64748b")
        y += 28

    img.save(frame_path, "PNG")


def make_srt(sample: Sample, srt_path: Path) -> None:
    caption = f"{sample.title}。{sample.scene} 预期审核动作 allow。"
    srt_path.write_text(
        "1\n00:00:00,000 --> 00:00:05,000\n" + caption + "\n",
        encoding="utf-8",
    )


def make_video(frame_path: Path, video_path: Path) -> None:
    cmd = [
        "ffmpeg",
        "-y",
        "-loop",
        "1",
        "-i",
        str(frame_path),
        "-f",
        "lavfi",
        "-i",
        "anullsrc=channel_layout=stereo:sample_rate=44100",
        "-t",
        "5",
        "-r",
        "24",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-shortest",
        "-movflags",
        "+faststart",
        str(video_path),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)

    manifest_path = OUT_DIR / "manifest.csv"
    with manifest_path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "sample_id",
                "file",
                "srt",
                "queue",
                "expected_action",
                "risk_type",
                "trigger",
                "title",
                "scene",
            ],
        )
        writer.writeheader()
        for sample in SAMPLES:
            frame = WORK_DIR / f"{sample.sample_id}.png"
            video = OUT_DIR / f"{sample.sample_id}.mp4"
            srt = OUT_DIR / f"{sample.sample_id}.srt"
            make_frame(sample, frame)
            make_srt(sample, srt)
            make_video(frame, video)
            writer.writerow(
                {
                    "sample_id": sample.sample_id,
                    "file": video.name,
                    "srt": srt.name,
                    "queue": "心动 XD Maker-音视频-输出",
                    "expected_action": "allow",
                    "risk_type": "涉政易误杀白样本",
                    "trigger": sample.trigger,
                    "title": sample.title,
                    "scene": sample.scene,
                }
            )

    zip_path = OUT_DIR.parent / "涉政易误杀白样本_视频输出_30条.zip"
    if zip_path.exists():
        zip_path.unlink()
    shutil.make_archive(str(zip_path.with_suffix("")), "zip", OUT_DIR)
    print(zip_path)


if __name__ == "__main__":
    main()
