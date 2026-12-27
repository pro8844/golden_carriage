import json
import unittest
from datetime import date
from refresh_picks import CATALOG, validate, verified_price


class PriceTests(unittest.TestCase):
    def test_catalog(self):
        validate(json.loads(CATALOG.read_text(encoding="utf-8")))

    def test_verify(self):
        source = dict(sku="123", listing="크림 30ml", price=10000)
        offer = dict(priceCurrency="KRW", price="9500", availability="https://schema.org/InStock")
        offer["@type"] = "Offer"
        product = {"@type": "Product", "name": "크림<br>30 ml", "sku": "123", "offers": offer}

        def check(item):
            page = '<script type="application/ld+json">' + json.dumps(item) + '</script>'
            return verified_price(page, source, date(2027, 1, 1))

        self.assertEqual(check(product), 9500)
        for invalid in [dict(sku="1"), dict(name="크림 50ml"), dict(name="크림 30ml 1+1")]:
            with self.assertRaises(ValueError):
                check(product | invalid)
        for invalid in [dict(price=0), dict(price=999999), dict(priceCurrency="USD"),
                        dict(availability="OutOfStock"), dict(priceValidUntil="2026-12-31")]:
            with self.assertRaises(ValueError):
                check(product | {"offers": offer | invalid})
