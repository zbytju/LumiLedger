package com.lumiledger.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LumiCppEngine")
public class LumiCppEnginePlugin extends Plugin {

    @PluginMethod
    public void getEngineInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("json", NativeLedgerBridge.nativeGetEngineInfo());
        call.resolve(ret);
    }

    @PluginMethod
    public void evaluateExpression(PluginCall call) {
        String expr = call.getString("expr", "");
        double result = NativeLedgerBridge.nativeEvaluateExpression(expr);
        JSObject ret = new JSObject();
        ret.put("result", result);
        call.resolve(ret);
    }

    @PluginMethod
    public void analyzePeriod(PluginCall call) {
        String payloadJson = call.getString("payloadJson", "{}");
        String json = NativeLedgerBridge.nativeAnalyzePeriod(payloadJson);
        JSObject ret = new JSObject();
        ret.put("json", json);
        call.resolve(ret);
    }

    @PluginMethod
    public void parseSmartCsv(PluginCall call) {
        String csvText = call.getString("csvText", "");
        String json = NativeLedgerBridge.nativeParseCsv(csvText);
        JSObject ret = new JSObject();
        ret.put("json", json);
        call.resolve(ret);
    }

    @PluginMethod
    public void computeChecksum(PluginCall call) {
        String data = call.getString("data", "");
        String checksum = NativeLedgerBridge.nativeComputeChecksum(data);
        JSObject ret = new JSObject();
        ret.put("checksum", checksum);
        call.resolve(ret);
    }
}
