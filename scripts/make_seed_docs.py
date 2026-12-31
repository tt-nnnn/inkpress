"""生成演示用 DOCX（python-docx），用于验证 Word 解析链路。"""
from pathlib import Path

from docx import Document
from docx.shared import Pt

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "seed" / "Inkpress 使用手册.docx"

doc = Document()
doc.core_properties.title = "Inkpress 使用手册"
doc.core_properties.author = "编辑部"
doc.core_properties.subject = "上传、排版与权限"

style = doc.styles["Normal"]
style.font.name = "Calibri"
style.font.size = Pt(11)

doc.add_heading("一份刊物是怎样长出来的", level=1)
doc.add_paragraph(
    "这份手册写给第一次打开 Inkpress 后台的人。你不需要懂代码，只需要知道三件事："
    "内容从哪里进来，版式由谁决定，以及谁能看到它。"
)

doc.add_heading("账号与权限", level=2)
doc.add_paragraph(
    "站点第一次启动时，会引导创建唯一的初始管理员。登录之后，可以在「用户与权限」里继续添加账号。"
    "角色决定了权限的起点，细项开关可以再逐个调整。"
)
doc.add_paragraph("管理员：拥有全部权限，可管理用户与系统设置。", style="List Bullet")
doc.add_paragraph("编辑：可以上传、编辑、发布内容，并重新生成排版。", style="List Bullet")
doc.add_paragraph("成员：登录后可阅读标记为「成员可见」的内容，没有管理权限。", style="List Bullet")

doc.add_heading("上传与解析", level=2)
doc.add_paragraph(
    "内容库支持拖拽上传。图片会读取真实宽高；Markdown 会解析标题与正文；"
    "Word 文档会读取段落与标题样式；CSV 会生成表格预览。PDF 保留原样，在浏览器里内嵌阅读。"
)
doc.add_paragraph("单文件默认上限 40MB，可在「系统设置」中调整。", style="List Bullet")
doc.add_paragraph("内容可设为公开、成员可见或私密，也可以暂存为草稿。", style="List Bullet")
doc.add_paragraph("相同文件会自动去重，不会重复占用磁盘。", style="List Bullet")

doc.add_heading("自动排版", level=2)
doc.add_paragraph(
    "每次上传、发布或下线内容，首页都会按当前素材重新组版：图片进入图集并按比例分配宽度，"
    "篇幅最长的文档成为主文，数据表生成预览区块。后台上方会显示最近一次自动排版的时间。"
)
doc.add_paragraph(
    "如果对结果不满意，可以切换杂志、画廊、内刊、展陈四种版式，或者进入「布局」逐块开关、拖动排序。"
    "手动调整后，自动排版会暂停，直到你点击「重新生成」。"
)

doc.add_heading("版本与布局", level=2)
doc.add_paragraph(
    "站名、版本名称、版本代号与更新说明都可以在「站点」里修改。每次改版都可以留下一条版本记录，"
    "公开的版本页会按时间倒序展示它们。主题色、字体、圆角、密度与栏数也在同一处调整。"
)

doc.add_heading("安全与备份", level=2)
doc.add_paragraph("密码使用 scrypt 加盐哈希存储，登录状态放在 HttpOnly Cookie 中。", style="List Bullet")
doc.add_paragraph("所有写操作都会记录审计日志，包含操作者、时间与来源地址。", style="List Bullet")
doc.add_paragraph("备份时复制 data 目录即可，其中包含用户、内容、配置与上传文件。", style="List Bullet")

doc.add_heading("常用地址", level=2)
doc.add_paragraph("站点首页：/    图文库：/library    版本记录：/changelog    管理后台：/admin")

doc.save(OUT)
print(f"{OUT.name}: {OUT.stat().st_size // 1024} KB")
