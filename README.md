# 流光记账 (LumiLedger)

兼具**液态毛玻璃美学**、**C++17 原生 NDK 加速引擎**与 **AI 大模型每日财务洞察** 的现代 Android 本地记账应用。

- **包名**：`com.lumiledger.app`
- **当前版本**：`v2.4.3`（Android 8.0+）
- **技术栈**：React 19 · TypeScript · Vite 6 · Tailwind CSS · Capacitor 9 · Android NDK C++17 (`liblumiledger_core.so`)

---

## 核心特性

1. **AI 大模型每日财务洞察**
   - 自由接入 DeepSeek、OpenAI GPT、Google Gemini、Claude 或任意 OpenAI 兼容接口。
   - 每天首次打开自动生成**月、季、年**三周期消费洞察报告（消费画像、健康评分、风险预警与省钱建议）。
   - 进行中的周/月/季/年统计自动以期末预估总支出对比上期（较上期环比与分类涨跌更贴合真实消费节奏），已完成历史周期与日视图仍按实际支出对比。
   - 支持异常中断检测与同步状态/时间回溯；仅发送脱敏统计汇总，API Key 严守本机。
2. **C++17 原生 NDK 加速核心**
   - 独立编译 `arm64-v8a` / `armeabi-v7a` / `x86_64` 原生共享库 `liblumiledger_core.so`，为多周期汇总与海量流水统计提供原生级计算性能。
3. **4 套液态毛玻璃主题 & 流畅手势交互**
   - 内置「晨曦极光 / 薄荷清风 / 暖阳蜜桃 / 暗夜星云」四套沉浸主题。
   - 支持横向滑动切页、日视图联动、拖拽排序以及破坏性操作二次确认与撤销。
4. **账单导入 & 多格式统计报告导出**
   - 智能识别微信支付（`.xlsx` / `.csv`）、支付宝（`.csv`）与标准 CSV 账单。
   - 一键导出明细与多维统计汇总报告为 **PNG 长图 / PDF / Excel**（可选包含 AI 分析结论）。
5. **本地优先与多币种资产管理**
   - 纯本地存储（IndexedDB + LocalStorage 双写镜像），零广告、免注册。
   - 支持 11 种主流币种与实时汇率换算、多账户筛选、心愿单储蓄目标、4 位应用安全锁及 WebDAV 云备份（坚果云 / Nextcloud）。

---

## 本地构建指南

### 环境要求
- Node.js 20+
- JDK 21 & Android SDK（含 NDK `27.3.13750724` 与 CMake `3.22.1`）

### 编译与同步
```bash
npm install
npm run build
npx cap sync android
```

### 打包 Android APK
```bash
cd android
# 编译 Debug 包
./gradlew assembleDebug

# 编译正式签名 Release 包（需在 android/ 目录下自行创建 keystore.properties）
./gradlew assembleRelease
```

`android/keystore.properties` 示例（已加入 `.gitignore`，切勿提交）：
```properties
storeFile=../your-release.keystore
storePassword=your_store_password
keyAlias=your_key_alias
keyPassword=your_key_password
```

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
