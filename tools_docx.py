"""Сборка analyzer_code.docx: заголовки по модулям, моноширинный код, оглавление-поле."""
import os
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.section import WD_ORIENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

ROOT = os.path.dirname(os.path.abspath(__file__))
FILES = [
    ("src/e01_util.js", "Ядро: утилиты, PRNG, хеши, статистика, рынок часов"),
    ("src/e02_indicators.js", "Ядро: индикаторы"),
    ("src/e03_structure.js", "Ядро: свинги, зоны, уровни, структура, развороты"),
    ("src/e04_models.js", "Ядро: логистическая регрессия, kNN, бустинг на пнях"),
    ("src/e05_decision.js", "Ядро: контуры, ансамбль, класс качества"),
    ("src/e06_data.js", "Ядро: валидация данных, агрегация, манифесты"),
    ("src/e07_keypool.js", "Ядро: KeyPool, лимиты, холодный план, планировщик"),
    ("src/e08_analyze.js", "Ядро: walk-forward, экзамен, калибровка, отчёт"),
    ("src/e10_client.js", "Сеть: HTTP-клиент, постраничная история, WS"),
    ("src/e09_tests.js", "Тесты ядра (синтетика)"),
    ("src/e11_client_tests.js", "Тесты клиента (фейковый fetch/WS)"),
    ("src/ui/style.css", "Интерфейс: CSS дизайн-системы"),
    ("src/ui/shell.html", "Интерфейс: разметка экранов"),
    ("src/ui/u00_theme.js", "Интерфейс: 25 тем"),
    ("src/ui/u01_core.js", "Интерфейс: энергетическое ядро WebGL/Canvas"),
    ("src/ui/u02_store.js", "Интерфейс: настройки, ключи, IndexedDB"),
    ("src/ui/u03_chart.js", "Интерфейс: график LWC + Canvas"),
    ("src/ui/u04_app.js", "Интерфейс: каркас, шторки, диагностика, Worker"),
    ("src/ui/u05_analysis.js", "Интерфейс: автомат анализа, результат, таймер, журнал, сканер"),
    ("src/ui/u06_media.js", "Интерфейс: музыка и видео"),
    ("src/ui/u07_pets.js", "Интерфейс: питомцы, лаборатория, платформер"),
    ("build.js", "Сборка одного файла analyzer.html"),
    ("src/run_tests.js", "Запуск встроенных тестов в Node"),
]

def add_toc(doc):
    p = doc.add_paragraph()
    run = p.add_run()
    fld = OxmlElement("w:fldChar"); fld.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText"); instr.set(qn("xml:space"), "preserve"); instr.text = 'TOC \\o "1-2" \\h \\z \\u'
    sep = OxmlElement("w:fldChar"); sep.set(qn("w:fldCharType"), "separate")
    txt = OxmlElement("w:t"); txt.text = "Оглавление: обновите поле (F9), чтобы увидеть номера страниц."
    end = OxmlElement("w:fldChar"); end.set(qn("w:fldCharType"), "end")
    for el in (fld, instr, sep, txt, end):
        run._r.append(el)
    doc.add_page_break()

def main():
    doc = Document()
    sec = doc.sections[0]
    sec.orientation = WD_ORIENT.PORTRAIT
    sec.top_margin = Cm(1.6); sec.bottom_margin = Cm(1.6)
    sec.left_margin = Cm(1.4); sec.right_margin = Cm(1.4)
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(10)

    title = doc.add_heading("Анализ рынка по закрытым свечам — исходный код", level=0)
    doc.add_paragraph("Один файл analyzer.html собирается из перечисленных модулей: node build.js. "
                      "Версия 10.4.0. Тесты: node src/run_tests.js (78 проверок). "
                      "Документ содержит полный код модулей, включая интерфейс и развлечения.")
    doc.add_paragraph("Не гарантия результата. Котировки могут отличаться от брокерских, OTC-пар здесь нет.")
    add_toc(doc)

    doc.add_heading("Карта модулей", level=1)
    for path, desc in FILES:
        doc.add_paragraph(f"{path} — {desc}", style="List Bullet")

    for path, desc in FILES:
        full = os.path.join(ROOT, path)
        if not os.path.exists(full):
            continue
        doc.add_heading(path, level=1)
        doc.add_paragraph(desc)
        with open(full, "r", encoding="utf-8") as fh:
            text = fh.read()
        # код моноширинным шрифтом, без переносов
        for line in text.split("\n"):
            p = doc.add_paragraph()
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            run = p.add_run(line if line else " ")
            run.font.name = "Consolas"
            run.font.size = Pt(7)
            run._element.rPr.rFonts.set(qn("w:eastAsia"), "Consolas")
            run.font.color.rgb = RGBColor(0x1A, 0x1A, 0x1A)

    out = os.path.join(ROOT, "analyzer_code.docx")
    doc.save(out)
    print("saved", out, round(os.path.getsize(out) / 1024 / 1024, 2), "MiB")

main()
