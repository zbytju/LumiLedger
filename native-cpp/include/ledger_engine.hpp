#pragma once

#include <string>

namespace lumiledger {

/**
 * Evaluates a math expression (+, -, *, /, ×, ÷, unary minus, parentheses)
 * using a recursive-descent parser and returns result rounded to 2 decimal places.
 * Division by zero returns 0.0 safely.
 */
double evaluateExpression(const std::string& expr);

/**
 * Parses a JSON payload containing transactions & food category IDs and returns
 * computed totals, Engel's coefficient, satisfaction worth rate, impulse total,
 * latte factor insight, peak weekday, dynamic persona, and execution time in us.
 */
std::string analyzePeriodJson(const std::string& payloadJson);

/**
 * Parses WeChat Pay, Alipay, or LumiLedger CSV text, strips currency symbols,
 * matches category IDs via keyword rules, and outputs clean JSON.
 */
std::string parseSmartCsvToJson(const std::string& csvText);

/**
 * Computes a 64-bit FNV-1a hex checksum for backup integrity verification.
 */
std::string computeFnv1aChecksum(const std::string& data);

/**
 * Returns JSON metadata about the compiled C++17 engine and ABI.
 */
std::string getEngineInfoJson(const std::string& abi);

}  // namespace lumiledger
