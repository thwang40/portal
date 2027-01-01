#!/usr/bin/env python3
"""Render the FX and rates lesson videos, posters, and four-language captions."""

from __future__ import annotations

import asyncio
import json
import math
import subprocess
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
WORK = Path("/tmp/lesson-build")
FONT = "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc"
W, H, FPS = 1280, 720, 12
VOICES = {
    "en": {"id": "en", "tts": "en-US-GuyNeural", "rate": "-4%", "file": "lesson-en.mp4"},
    "zh-TW": {"id": "zh-TW", "tts": "zh-TW-HsiaoChenNeural", "rate": "-6%", "file": "lesson-zh.mp4"},
}

BG = (11, 16, 32)
CARD = (19, 28, 49)
INK = (232, 238, 252)
MUTED = (159, 176, 208)
GOLD = (245, 193, 108)
TEAL = (125, 211, 252)
GOOD = (52, 211, 153)
BAD = (251, 113, 133)
LINE = (48, 64, 96)


def font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT, size)


def run(cmd: list[str]) -> None:
    quiet = cmd[:]
    if quiet and quiet[0] == "ffmpeg" and "-loglevel" not in quiet:
        quiet[1:1] = ["-hide_banner", "-loglevel", "error"]
    subprocess.run(quiet, check=True)


def duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)],
        text=True,
    )
    return float(out.strip())


def wrap(draw: ImageDraw.ImageDraw, text: str, face: ImageFont.FreeTypeFont, width: int) -> list[str]:
    lines, current = [], ""
    for char in text:
        trial = current + char
        if draw.textlength(trial, font=face) <= width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = char
    if current:
        lines.append(current)
    return lines


def center_text(draw, text, y, face, fill, max_width=1120):
    lines = wrap(draw, text, face, max_width)
    for line in lines:
        w = draw.textlength(line, font=face)
        draw.text(((W - w) / 2, y), line, font=face, fill=fill)
        y += face.size + 12
    return y


def rounded(draw, box, fill, outline=None, radius=28):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=3)


def ease(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def base_frame(kicker: str, title: str) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, W, 8), fill=GOLD)
    draw.text((56, 36), kicker, font=font(28), fill=TEAL)
    draw.text((56, 78), title, font=font(52), fill=GOLD)
    return img, draw


def draw_scene(kind: str, progress: float, payload: dict) -> Image.Image:
    p = ease(progress)
    img, draw = base_frame(payload["kicker"], payload["title"])

    if kind == "title":
        center_text(draw, payload["lead"], 280, font(40), INK)
        center_text(draw, payload["note"], 420, font(30), MUTED)
    elif kind == "quote":
        rounded(draw, (180, 220, 1100, 560), CARD, TEAL)
        center_text(draw, payload["small"], 260, font(32), MUTED)
        center_text(draw, payload["value"], 340, font(72), GOLD)
        center_text(draw, payload["foot"], 480, font(32), INK)
    elif kind == "compare":
        left, right = payload["left"], payload["right"]
        rounded(draw, (90, 230, 520, 560), CARD, LINE)
        rounded(draw, (760, 230, 1190, 560), CARD, payload.get("tone", GOLD))
        def card_text(text, cx, y, face, fill):
            w = draw.textlength(text, font=face)
            draw.text((cx - w / 2, y), text, font=face, fill=fill)

        card_text(payload["left_label"], 305, 270, font(30), MUTED)
        card_text(left, 305, 360, font(72), INK)
        card_text(payload["right_label"], 975, 270, font(30), MUTED)
        card_text(right, 975, 360, font(72), payload.get("tone", GOLD))
        arrow_x = 560 + int(140 * p)
        draw.polygon([(arrow_x, 370), (arrow_x + 70, 400), (arrow_x, 430)], fill=GOLD)
        card_text(payload["tag"], 640, 600, font(36), payload.get("tone", GOLD))
    elif kind == "bars":
        items = payload["items"]
        top = 230
        for i, item in enumerate(items):
            y = top + i * 140
            draw.text((90, y), item["label"], font=font(34), fill=INK)
            width = int(item["width"] * p)
            color = GOOD if item.get("good") else BAD if item.get("bad") else TEAL
            rounded(draw, (90, y + 52, 90 + max(width, 8), y + 100), color, radius=16)
            draw.text((110 + width, y + 56), item["value"], font=font(32), fill=INK)
    elif kind == "split":
        rounded(draw, (70, 220, 610, 620), CARD, GOOD)
        rounded(draw, (670, 220, 1210, 620), CARD, BAD)
        draw.text((110, 250), payload["left_title"], font=font(36), fill=GOOD)
        draw.text((710, 250), payload["right_title"], font=font(36), fill=BAD)
        y = 330
        for line in payload["left"]:
            draw.text((110, y), line, font=font(32), fill=INK)
            y += 58
        y = 330
        for line in payload["right"]:
            draw.text((710, y), line, font=font(32), fill=INK)
            y += 58
    elif kind == "formula":
        rounded(draw, (140, 230, 1140, 560), CARD, TEAL)
        center_text(draw, payload["line1"], 280, font(44), INK)
        center_text(draw, payload["line2"], 380, font(64), GOLD)
        center_text(draw, payload["line3"], 480, font(32), MUTED)
    elif kind == "points":
        y = 220
        for i, line in enumerate(payload["lines"]):
            appear = p * len(payload["lines"])
            if i > appear:
                break
            rounded(draw, (90, y, 1190, y + 88), CARD, LINE, radius=20)
            draw.text((120, y + 22), line, font=font(34), fill=INK)
            y += 108
    return img


FX = {
    "slug": "fx",
    "poster_title": "匯率入門",
    "scenes": [
        {
            "kind": "title",
            "kicker": "知識學習",
            "title": "匯率入門",
            "lead": "三分鐘看懂匯率、走貶、走強",
            "note": "數字都是舉例，不是今天的銀行牌告",
            "say": "大家好。這支影片大約三分鐘，帶你看懂匯率。片中數字都是舉例，方便理解，不是今天的銀行牌告，也不能拿來下單或換匯。",
            "say_en": "This lesson explains exchange rates in about three minutes. Every figure is an example, not a live bank quote. We will use the quote convention that is common in Taiwan.",
            "subs": {
                "zh-TW": "大家好。這支影片帶你看懂匯率。數字都是舉例。",
                "en": "This short lesson explains exchange rates. Every figure is an example.",
                "id": "Halo. Video ini menjelaskan kurs. Semua angka adalah contoh.",
                "ja": "こんにちは。この動画では為替を学びます。数字は例です。",
            },
        },
        {
            "kind": "quote",
            "kicker": "什麼是匯率",
            "title": "兩種錢交換的比例",
            "small": "舉例報價",
            "value": "1 美元 = 31 元",
            "count": 31,
            "foot": "拿出 31 元新台幣，可以換到 1 美元",
            "say": "匯率就是兩種貨幣交換的比例。你拿一種錢，換成另一種錢，中間那個換多少，就是匯率。在台灣最常這樣報：一美元等於多少新台幣。例如一美元等於三十一元，就是拿出三十一元，可以換到一美元。",
            "say_en": "An exchange rate is the ratio at which one currency converts into another. In Taiwan, news reports and banks usually quote how many New Taiwan dollars equal one US dollar. For example, one dollar for thirty-one Taiwan dollars means you pay thirty-one Taiwan dollars to buy one US dollar. Banks also post a bid and an offer, but here we only follow the direction of the move.",
            "subs": {
                "zh-TW": "匯率是兩種錢交換的比例。一美元等於三十一元，就是用三十一元換一美元。",
                "en": "An exchange rate is the ratio between two currencies. USD 1 = TWD 31 means 31 Taiwan dollars buy 1 US dollar.",
                "id": "Kurs adalah perbandingan dua mata uang. 1 dolar AS = 31 dolar Taiwan.",
                "ja": "為替は、二つのお金を交換する比率です。1米ドルは31台湾ドルです。",
            },
        },
        {
            "kind": "compare",
            "kicker": "走貶、貶值",
            "title": "數字變大，台幣反而變弱",
            "left_label": "原本",
            "right_label": "後來",
            "left": "30",
            "right": "32",
            "tag": "數字變大 = 新台幣貶值",
            "tone": BAD,
            "say": "接下來是最容易搞混的一點。新台幣走貶，或說貶值，意思是新台幣變薄、變便宜了。原本三十元就能換一美元，後來要三十二元才換得到。數字從三十變成三十二，看起來好像比較多，其實是新台幣變弱。因為一美元變貴了，新台幣相對變便宜。",
            "say_en": "Depreciation is the point people mix up. Suppose the quote moves from thirty to thirty-two. The number is larger, so it can look like an improvement. In fact the Taiwan dollar has depreciated. You now need more Taiwan dollars to buy the same US dollar, because that dollar has become more expensive.",
            "subs": {
                "zh-TW": "三十變三十二，數字變大，其實是新台幣貶值。",
                "en": "When the quote rises from 30 to 32, the Taiwan dollar has depreciated.",
                "id": "Angka dari 30 ke 32. Angka naik, dolar Taiwan melemah.",
                "ja": "30から32へ。数字が大きくなると、台湾ドルは安くなります。",
            },
        },
        {
            "kind": "compare",
            "kicker": "走強、升值",
            "title": "數字變小，台幣變強",
            "left_label": "原本",
            "right_label": "後來",
            "left": "32",
            "right": "30",
            "tag": "數字變小 = 新台幣升值",
            "tone": GOOD,
            "say": "反過來，新台幣走強，或說升值，就是新台幣變厚、變貴。從三十二變回三十，換一美元只要比較少的新台幣。所以看到數字變小，不要以為變差。對新台幣來說，這是走強。口訣是：數字變大，新台幣貶值；數字變小，新台幣升值。",
            "say_en": "The reverse is appreciation. If the quote falls from thirty-two to thirty, you need fewer Taiwan dollars to buy one US dollar, so the Taiwan dollar is stronger. A smaller number is not worse for the Taiwan dollar. Remember the rule: a larger number means depreciation, and a smaller number means appreciation.",
            "subs": {
                "zh-TW": "三十二變三十，數字變小，新台幣升值。",
                "en": "When the quote falls from 32 to 30, the Taiwan dollar has appreciated.",
                "id": "Angka dari 32 ke 30. Angka turun, dolar Taiwan menguat.",
                "ja": "32から30へ。数字が小さくなると、台湾ドルは高くなります。",
            },
        },
        {
            "kind": "bars",
            "kicker": "進出口",
            "title": "十萬美元訂單，三十對三十二",
            "items": [
                {"label": "匯率 30", "value": "300 萬台幣", "width": 620, "good": True},
                {"label": "匯率 32", "value": "320 萬台幣", "width": 760, "bad": True},
            ],
            "say": "再看進出口。一筆十萬美元的訂單，匯率三十時換回三百萬台幣；匯率三十二時換回三百二十萬。台幣貶值時，出口商換回的台幣變多，報價也比較有競爭力；但進口原料和設備要拿出更多台幣。升值則相反。很多工廠兩邊都會碰到，要看哪一邊金額比較大。",
            "say_en": "Now trade, with a one-hundred-thousand-dollar export order. At thirty, the exporter converts the receipts into three million Taiwan dollars. At thirty-two, the same order converts into three point two million. Depreciation raises the local-currency value of export receipts and can make dollar prices more competitive. At the same time, imported materials, parts, and equipment cost more Taiwan dollars. Appreciation reverses both effects. Many factories both export and import, so the net result depends on which side is larger.",
            "subs": {
                "zh-TW": "十萬美元在匯率三十時是三百萬，三十二時是三百二十萬。貶值時出口換回較多，進口成本卻上升。",
                "en": "A USD 100,000 order converts to TWD 3 million at 30, and TWD 3.2 million at 32. Depreciation helps exporters convert more, but imported inputs cost more.",
                "id": "100.000 dolar AS: kurs 30 dapat 3 juta, kurs 32 dapat 3,2 juta. Ekspor lebih banyak, impor lebih mahal.",
                "ja": "10万米ドルは、30なら300万、32なら320万です。安くなると輸出は増えますが、輸入は高くなります。",
            },
        },
        {
            "kind": "split",
            "kicker": "外資與菜價",
            "title": "錢進出，台幣價格就會動",
            "left_title": "錢流進台灣",
            "right_title": "錢流出台灣",
            "left": ["外資先把美元換成台幣", "想要台幣的人變多", "台幣被搶著要，升值"],
            "right": ["外資把台幣換回美元", "賣台幣的人變多", "台幣被拿去換掉，貶值"],
            "say": "最後看外資。外資買台股，要先把美元換成台幣。把匯率想成菜價：買的人多，價錢就漲。錢匯進來，大家搶台幣，台幣升值。外資賣股把錢匯出，大家把台幣換回美元，台幣就貶值。錢流進台灣，台幣被搶著要；錢流出台灣，台幣被拿去換掉。",
            "say_en": "Foreign investors who buy Taiwanese shares usually hold US dollars, so they must convert into Taiwan dollars first. Treat the exchange rate as the price of the Taiwan dollar, like the price of vegetables: when more buyers arrive, the price rises. Capital inflows increase demand for Taiwan dollars, and the currency tends to appreciate. When investors sell and take the money home, they sell Taiwan dollars to buy US dollars, and the currency tends to depreciate. Money flowing in supports the Taiwan dollar. Money flowing out weighs on it.",
            "subs": {
                "zh-TW": "外資買台股要先換台幣，就像菜價：買的人多就漲。錢進來台幣升值，錢出去台幣貶值。",
                "en": "Foreign investors must buy Taiwan dollars first. Like vegetable prices, stronger demand lifts the currency. Inflows support appreciation; outflows bring depreciation.",
                "id": "Investor asing harus tukar ke dolar Taiwan dulu. Seperti harga sayur: pembeli banyak, harga naik.",
                "ja": "外国人は先に台湾ドルを買います。野菜と同じで、買う人が多いと高くなります。",
            },
        },
        {
            "kind": "title",
            "kicker": "接下來",
            "title": "動手算，再做小測驗",
            "lead": "數字變大是貶值，數字變小是升值",
            "note": "下面可以拉滑桿，也可以直接作答",
            "say": "以上都是教學舉例。看完影片，可以在下面拉滑桿動手算，再做小測驗。記住口訣：數字變大是貶值，數字變小是升值。",
            "say_en": "These figures are teaching examples, not trading advice. After the video, use the slider below to compare quotes, and then try the quiz. The same rule still holds: a larger dollar quote means the Taiwan dollar has depreciated.",
            "subs": {
                "zh-TW": "以上都是舉例。可以在下面拉滑桿，再做小測驗。",
                "en": "These figures are examples. Use the slider below, then try the quiz.",
                "id": "Semua angka contoh. Geser di bawah, lalu kerjakan kuis.",
                "ja": "数字は例です。下のスライダーを動かして、クイズもできます。",
            },
        },
    ],
}

RATES = {
    "slug": "rates",
    "poster_title": "利率入門",
    "scenes": [
        {
            "kind": "title",
            "kicker": "知識學習",
            "title": "利率入門",
            "lead": "三分鐘看懂利率與升降息",
            "note": "數字都是舉例，不是現在的銀行利率",
            "say": "大家好。這支影片大約三分鐘，帶你看懂利率。數字都是舉例，不是現在的銀行利率，也不是央行今天的牌告。",
            "say_en": "This lesson explains interest rates in about three minutes. Every figure is an example, not a current bank rate or a central-bank announcement.",
            "subs": {
                "zh-TW": "大家好。這支影片帶你看懂利率。數字都是舉例。",
                "en": "This short lesson explains interest rates. Every figure is an example.",
                "id": "Halo. Video ini menjelaskan suku bunga. Semua angka adalah contoh.",
                "ja": "こんにちは。この動画では金利を学びます。数字は例です。",
            },
        },
        {
            "kind": "formula",
            "kicker": "什麼是利率",
            "title": "借錢的租金",
            "line1": "借 100 萬，一年利率 2%",
            "line2": "利息大約 2 萬",
            "line3": "這就像這筆錢用一年的租金",
            "say": "利率可以想成借錢的租金。房子租給別人，房客要付房租；錢借給別人，借錢的人也要付使用費，這筆費用就是利息，計算的比例就是利率。例如借一百萬，一年利率百分之二，一年利息大約兩萬元。利率高，借錢比較貴，存款利息也比較多。利率低，借錢比較便宜，存款利息也比較少。",
            "say_en": "Interest is the rent on borrowed money. A tenant pays rent for a house. A borrower pays for the use of someone else's money. That payment is interest, and the percentage used to calculate it is the interest rate. Borrow one million at two percent for a year, and the interest is about twenty thousand. A higher rate makes borrowing more expensive, and it usually raises the interest paid on deposits.",
            "subs": {
                "zh-TW": "利率像借錢的租金。借一百萬、年利率百分之二，一年利息大約兩萬。",
                "en": "Interest is the rent on borrowed money. Borrow 1 million at 2 percent, and a year of interest is about 20,000.",
                "id": "Suku bunga seperti sewa uang. Pinjam 1 juta, bunga 2 persen, setahun sekitar 20 ribu.",
                "ja": "金利は、お金を借りる家賃です。100万を2パーセントで借りると、利息は約2万です。",
            },
        },
        {
            "kind": "split",
            "kicker": "央行",
            "title": "為什麼要升息、降息",
            "left_title": "升息",
            "right_title": "降息",
            "left": ["東西漲太快、通膨偏高", "借錢變貴，需求降溫", "物價比較不容易狂奔"],
            "right": ["景氣偏弱、大家少花錢", "借錢變便宜", "用來刺激消費與投資"],
            "say": "房貸和定存利率，常常跟著央行的政策利率一起動。台灣常用重貼現率，美國看的是聯邦基金利率。通膨偏高時，央行常升息，讓借錢變貴，幫需求降溫。景氣偏弱時，央行常降息，用來刺激景氣。",
            "say_en": "Mortgage and deposit rates often move with the central bank's policy rate. Taiwan commonly uses the discount rate. The Federal Reserve watches the federal funds rate. When inflation is high, a central bank often raises rates. Borrowing becomes more expensive, households and firms borrow less, demand cools, and prices are less likely to keep racing ahead. When growth is weak and people hesitate to spend, the central bank often cuts rates to support consumption and investment.",
            "subs": {
                "zh-TW": "通膨高時央行常升息，讓需求降溫。景氣弱時央行常降息，刺激消費與投資。",
                "en": "When inflation is high, a central bank often raises rates to cool demand. When growth is weak, it often cuts rates to support spending and investment.",
                "id": "Inflasi tinggi, bank sentral sering naikkan bunga. Ekonomi lemah, sering turunkan bunga.",
                "ja": "インフレが高いと、中央銀行は金利を上げやすいです。景気が弱いと、下げやすいです。",
            },
        },
        {
            "kind": "compare",
            "kicker": "房貸月付",
            "title": "利率上升，每月要還更多",
            "left_label": "利率 2%",
            "right_label": "利率 3%",
            "left": "約 3.7 萬",
            "right": "約 4.2 萬",
            "tag": "每月大約多付 5 千元",
            "tone": BAD,
            "say": "升降息對生活的影響不一樣。假設貸一千萬、分三十年。利率從百分之二升到百分之三，每月大約從三萬七千元，變成四萬二千元，每月多付約五千元。升息對房貸族最直接的感覺，就是月付變重。",
            "say_en": "A rate change does not feel the same to everyone. Suppose a mortgage of ten million, repaid over thirty years. If the rate rises from two percent to three percent, the monthly payment rises from about thirty-seven thousand to about forty-two thousand. That is roughly five thousand more each month.",
            "subs": {
                "zh-TW": "貸一千萬、三十年，利率從百分之二升到百分之三，每月大約多付五千元。",
                "en": "On a 10 million, 30-year loan, a rise from 2 percent to 3 percent adds about 5,000 to the monthly payment.",
                "id": "Pinjam 10 juta, 30 tahun. Bunga 2 persen ke 3 persen, cicilan naik sekitar 5 ribu.",
                "ja": "1000万を30年。金利が2パーセントから3パーセントになると、毎月およそ5千増えます。",
            },
        },
        {
            "kind": "points",
            "kicker": "生活影響",
            "title": "定存、公司、股票、債券",
            "lines": [
                "定存：利率升高，領到的利息通常增加",
                "公司借款：利率上升，設備貸款的租金變貴",
                "股市：升息時，資金有時會先觀望",
                "債券：利率上升，既有債券價格通常下跌",
            ],
            "say": "定存相反，利率升高，領到的利息通常增加。公司借款也一樣，例如刀具廠貸款買設備，利率上升，成本就上升。升息時股市有時會先震盪。債券價格常常跟利率反向：利率上升，既有債券價格通常下跌。",
            "say_en": "Savers usually see the other side. If rates rise, the interest on a time deposit usually increases. A firm that borrows to buy equipment, such as a cutting-tool factory, also faces a higher rent on that loan. After a rate hike, stock markets sometimes turn volatile, because borrowing to invest is more expensive and deposits look more attractive. Bond prices usually move opposite to rates. When market rates rise, an older bond with a fixed coupon looks less attractive, so its price tends to fall.",
            "subs": {
                "zh-TW": "升息時定存利息通常增加，公司借款變貴。債券價格常常跟利率反向。",
                "en": "Higher rates usually raise deposit interest and corporate borrowing costs. Existing bond prices typically move opposite to rates.",
                "id": "Bunga naik, bunga deposito biasanya naik, pinjaman perusahaan lebih mahal. Harga obligasi sering berlawanan.",
                "ja": "金利が上がると、預金の利息は増え、会社の借入は高くなります。債券価格は逆に動きやすいです。",
            },
        },
        {
            "kind": "split",
            "kicker": "利差與匯率",
            "title": "哪邊利息比較吸引人",
            "left_title": "美國利率較高",
            "right_title": "資金怎麼動",
            "left": ["美元資產利息較吸引人", "有人把台幣換成美元", "這是推力，不是唯一原因"],
            "right": ["想要美元的人變多", "台幣比較容易變便宜", "也就是台幣貶值"],
            "say": "利率也會牽動匯率。如果美國利率比台灣高一截，有人會把錢換成美元。大家拿台幣去換美元，台幣就比較容易變便宜，也就是貶值。利差是推力之一，不會單獨決定匯率。",
            "say_en": "Interest rates also affect the exchange rate. Treat the rate as the return on parking money in a currency. If US rates sit well above Taiwanese rates, some holders convert Taiwan dollars into US dollars. As more people want dollars and fewer want Taiwan dollars, the Taiwan dollar is more likely to cheapen, which is depreciation. The interest-rate differential is one force among several. It does not set the exchange rate on its own.",
            "subs": {
                "zh-TW": "美國利率比較高時，資金比較容易換成美元，台幣比較容易貶值。利差不是唯一原因。",
                "en": "If US rates are much higher, money is more likely to move into dollars, and the Taiwan dollar is more likely to depreciate. The gap is one force among several.",
                "id": "Jika bunga AS lebih tinggi, uang lebih mudah ke dolar, dolar Taiwan mudah melemah.",
                "ja": "アメリカの金利が高いと、お金はドルへ動きやすく、台湾ドルは安くなりやすいです。",
            },
        },
        {
            "kind": "formula",
            "kicker": "實質利率",
            "title": "利息還要看物價",
            "line1": "名目利率 2%，通膨 3%",
            "line2": "實質利率約 -1%",
            "line3": "利息有領到，購買力卻可能變少",
            "say": "最後分清楚兩個利率。銀行寫在合約上的，通常是名目利率。真正有感的，還要看物價有沒有一起漲。例如名目利率百分之二，通膨百分之三，實質利率大約是負百分之一。利息雖然有領到，購買力卻可能變少。以上都是教學舉例。看完可以在下面試算房貸，再做小測驗。",
            "say_en": "Finally, separate two rates. The figure written on a bank contract is usually the nominal rate. What you actually feel also depends on whether prices rose. If the nominal rate is two percent and inflation is three percent, the real rate is about minus one percent. You still receive interest, but your purchasing power may fall. After the video, try the mortgage calculator and the quiz.",
            "subs": {
                "zh-TW": "名目利率百分之二、通膨百分之三，實質利率大約負百分之一。",
                "en": "A 2 percent nominal rate with 3 percent inflation leaves a real rate of about minus 1 percent.",
                "id": "Bunga 2 persen, inflasi 3 persen, bunga riil sekitar minus 1 persen.",
                "ja": "金利2パーセント、インフレ3パーセントなら、実質はおよそマイナス1パーセントです。",
            },
        },
    ],
}


async def speak(text: str, dest: Path, voice: dict) -> None:
    await edge_tts.Communicate(text, voice["tts"], rate=voice["rate"]).save(str(dest))


def vtt_time(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, milli = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{milli:03d}"


def write_vtt(path: Path, cues: list[tuple[float, float, str]]) -> None:
    lines = ["WEBVTT", ""]
    for start, end, text in cues:
        lines.append(f"{vtt_time(start)} --> {vtt_time(end)}")
        lines.append(text)
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


async def build(lesson: dict, voice: dict) -> dict:
    slug = lesson["slug"]
    work = WORK / f"{slug}-{voice['id']}"
    frames = work / "frames"
    if frames.exists():
        for old in frames.glob("*.png"):
            old.unlink()
    frames.mkdir(parents=True, exist_ok=True)
    audio_parts = []
    cues = {lang: [] for lang in ("zh-TW", "en", "id", "ja")}
    cursor = 0.0
    frame_index = 0
    poster = None

    for index, scene in enumerate(lesson["scenes"]):
        mp3 = work / f"s{index:02d}.mp3"
        wav = work / f"s{index:02d}.wav"
        spoken_text = scene["say_en"] if voice["id"] == "en" else scene["say"]
        await speak(spoken_text, mp3, voice)
        run(["ffmpeg", "-y", "-i", str(mp3), "-ar", "44100", "-ac", "1", str(wav)])
        spoken = duration(wav)
        hold = 0.35
        length = spoken + hold
        nframes = max(1, int(round(length * FPS)))
        for i in range(nframes):
            progress = 0 if nframes == 1 else i / (nframes - 1)
            # Finish the motion in the first 70% so the key figure stays readable.
            motion = min(1.0, progress / 0.7)
            frame = draw_scene(scene["kind"], motion, scene)
            frame.save(frames / f"{frame_index:05d}.png")
            if index == 1 and i == nframes - 1:
                poster = frame.copy()
            frame_index += 1
        silence = work / f"gap{index:02d}.wav"
        run(["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", f"{hold:.2f}", str(silence)])
        audio_parts.extend([wav, silence])
        for lang in cues:
            cues[lang].append((cursor + 0.05, cursor + spoken, scene["subs"][lang]))
        cursor += nframes / FPS
        print(f"{slug} scene {index}: {spoken:.2f}s")

    concat = work / "audio.txt"
    concat.write_text("".join(f"file '{part}'\n" for part in audio_parts), encoding="utf-8")
    voice_wav = work / "voice.wav"
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat), "-c", "copy", str(voice_wav)])
    loud = work / "voice-loud.wav"
    run(["ffmpeg", "-y", "-i", str(voice_wav), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", str(loud)])

    out_dir = ROOT / slug
    mp4 = out_dir / voice["file"]
    run([
        "ffmpeg", "-y", "-framerate", str(FPS), "-i", str(frames / "%05d.png"), "-i", str(loud),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-profile:v", "high", "-crf", "28", "-preset", "medium",
        "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-shortest", str(mp4),
    ])
    if poster is None:
        poster = draw_scene(lesson["scenes"][0]["kind"], 1, lesson["scenes"][0])
    poster.save(out_dir / "poster.jpg", quality=82)
    for lang, rows in cues.items():
        prefix = "lesson-en" if voice["id"] == "en" else "lesson-zh"
        write_vtt(out_dir / f"{prefix}.{lang}.vtt", rows)
    info = {
        "slug": slug,
        "voice": voice["id"],
        "duration": duration(mp4),
        "bytes": mp4.stat().st_size,
        "scenes": len(lesson["scenes"]),
    }
    print(json.dumps(info, ensure_ascii=False))
    return info


async def main() -> None:
    WORK.mkdir(parents=True, exist_ok=True)
    # English voice first, then the Taiwan Chinese voice. Visuals are shared; timing follows each narration.
    results = []
    only = None
    if len(__import__("sys").argv) > 1:
        only = __import__("sys").argv[1]
    for voice_id in ("en", "zh-TW"):
        if only and voice_id != only:
            continue
        for lesson in (FX, RATES):
            results.append(await build(lesson, VOICES[voice_id]))
    (WORK / "summary.json").write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
