"""Check public offers only. Never load military catalog data or credentials."""
import html
import json
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen

CATALOG = Path(__file__).resolve().parents[1] / "assets/monthly-picks.json"
BLOG = CATALOG.with_name("blog-picks.json")
AUTO = {"www.kurly.com", "abib.co.kr", "skybottle.co.kr", "cellfusionc.co.kr",
        "www.snpmall.net", "catalog.11st.co.kr"}
MANUAL = {"www.oliveyoung.co.kr", "m.ssg.com", "www.makeprem.com"}
KST = timezone(timedelta(hours=9))


def normalize(value):
    plain = html.unescape(re.sub(r"<[^>]+>", "", value))
    return "".join(unicodedata.normalize("NFKC", plain).lower().split())


def validate(picks, monthly=True):
    seen = set()
    for pick in picks:
        offer = pick["offer"]
        url = urlsplit(offer["url"])
        fields = [pick[k] for k in ("name", "size", "reason")] + [offer["shop"]]
        key = (pick["name"], pick["size"], pick.get("vendor"))
        if not all(fields) or key in seen or url.scheme != "https" or url.netloc not in AUTO | MANUAL:
            raise ValueError(key)
        seen.add(key)
        if url.netloc in AUTO and not (offer.get("sku") and offer.get("listing")):
            raise ValueError(key)
        date.fromisoformat(offer["checked"])
        if "until" in offer:
            date.fromisoformat(offer["until"])
        if "pack" in offer and (type(offer["pack"]) is not int or offer["pack"] < 2 or not offer.get("unit")):
            raise ValueError(key)
        if type(offer["price"]) is not int or offer["price"] <= 0:
            raise ValueError(key)
    if monthly and len({p["tag"] for p in picks}) < 8:
        raise ValueError("추천 용도 8개 이상 필요")


def products(page):
    for body in re.findall(r"""<script\b[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>""", page, re.I | re.S):
        try:
            obj = json.loads(body, strict=False)
        except ValueError:
            continue
        nodes = obj if isinstance(obj, list) else obj.get("@graph", [obj])
        for item in nodes:
            if isinstance(item, dict) and item.get("@type") == "Product":
                yield item
            if isinstance(item, dict) and item.get("@type") == "ProductGroup":
                for variant in item.get("hasVariant", []):
                    if variant.get("@type") == "Product":
                        yield variant


def catalog_price(page, source):
    # Require matching catalog ID, exact pack, visible price and free shipping.
    sku = source["sku"]
    title = re.search(r'<meta property="og:title" content="([^"]+)"', page)
    match = re.search(r'<span class="lowest"><span class="hide">최저가</span><strong>([\d,]+)</strong>원', page)
    if (not sku.isdigit() or f'rel="canonical" href="https://catalog.11st.co.kr/pc/{sku}"' not in page
            or not title or normalize(title[1]) != normalize(source["listing"] + " - 가격비교-11번가 PC")
            or not match or f'최저가격: {match[1]}원"' not in page
            or '<p class="delivery">무료</p>' not in page[match.end():match.end()+150]
            or "최저가 상품 구매" not in page):
        raise ValueError("11번가 상품·가격·배송 조건 확인 필요")
    return match[1].replace(",", "")


def structured_price(page, source, today):
    matches = [p for p in products(page) if str(p.get("sku")) == source["sku"]
               and normalize(p.get("name", "")) == normalize(source["listing"])]
    if len(matches) != 1:
        raise ValueError("상품 번호 또는 상품명·규격 불일치")
    if source.get("require"):
        keywords = re.findall(r'<meta [^>]*name="keywords"[^>]*content="([^"]+)"', page, re.I)
        if normalize(source["require"]) not in normalize(page + " ".join(keywords)):
            raise ValueError("용량 또는 옵션 확인 필요")
    offer = matches[0]["offers"]
    if (offer.get("@type") != "Offer" or offer.get("priceCurrency") != "KRW"
            or offer.get("availability", "").split("/")[-1] != "InStock"):
        raise ValueError("판매 상태 또는 통화 확인 필요")
    until = offer.get("priceValidUntil", "")[:10]
    if until and date.fromisoformat(until) < today:
        raise ValueError("할인 기간 종료")
    return str(offer["price"]), until


def verified_price(page, source, today):
    if urlsplit(source.get("url", "")).netloc == "catalog.11st.co.kr":
        raw, until = catalog_price(page, source), ""
    else:
        raw, until = structured_price(page, source, today)
    if not re.fullmatch(r"[1-9]\d{0,6}(\.0+)?", raw):
        raise ValueError("원화 가격 형식 확인 필요")
    price = int(raw.split(".")[0])
    if not source["price"] / 2 <= price <= source["price"] * 2:
        raise ValueError("가격 변동 폭 확인 필요")
    if until and (date.fromisoformat(until) - today).days < 32:
        source["until"] = until
    else:
        source.pop("until", None)
    return price


def refresh(picks, today):
    count = 0
    for pick in picks:
        source = pick["offer"]
        url = urlsplit(source["url"])
        if url.netloc not in AUTO:
            print("웹 확인 대상", pick["name"])
            continue
        request = Request(quote(source["url"], safe=":/?=&%"), headers={
            "User-Agent": "GoldenCarriage/1.0 (+https://pro8844.github.io/golden_carriage/)"})
        try:
            with urlopen(request, timeout=15) as response:
                if urlsplit(response.url).netloc != url.netloc:
                    raise ValueError("판매처 변경")
                price = verified_price(response.read(5_000_000).decode("utf-8"), source, today)
        except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
            print(f"::warning::{pick['name']} 기존 확인일 유지 ({exc})")
            continue
        source.update(price=price, checked=today.isoformat())
        count += 1
        print("확인", pick["name"], price)
    return count


if __name__ == "__main__":
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    blog = json.loads(BLOG.read_text(encoding="utf-8"))
    extra = [p for p in blog["products"] if "offer" in p]
    validate(catalog)
    validate(extra, monthly=False)
    verified = refresh(catalog + extra, datetime.now(KST).date())
    if not verified:
        raise SystemExit("자동 확인된 판매처 없음")
    print(f"자동 확인 {verified}건 / 비교 대상 {len(catalog) + len(extra)}건")
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    BLOG.write_text(json.dumps(blog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
