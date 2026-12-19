#include "ledger_engine.hpp"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <ctime>
#include <iomanip>
#include <map>
#include <sstream>
#include <unordered_set>
#include <utility>
#include <vector>

namespace lumiledger {

namespace {

// ---------- String & JSON Utilities ----------

std::string replaceAll(std::string str, const std::string& from, const std::string& to) {
  size_t pos = 0;
  while ((pos = str.find(from, pos)) != std::string::npos) {
    str.replace(pos, from.length(), to);
    pos += to.length();
  }
  return str;
}

std::string trim(const std::string& s) {
  std::string out = replaceAll(s, "\xE3\x80\x80", " ");
  size_t start = 0;
  while (start < out.size() && (out[start] == ' ' || out[start] == '\t' || out[start] == '\r' || out[start] == '\n')) {
    ++start;
  }
  size_t end = out.size();
  while (end > start && (out[end - 1] == ' ' || out[end - 1] == '\t' || out[end - 1] == '\r' || out[end - 1] == '\n')) {
    --end;
  }
  return out.substr(start, end - start);
}

std::string jsonEscape(const std::string& s) {
  std::ostringstream oss;
  for (unsigned char c : s) {
    switch (c) {
      case '"': oss << "\\\""; break;
      case '\\': oss << "\\\\"; break;
      case '\b': oss << "\\b"; break;
      case '\f': oss << "\\f"; break;
      case '\n': oss << "\\n"; break;
      case '\r': oss << "\\r"; break;
      case '\t': oss << "\\t"; break;
      default:
        if (c < 0x20) {
          oss << "\\u" << std::hex << std::setw(4) << std::setfill('0') << static_cast<int>(c);
        } else {
          oss << static_cast<char>(c);
        }
    }
  }
  return oss.str();
}

double round2(double v) {
  if (!std::isfinite(v)) return 0.0;
  return std::round(v * 100.0) / 100.0;
}

double round1(double v) {
  if (!std::isfinite(v)) return 0.0;
  return std::round(v * 10.0) / 10.0;
}

// ---------- Recursive-Descent Math Parser ----------

class ExprParser {
 public:
  explicit ExprParser(std::string input) : s_(std::move(input)) {}

  double parse() {
    double val = parseAddSub();
    return val;
  }

 private:
  std::string s_;
  size_t pos_ = 0;

  void skipSpaces() {
    while (pos_ < s_.size() && std::isspace(static_cast<unsigned char>(s_[pos_]))) {
      ++pos_;
    }
  }

  double parseAddSub() {
    double lhs = parseMulDiv();
    while (true) {
      skipSpaces();
      if (pos_ >= s_.size()) break;
      char op = s_[pos_];
      if (op != '+' && op != '-') break;
      ++pos_;
      skipSpaces();
      if (pos_ >= s_.size()) break;  // Ignore trailing operator gracefully
      double rhs = parseMulDiv();
      lhs = (op == '+') ? (lhs + rhs) : (lhs - rhs);
    }
    return lhs;
  }

  double parseMulDiv() {
    double lhs = parseUnary();
    while (true) {
      skipSpaces();
      if (pos_ >= s_.size()) break;
      char op = s_[pos_];
      if (op != '*' && op != '/') break;
      ++pos_;
      skipSpaces();
      if (pos_ >= s_.size()) break;
      double rhs = parseUnary();
      if (op == '*') {
        lhs *= rhs;
      } else {
        lhs = (rhs == 0.0) ? 0.0 : (lhs / rhs);
      }
    }
    return lhs;
  }

  double parseUnary() {
    skipSpaces();
    if (pos_ < s_.size() && s_[pos_] == '-') {
      ++pos_;
      return -parseUnary();
    }
    if (pos_ < s_.size() && s_[pos_] == '+') {
      ++pos_;
      return parseUnary();
    }
    return parsePrimary();
  }

  double parsePrimary() {
    skipSpaces();
    if (pos_ < s_.size() && s_[pos_] == '(') {
      ++pos_;
      double val = parseAddSub();
      skipSpaces();
      if (pos_ < s_.size() && s_[pos_] == ')') ++pos_;
      return val;
    }

    size_t start = pos_;
    bool seenDot = false;
    while (pos_ < s_.size()) {
      char c = s_[pos_];
      if (std::isdigit(static_cast<unsigned char>(c))) {
        ++pos_;
      } else if (c == '.' && !seenDot) {
        seenDot = true;
        ++pos_;
      } else {
        break;
      }
    }
    if (pos_ == start) return 0.0;
    try {
      return std::stod(s_.substr(start, pos_ - start));
    } catch (...) {
      return 0.0;
    }
  }
};

// ---------- Lightweight JSON Reader (Zero External Deps) ----------

struct SimpleTx {
  std::string type;
  double amount = 0.0;
  std::string categoryId;
  std::string date;
  std::string satisfaction;
  int weekday = 0;  // 0=Sun..6=Sat
};

void skipWs(const std::string& s, size_t& i) {
  while (i < s.size() && std::isspace(static_cast<unsigned char>(s[i]))) ++i;
}

std::string readJsonString(const std::string& s, size_t& i) {
  if (i >= s.size() || s[i] != '"') return "";
  ++i;
  std::string out;
  while (i < s.size()) {
    char c = s[i++];
    if (c == '"') break;
    if (c == '\\' && i < s.size()) {
      char esc = s[i++];
      switch (esc) {
        case '"': out.push_back('"'); break;
        case '\\': out.push_back('\\'); break;
        case '/': out.push_back('/'); break;
        case 'n': out.push_back('\n'); break;
        case 'r': out.push_back('\r'); break;
        case 't': out.push_back('\t'); break;
        default: out.push_back(esc); break;
      }
    } else {
      out.push_back(c);
    }
  }
  return out;
}

double readJsonNumber(const std::string& s, size_t& i) {
  skipWs(s, i);
  size_t start = i;
  while (i < s.size() && (std::isdigit(static_cast<unsigned char>(s[i])) || s[i] == '-' || s[i] == '+' || s[i] == '.' || s[i] == 'e' || s[i] == 'E')) {
    ++i;
  }
  if (i == start) return 0.0;
  try {
    return std::stod(s.substr(start, i - start));
  } catch (...) {
    return 0.0;
  }
}

void skipJsonValue(const std::string& s, size_t& i) {
  skipWs(s, i);
  if (i >= s.size()) return;
  char c = s[i];
  if (c == '"') {
    readJsonString(s, i);
  } else if (c == '{') {
    int depth = 0;
    while (i < s.size()) {
      if (s[i] == '"') {
        readJsonString(s, i);
      } else if (s[i] == '{') {
        ++depth;
        ++i;
      } else if (s[i] == '}') {
        --depth;
        ++i;
        if (depth <= 0) break;
      } else {
        ++i;
      }
    }
  } else if (c == '[') {
    int depth = 0;
    while (i < s.size()) {
      if (s[i] == '"') {
        readJsonString(s, i);
      } else if (s[i] == '[') {
        ++depth;
        ++i;
      } else if (s[i] == ']') {
        --depth;
        ++i;
        if (depth <= 0) break;
      } else {
        ++i;
      }
    }
  } else {
    while (i < s.size() && s[i] != ',' && s[i] != '}' && s[i] != ']') ++i;
  }
}

// Sakamoto's algorithm for weekday (0=Sun..6=Sat)
int computeWeekday(int y, int m, int d) {
  static const int t[] = {0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4};
  if (m < 3) y -= 1;
  return (y + y / 4 - y / 100 + y / 400 + t[m - 1] + d) % 7;
}

int parseWeekdayFromIso(const std::string& iso) {
  if (iso.size() < 10) return 0;
  try {
    int y = std::stoi(iso.substr(0, 4));
    int m = std::stoi(iso.substr(5, 2));
    int d = std::stoi(iso.substr(8, 2));
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return computeWeekday(y, m, d);
    }
  } catch (...) {
  }
  return 0;
}

// ---------- CSV Helpers ----------

std::vector<std::string> parseCsvRow(const std::string& line) {
  std::vector<std::string> cols;
  std::string cur;
  bool inQuotes = false;
  for (size_t i = 0; i < line.size(); ++i) {
    char c = line[i];
    if (inQuotes) {
      if (c == '"' && i + 1 < line.size() && line[i + 1] == '"') {
        cur.push_back('"');
        ++i;
      } else if (c == '"') {
        inQuotes = false;
      } else {
        cur.push_back(c);
      }
    } else {
      if (c == '"') {
        inQuotes = true;
      } else if (c == ',') {
        cols.push_back(trim(cur));
        cur.clear();
      } else {
        cur.push_back(c);
      }
    }
  }
  cols.push_back(trim(cur));
  return cols;
}

bool containsAny(const std::string& haystack, const std::vector<std::string>& needles) {
  for (const auto& n : needles) {
    if (haystack.find(n) != std::string::npos) return true;
  }
  return false;
}

std::string matchCategoryId(const std::string& text, const std::string& type) {
  static const std::vector<std::pair<std::vector<std::string>, std::string>> rules = {
      {{"瑞幸", "星巴克", "库迪", "喜茶", "奈雪", "霸王茶姬", "茶百道", "蜜雪", "咖啡", "奶茶"}, "cat-coffee"},
      {{"美团", "饿了么", "麦当劳", "肯德基", "海底捞", "餐饮", "食堂", "饭", "面", "火锅", "烧烤", "早餐", "午餐", "晚餐", "外卖"}, "cat-food"},
      {{"滴滴", "高德打车", "地铁", "公交", "铁路", "12306", "加油", "停车", "高速", "共享单车", "哈啰", "青桔", "出行"}, "cat-transport"},
      {{"盒马", "沃尔玛", "永辉", "山姆", "便利店", "7-11", "全家", "罗森", "超市", "日用"}, "cat-daily"},
      {{"淘宝", "天猫", "京东", "拼多多", "得物", "优衣库", "ZARA", "服饰", "鞋"}, "cat-shopping"},
      {{"房租", "物业", "电费", "水费", "燃气", "宽带", "话费"}, "cat-housing"},
      {{"电影", "猫眼", "淘票票", "腾讯视频", "爱奇艺", "网易云", "QQ音乐", "Steam", "游戏", "娱乐"}, "cat-fun"},
      {{"医院", "药店", "体检", "医疗", "挂号", "买药"}, "cat-health"},
      {{"课程", "书店", "得到", "知乎", "学习", "教育"}, "cat-study"},
      {{"猫", "狗", "宠物"}, "cat-pet"},
      {{"机票", "酒店", "携程", "飞猪", "民宿", "旅行"}, "cat-travel"},
      {{"Apple", "苹果", "华为", "小米", "数码", "iCloud"}, "cat-digital"},
      {{"健身", "瑜伽", "Keep", "游泳", "运动"}, "cat-fitness"},
  };
  static const std::vector<std::pair<std::vector<std::string>, std::string>> incRules = {
      {{"工资", "薪资", "发薪"}, "inc-salary"},
      {{"奖金", "绩效"}, "inc-bonus"},
      {{"理财", "分红", "利息", "余额宝"}, "inc-invest"},
      {{"红包", "转账收入"}, "inc-redpack"},
      {{"退款", "报销"}, "inc-refund"},
  };

  if (type == "income") {
    for (const auto& r : incRules) {
      if (containsAny(text, r.first)) return r.second;
    }
    return "inc-side";
  }

  for (const auto& r : rules) {
    if (containsAny(text, r.first)) return r.second;
  }
  return "cat-other";
}

std::string normalizeDateTime(const std::string& raw) {
  std::string s = replaceAll(trim(raw), "/", "-");
  // Handle Excel numeric serial dates (e.g. 46357 or 46357.35)
  bool allNumOrDot = !s.empty();
  for (unsigned char c : s) {
    if (!std::isdigit(c) && c != '.') {
      allNumOrDot = false;
      break;
    }
  }
  if (allNumOrDot) {
    try {
      double serial = std::stod(s);
      if (serial > 20000.0 && serial < 90000.0) {
        std::time_t secs = static_cast<std::time_t>((serial - 25569.0) * 86400.0 + 43200.0);
        std::tm* gmt = std::gmtime(&secs);
        if (gmt) {
          std::ostringstream ds;
          ds << (gmt->tm_year + 1900) << "-"
             << std::setw(2) << std::setfill('0') << (gmt->tm_mon + 1) << "-"
             << std::setw(2) << std::setfill('0') << gmt->tm_mday;
          return ds.str();
        }
      }
    } catch (...) {
    }
  }

  size_t sep = s.find(' ');
  if (sep == std::string::npos) sep = s.find('T');
  std::string dStr = (sep == std::string::npos) ? s : s.substr(0, sep);

  std::vector<std::string> dp;
  {
    std::stringstream ss(dStr);
    std::string tok;
    while (std::getline(ss, tok, '-')) dp.push_back(tok);
  }
  if (dp.size() >= 3 && dp[0].size() == 4) {
    std::string mm = (dp[1].size() == 1) ? ("0" + dp[1]) : dp[1].substr(0, 2);
    std::string dd = (dp[2].size() == 1) ? ("0" + dp[2]) : dp[2].substr(0, 2);
    return dp[0] + "-" + mm + "-" + dd;
  }
  return "2026-01-01";
}

double parseAmount(const std::string& raw) {
  std::string clean;
  for (size_t i = 0; i < raw.size(); ++i) {
    unsigned char c = static_cast<unsigned char>(raw[i]);
    if (std::isdigit(c) || c == '.') {
      clean.push_back(static_cast<char>(c));
    }
  }
  if (clean.empty()) return 0.0;
  try {
    return round2(std::stod(clean));
  } catch (...) {
    return 0.0;
  }
}

}  // namespace

double evaluateExpression(const std::string& expr) {
  std::string normalized = replaceAll(expr, "×", "*");
  normalized = replaceAll(normalized, "÷", "/");
  ExprParser parser(normalized);
  return round2(parser.parse());
}

std::string analyzePeriodJson(const std::string& payloadJson) {
  const auto t0 = std::chrono::steady_clock::now();

  std::vector<SimpleTx> txs;
  std::unordered_set<std::string> foodCatIds = {"cat-food", "cat-coffee"};
  std::map<std::string, std::string> catNames;
  double daysSpan = 1.0;

  size_t i = 0;
  skipWs(payloadJson, i);
  if (i < payloadJson.size() && payloadJson[i] == '{') {
    ++i;
    while (i < payloadJson.size()) {
      skipWs(payloadJson, i);
      if (i >= payloadJson.size() || payloadJson[i] == '}') break;
      if (payloadJson[i] == ',') {
        ++i;
        continue;
      }
      std::string key = readJsonString(payloadJson, i);
      skipWs(payloadJson, i);
      if (i < payloadJson.size() && payloadJson[i] == ':') ++i;
      skipWs(payloadJson, i);

      if (key == "daysSpan") {
        daysSpan = std::max(1.0, readJsonNumber(payloadJson, i));
      } else if (key == "foodCategoryIds" && i < payloadJson.size() && payloadJson[i] == '[') {
        ++i;
        while (i < payloadJson.size() && payloadJson[i] != ']') {
          skipWs(payloadJson, i);
          if (payloadJson[i] == '"') {
            foodCatIds.insert(readJsonString(payloadJson, i));
          } else {
            ++i;
          }
        }
        if (i < payloadJson.size() && payloadJson[i] == ']') ++i;
      } else if (key == "categoryNames" && i < payloadJson.size() && payloadJson[i] == '{') {
        ++i;
        while (i < payloadJson.size() && payloadJson[i] != '}') {
          skipWs(payloadJson, i);
          if (payloadJson[i] == ',') {
            ++i;
            continue;
          }
          std::string ck = readJsonString(payloadJson, i);
          skipWs(payloadJson, i);
          if (i < payloadJson.size() && payloadJson[i] == ':') ++i;
          skipWs(payloadJson, i);
          std::string cv = readJsonString(payloadJson, i);
          if (!ck.empty()) catNames[ck] = cv;
        }
        if (i < payloadJson.size() && payloadJson[i] == '}') ++i;
      } else if (key == "transactions" && i < payloadJson.size() && payloadJson[i] == '[') {
        ++i;
        while (i < payloadJson.size() && payloadJson[i] != ']') {
          skipWs(payloadJson, i);
          if (payloadJson[i] == ',') {
            ++i;
            continue;
          }
          if (payloadJson[i] != '{') {
            ++i;
            continue;
          }
          ++i;
          SimpleTx tx;
          while (i < payloadJson.size() && payloadJson[i] != '}') {
            skipWs(payloadJson, i);
            if (payloadJson[i] == ',') {
              ++i;
              continue;
            }
            std::string tk = readJsonString(payloadJson, i);
            skipWs(payloadJson, i);
            if (i < payloadJson.size() && payloadJson[i] == ':') ++i;
            skipWs(payloadJson, i);

            if (tk == "type") tx.type = readJsonString(payloadJson, i);
            else if (tk == "amount") tx.amount = readJsonNumber(payloadJson, i);
            else if (tk == "categoryId") tx.categoryId = readJsonString(payloadJson, i);
            else if (tk == "date") tx.date = readJsonString(payloadJson, i);
            else if (tk == "satisfaction") tx.satisfaction = readJsonString(payloadJson, i);
            else skipJsonValue(payloadJson, i);
          }
          if (i < payloadJson.size() && payloadJson[i] == '}') ++i;
          tx.weekday = parseWeekdayFromIso(tx.date);
          txs.push_back(tx);
        }
        if (i < payloadJson.size() && payloadJson[i] == ']') ++i;
      } else {
        skipJsonValue(payloadJson, i);
      }
    }
  }

  double expense = 0.0;
  double income = 0.0;
  double foodExpense = 0.0;
  int ratedCount = 0;
  int goodCount = 0;
  double impulseTotal = 0.0;
  double weekendSpend = 0.0;
  double weekdayTotals[7] = {0, 0, 0, 0, 0, 0, 0};

  struct SmallBucket {
    int count = 0;
    double total = 0.0;
  };
  std::map<std::string, SmallBucket> smallSpendMap;
  std::map<std::string, double> catTotals;

  for (const auto& tx : txs) {
    if (tx.type == "expense") {
      expense += tx.amount;
      catTotals[tx.categoryId] += tx.amount;
      if (foodCatIds.count(tx.categoryId) > 0) {
        foodExpense += tx.amount;
      }
      if (!tx.satisfaction.empty()) {
        ++ratedCount;
        if (tx.satisfaction == "worth" || tx.satisfaction == "good") ++goodCount;
        if (tx.satisfaction == "impulse" || tx.satisfaction == "regret") impulseTotal += tx.amount;
      }
      if (tx.amount <= 40.0) {
        smallSpendMap[tx.categoryId].count++;
        smallSpendMap[tx.categoryId].total += tx.amount;
      }
      weekdayTotals[tx.weekday] += tx.amount;
      if (tx.weekday == 0 || tx.weekday == 6) weekendSpend += tx.amount;
    } else if (tx.type == "income") {
      income += tx.amount;
    }
  }

  double engel = (expense > 0.0) ? round1((foodExpense / expense) * 100.0) : 0.0;
  std::string engelLabel = "暂无饮食消费";
  if (expense > 0.0) {
    if (engel < 25.0) engelLabel = "极简轻食 · 生活精致分配";
    else if (engel <= 40.0) engelLabel = "健康均衡 · 黄金恩格尔区间";
    else if (engel <= 55.0) engelLabel = "烟火吃货 · 美食是最好的治愈";
    else engelLabel = "干饭王者 · 民以食为天";
  }

  int worthRate = (ratedCount > 0) ? static_cast<int>(std::round((static_cast<double>(goodCount) / ratedCount) * 100.0)) : -1;

  // Latte factor
  std::string latteCatId;
  int latteCount = 0;
  double latteTotal = 0.0;
  for (const auto& kv : smallSpendMap) {
    if (kv.second.count >= 3 && kv.second.total > latteTotal) {
      latteCatId = kv.first;
      latteCount = kv.second.count;
      latteTotal = kv.second.total;
    }
  }

  static const char* weekdayNames[7] = {"周日", "周一", "周二", "周三", "周四", "周五", "周六"};
  int peakIdx = 0;
  for (int w = 1; w < 7; ++w) {
    if (weekdayTotals[w] > weekdayTotals[peakIdx]) peakIdx = w;
  }
  std::string peakWeekday = (expense > 0.0) ? weekdayNames[peakIdx] : "暂无";

  std::string topCatId;
  double topCatAmt = 0.0;
  for (const auto& kv : catTotals) {
    if (kv.second > topCatAmt) {
      topCatAmt = kv.second;
      topCatId = kv.first;
    }
  }

  std::string personaTitle = "均衡流光生活家";
  std::string personaEmoji = "✨";
  if (expense <= 0.0) {
    personaTitle = "静谧攒钱观察者";
    personaEmoji = "🌙";
  } else if (worthRate >= 80) {
    personaTitle = "人间清醒理智派";
    personaEmoji = "💎";
  } else if (engel >= 45.0) {
    personaTitle = "城市美食鉴赏家";
    personaEmoji = "🍜";
  } else if ((weekendSpend / expense) >= 0.42) {
    personaTitle = "周末松弛享乐派";
    personaEmoji = "🎡";
  } else if (topCatId == "cat-study") {
    personaTitle = "自我投资成长派";
    personaEmoji = "📚";
  }

  const auto t1 = std::chrono::steady_clock::now();
  const auto us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

  std::ostringstream out;
  out << std::fixed << std::setprecision(2);
  out << "{";
  out << "\"expense\":" << round2(expense) << ",";
  out << "\"income\":" << round2(income) << ",";
  out << "\"balance\":" << round2(income - expense) << ",";
  out << "\"count\":" << txs.size() << ",";
  out << "\"avgDailyExpense\":" << round2(expense / daysSpan) << ",";
  out << "\"engelCoefficient\":" << round1(engel) << ",";
  out << "\"engelLabel\":\"" << jsonEscape(engelLabel) << "\",";
  out << "\"worthRate\":" << worthRate << ",";
  out << "\"impulseTotal\":" << round2(impulseTotal) << ",";
  out << "\"peakWeekday\":\"" << jsonEscape(peakWeekday) << "\",";
  out << "\"personaTitle\":\"" << jsonEscape(personaTitle) << "\",";
  out << "\"personaEmoji\":\"" << jsonEscape(personaEmoji) << "\",";
  if (!latteCatId.empty()) {
    std::string lName = catNames.count(latteCatId) ? catNames[latteCatId] : latteCatId;
    long annual = std::lround(latteTotal * (365.0 / daysSpan));
    out << "\"latteFactor\":{\"label\":\"" << jsonEscape(lName) << "\",\"count\":" << latteCount
        << ",\"total\":" << round2(latteTotal) << ",\"annualProjection\":" << annual << "},";
  } else {
    out << "\"latteFactor\":null,";
  }
  out << "\"engineTimeUs\":" << us;
  out << "}";
  return out.str();
}

std::string parseSmartCsvToJson(const std::string& csvText) {
  std::string text = csvText;
  if (text.size() >= 3 && static_cast<unsigned char>(text[0]) == 0xEF &&
      static_cast<unsigned char>(text[1]) == 0xBB && static_cast<unsigned char>(text[2]) == 0xBF) {
    text = text.substr(3);
  }

  std::vector<std::string> lines;
  {
    std::stringstream ss(text);
    std::string line;
    while (std::getline(ss, line)) {
      std::string t = trim(line);
      if (!t.empty()) lines.push_back(t);
    }
  }

  int headerIdx = -1;
  std::string source = "generic";
  size_t limit = std::min<size_t>(lines.size(), 80);
  for (size_t i = 0; i < limit; ++i) {
    const std::string& l = lines[i];
    if (l.find("交易时间") != std::string::npos && l.find("收/支") != std::string::npos &&
        (l.find("交易类型") != std::string::npos || l.find("当前状态") != std::string::npos ||
         l.find("支付方式") != std::string::npos)) {
      headerIdx = static_cast<int>(i);
      source = "wechat";
      break;
    }
    if ((l.find("交易时间") != std::string::npos || l.find("交易创建时间") != std::string::npos ||
         l.find("付款时间") != std::string::npos) &&
        (l.find("收/支") != std::string::npos || l.find("资金状态") != std::string::npos)) {
      headerIdx = static_cast<int>(i);
      source = "alipay";
      break;
    }
    if ((l.find("日期") != std::string::npos || l.find("时间") != std::string::npos) &&
        l.find("类型") != std::string::npos && l.find("金额") != std::string::npos) {
      headerIdx = static_cast<int>(i);
      source = "lumiledger";
      break;
    }
  }

  if (headerIdx < 0) {
    return "{\"source\":\"generic\",\"skipped\":" + std::to_string(lines.size()) + ",\"transactions\":[]}";
  }

  std::vector<std::string> headers = parseCsvRow(lines[headerIdx]);
  auto idxOf = [&](const std::vector<std::string>& keys) -> int {
    for (const auto& k : keys) {
      for (size_t c = 0; c < headers.size(); ++c) {
        if (headers[c].find(k) != std::string::npos) return static_cast<int>(c);
      }
    }
    return -1;
  };

  int dateCol = idxOf({"交易时间", "交易创建时间", "付款时间", "日期", "时间"});
  int typeCol = idxOf({"收/支", "资金状态", "类型"});
  int amtCol = idxOf({"金额(元)", "金额（元）", "金额"});
  int catCol = idxOf({"交易分类", "交易类型", "分类"});
  int counterpartyCol = idxOf({"交易对方", "商户"});
  int itemCol = idxOf({"商品说明", "商品名称", "商品", "备注"});
  int accCol = idxOf({"收/付款方式", "支付方式", "账户"});
  int statusCol = idxOf({"交易状态", "当前状态"});

  auto getCol = [](const std::vector<std::string>& row, int idx) -> std::string {
    if (idx < 0 || static_cast<size_t>(idx) >= row.size()) return "";
    return row[idx];
  };

  std::ostringstream out;
  out << std::fixed << std::setprecision(2);
  out << "{\"source\":\"" << source << "\",\"transactions\":[";

  int skipped = 0;
  bool first = true;
  for (size_t i = static_cast<size_t>(headerIdx) + 1; i < lines.size(); ++i) {
    std::vector<std::string> cols = parseCsvRow(lines[i]);
    if (cols.size() < 3) {
      ++skipped;
      continue;
    }

    std::string status = getCol(cols, statusCol);
    if (!status.empty() &&
        (status.find("交易关闭") != std::string::npos ||
         status.find("已全额退款") != std::string::npos ||
         status.find("已撤销") != std::string::npos)) {
      ++skipped;
      continue;
    }

    std::string rawType = getCol(cols, typeCol);
    std::string txType;
    if (rawType.find("支出") != std::string::npos) txType = "expense";
    else if (rawType.find("收入") != std::string::npos) txType = "income";
    else {
      ++skipped;
      continue;
    }

    double amount = parseAmount(getCol(cols, amtCol));
    if (amount <= 0.0) {
      ++skipped;
      continue;
    }

    std::string dt = normalizeDateTime(getCol(cols, dateCol));
    std::string cp = getCol(cols, counterpartyCol);
    std::string it = getCol(cols, itemCol);
    std::string note;
    if (!cp.empty() && cp != "/" && cp != "-") note = cp;
    if (!it.empty() && it != "/" && it != "-" && it != cp) {
      if (!note.empty()) note += " · ";
      note += it;
    }
    if (note.empty()) note = "账单导入";

    std::string hint = getCol(cols, catCol) + " " + note;
    std::string categoryId = matchCategoryId(hint, txType);
    std::string accHint = getCol(cols, accCol);

    if (!first) out << ",";
    first = false;
    out << "{";
    out << "\"type\":\"" << txType << "\",";
    out << "\"amount\":" << amount << ",";
    out << "\"categoryId\":\"" << categoryId << "\",";
    out << "\"date\":\"" << jsonEscape(dt) << "\",";
    out << "\"note\":\"" << jsonEscape(note) << "\",";
    out << "\"accountHint\":\"" << jsonEscape(accHint) << "\"";
    out << "}";
  }

  out << "],\"skipped\":" << skipped << "}";
  return out.str();
}

std::string computeFnv1aChecksum(const std::string& data) {
  uint64_t hash = 14695981039346656037ULL;
  for (unsigned char c : data) {
    hash ^= static_cast<uint64_t>(c);
    hash *= 1099511628211ULL;
  }
  std::ostringstream oss;
  oss << std::hex << std::setw(16) << std::setfill('0') << hash;
  return oss.str();
}

std::string getEngineInfoJson(const std::string& abi) {
  std::ostringstream oss;
  oss << "{"
      << "\"engine\":\"LumiLedger C++17 Native Core\","
      << "\"cppStandard\":" << __cplusplus << ","
      << "\"abi\":\"" << jsonEscape(abi) << "\","
      << "\"version\":\"1.0.0\""
      << "}";
  return oss.str();
}

}  // namespace lumiledger
