import json
import unittest
from datetime import date
from refresh_picks import BLOG, CATALOG, validate, verified_price


class PriceTests(unittest.TestCase):
    def test_catalog(self):
        validate(json.loads(CATALOG.read_text(encoding="utf-8")))
        blogs = json.loads(BLOG.read_text(encoding="utf-8"))["products"]
        validate([p for p in blogs if "offer" in p], monthly=False)

    def test_catalog_price(self):
        source = dict(url="https://catalog.11st.co.kr/pc/33", sku="33", listing="크림 2개", price=25000)
        page = ('<link rel="canonical" href="https://catalog.11st.co.kr/pc/33"/>'
                '<meta property="og:title" content="크림 2개 - 가격비교-11번가 PC"/>최저가격: 23,000원"'
                '<span class="lowest"><span class="hide">최저가</span><strong>23,000</strong>원'
                '<p class="delivery">무료</p>최저가 상품 구매')
        self.assertEqual(verified_price(page, source, date.today()), 23000)
        for old, new in [("무료", "유료"), ("2개", "1개"), ("/33", "/55"), (">23,000", ">11,500")]:
            with self.assertRaises(ValueError):
                verified_price(page.replace(old, new), source, date.today())

    def test_verify(self):
        source = dict(sku="123", listing="크림 30ml", price=10000)
        offer = dict(priceCurrency="KRW", price="9500", availability="https://schema.org/InStock")
        offer["@type"] = "Offer"
        product = {"@type": "Product", "name": "크림<br>30 ml", "sku": "123", "offers": offer}

        def check(item):
            page = '<script type="application/ld+json">' + json.dumps(item) + '</script>'
            return verified_price(page, source, date(2027, 1, 1))

        self.assertEqual(check(product), 9500)
        self.assertEqual(check({"@type":"ProductGroup", "hasVariant":[product | {"sku":"456"}, product]}), 9500)
        for invalid in [dict(sku="1"), dict(name="크림 50ml"), dict(name="크림 30ml 1+1")]:
            with self.assertRaises(ValueError):
                check(product | invalid)
        for invalid in [dict(price=0), dict(price=999999), dict(priceCurrency="USD"),
                        dict(availability="OutOfStock"), dict(priceValidUntil="2026-12-31")]:
            with self.assertRaises(ValueError):
                check(product | {"offers": offer | invalid})
