#include "ledger_engine.hpp"

#include <cassert>
#include <cmath>
#include <iostream>
#include <string>

static void expectNear(double actual, double expected, const std::string& label) {
  if (std::fabs(actual - expected) > 0.011) {
    std::cerr << "[FAIL] " << label << ": expected " << expected << ", got " << actual << "\n";
    std::exit(1);
  }
}

int main() {
  using namespace lumiledger;

  // 1. Expression evaluator tests
  expectNear(evaluateExpression("25+15"), 40.0, "simple add");
  expectNear(evaluateExpression("100 - 28.5 × 2"), 43.0, "precedence multiply");
  expectNear(evaluateExpression("(18.5 + 21.5) ÷ 2"), 20.0, "parentheses divide");
  expectNear(evaluateExpression("45 ÷ 0"), 0.0, "divide by zero safe");
  expectNear(evaluateExpression("12.345 + 0.005"), 12.35, "rounding");

  // 2. Period analytics JSON test
  const std::string payload = R"({
    "daysSpan": 10,
    "foodCategoryIds": ["cat-food", "cat-coffee"],
    "categoryNames": {"cat-coffee": "奶茶咖啡", "cat-food": "吃饭餐饮"},
    "transactions": [
      {"type": "income", "amount": 5000, "categoryId": "inc-salary", "date": "2026-12-01", "satisfaction": "worth"},
      {"type": "expense", "amount": 32, "categoryId": "cat-food", "date": "2026-12-01", "satisfaction": "good"},
      {"type": "expense", "amount": 22, "categoryId": "cat-coffee", "date": "2026-12-01", "satisfaction": "worth"},
      {"type": "expense", "amount": 19, "categoryId": "cat-coffee", "date": "2026-12-02", "satisfaction": "worth"},
      {"type": "expense", "amount": 24, "categoryId": "cat-coffee", "date": "2026-12-03", "satisfaction": "impulse"}
    ]
  })";
  const std::string analytics = analyzePeriodJson(payload);
  assert(analytics.find("\"expense\":97.00") != std::string::npos);
  assert(analytics.find("\"income\":5000.00") != std::string::npos);
  assert(analytics.find("\"engelCoefficient\":100.0") != std::string::npos);
  assert(analytics.find("\"impulseTotal\":24.00") != std::string::npos);
  assert(analytics.find("\"latteFactor\":{\"label\":\"奶茶咖啡\",\"count\":3") != std::string::npos);

  // 3. Smart CSV parser test (WeChat format with 16 header metadata lines)
  std::string wechatCsv = "微信支付账单明细\n";
  for (int i = 0; i < 15; ++i) wechatCsv += "----------------------\n";
  wechatCsv +=
      "交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号\n"
      "2026-12-01 08:30:00,商户消费,瑞幸咖啡,生椰拿铁,支出,¥19.90,零钱,支付成功,1001\n"
      "2026-12-01 18:00:00,转账,公司财务,报销款,收入,¥200.00,零钱,已存入零钱,1002\n";
  const std::string parsedWechat = parseSmartCsvToJson(wechatCsv);
  assert(parsedWechat.find("\"source\":\"wechat\"") != std::string::npos);
  assert(parsedWechat.find("\"categoryId\":\"cat-coffee\"") != std::string::npos);
  assert(parsedWechat.find("\"amount\":19.90") != std::string::npos);
  assert(parsedWechat.find("\"date\":\"2026-12-01\"") != std::string::npos);
  assert(parsedWechat.find("\"type\":\"income\"") != std::string::npos);

  // 4. Smart CSV parser test (New Alipay App CSV with 25 metadata lines + skipped rows)
  std::string alipayAppCsv;
  for (int i = 0; i < 25; ++i) alipayAppCsv += "支付宝交易记录明细查询\n";
  alipayAppCsv +=
      "交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号\n"
      "2026-11-30 12:15:00,餐饮美食,美团外卖,mt@alipay,麻辣香锅午饭,支出,38.50,花呗,交易成功,A1\n"
      "2026-11-30 13:00:00,投资理财,余额宝,yeb@alipay,转入余额宝,不计收支,500.00,招商银行,交易成功,A2\n"
      "2026-11-30 14:00:00,服饰装扮,某旗舰店,shop@alipay,未付款卫衣,支出,199.00,支付宝,交易关闭,A3\n"
      "2026-11-29 09:00:00,收入,公司报销,fin@alipay,差旅退款,收入,120.00,余额,交易成功,A4\n";
  const std::string parsedAlipay = parseSmartCsvToJson(alipayAppCsv);
  assert(parsedAlipay.find("\"source\":\"alipay\"") != std::string::npos);
  assert(parsedAlipay.find("\"categoryId\":\"cat-food\"") != std::string::npos);
  assert(parsedAlipay.find("\"amount\":38.50") != std::string::npos);
  assert(parsedAlipay.find("\"amount\":120.00") != std::string::npos);
  assert(parsedAlipay.find("199.00") == std::string::npos);  // 交易关闭 skipped
  assert(parsedAlipay.find("500.00") == std::string::npos);  // 不计收支 skipped
  assert(parsedAlipay.find("\"skipped\":2") != std::string::npos);

  // 5. Classic Alipay Web CSV + LumiLedger v1.2.0 CSV
  const std::string alipayClassic =
      "交易号,商家订单号,交易创建时间,付款时间,最近修改时间,交易来源地,类型,交易对方,商品名称,金额（元）,收/支,交易状态\n"
      "T1,M1,2026-11-28 19:20:00,2026-11-28 19:20:05,2026-11-28 19:20:05,淘宝,即时到账,滴滴出行,快车行程,26.80,支出　,交易成功\n";
  const std::string parsedClassic = parseSmartCsvToJson(alipayClassic);
  assert(parsedClassic.find("\"source\":\"alipay\"") != std::string::npos);
  assert(parsedClassic.find("\"categoryId\":\"cat-transport\"") != std::string::npos);
  assert(parsedClassic.find("\"amount\":26.80") != std::string::npos);

  const std::string lumiCsv =
      "日期,类型,分类,金额,账户,转入账户,标签,满意度,备注\n"
      "2026-12-01,支出,吃饭餐饮,32.00,微信零钱,,日常,good,午饭\n";
  const std::string parsedLumi = parseSmartCsvToJson(lumiCsv);
  assert(parsedLumi.find("\"source\":\"lumiledger\"") != std::string::npos);
  assert(parsedLumi.find("\"amount\":32.00") != std::string::npos);

  // 6. Checksum & Engine Info
  const std::string h1 = computeFnv1aChecksum("LumiLedger-2026");
  const std::string h2 = computeFnv1aChecksum("LumiLedger-2026");
  assert(h1.size() == 16 && h1 == h2);
  const std::string info = getEngineInfoJson("arm64-darwin");
  assert(info.find("LumiLedger C++17 Native Core") != std::string::npos);

  std::cout << "All C++17 LumiLedger core engine tests passed!\n";
  return 0;
}
