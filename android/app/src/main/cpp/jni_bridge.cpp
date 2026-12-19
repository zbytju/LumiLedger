#include <jni.h>
#include <string>
#include "ledger_engine.hpp"

#if defined(__aarch64__)
static constexpr const char* kAbiName = "arm64-v8a";
#elif defined(__arm__)
static constexpr const char* kAbiName = "armeabi-v7a";
#elif defined(__x86_64__)
static constexpr const char* kAbiName = "x86_64";
#elif defined(__i386__)
static constexpr const char* kAbiName = "x86";
#else
static constexpr const char* kAbiName = "unknown";
#endif

static std::string jstringToStdString(JNIEnv* env, jstring jstr) {
  if (!jstr) return "";
  const char* chars = env->GetStringUTFChars(jstr, nullptr);
  if (!chars) return "";
  std::string out(chars);
  env->ReleaseStringUTFChars(jstr, chars);
  return out;
}

extern "C" {

JNIEXPORT jstring JNICALL
Java_com_lumiledger_app_NativeLedgerBridge_nativeGetEngineInfo(JNIEnv* env, jclass /*clazz*/) {
  std::string json = lumiledger::getEngineInfoJson(kAbiName);
  return env->NewStringUTF(json.c_str());
}

JNIEXPORT jdouble JNICALL
Java_com_lumiledger_app_NativeLedgerBridge_nativeEvaluateExpression(JNIEnv* env, jclass /*clazz*/, jstring expr) {
  std::string s = jstringToStdString(env, expr);
  return static_cast<jdouble>(lumiledger::evaluateExpression(s));
}

JNIEXPORT jstring JNICALL
Java_com_lumiledger_app_NativeLedgerBridge_nativeAnalyzePeriod(JNIEnv* env, jclass /*clazz*/, jstring payloadJson) {
  std::string payload = jstringToStdString(env, payloadJson);
  std::string result = lumiledger::analyzePeriodJson(payload);
  return env->NewStringUTF(result.c_str());
}

JNIEXPORT jstring JNICALL
Java_com_lumiledger_app_NativeLedgerBridge_nativeParseCsv(JNIEnv* env, jclass /*clazz*/, jstring csvText) {
  std::string csv = jstringToStdString(env, csvText);
  std::string result = lumiledger::parseSmartCsvToJson(csv);
  return env->NewStringUTF(result.c_str());
}

JNIEXPORT jstring JNICALL
Java_com_lumiledger_app_NativeLedgerBridge_nativeComputeChecksum(JNIEnv* env, jclass /*clazz*/, jstring data) {
  std::string s = jstringToStdString(env, data);
  std::string checksum = lumiledger::computeFnv1aChecksum(s);
  return env->NewStringUTF(checksum.c_str());
}

}  // extern "C"
