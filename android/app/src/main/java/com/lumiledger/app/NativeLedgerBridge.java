package com.lumiledger.app;

public final class NativeLedgerBridge {
    static {
        System.loadLibrary("lumiledger_core");
    }

    private NativeLedgerBridge() {}

    public static native String nativeGetEngineInfo();

    public static native double nativeEvaluateExpression(String expr);

    public static native String nativeAnalyzePeriod(String payloadJson);

    public static native String nativeParseCsv(String csvText);

    public static native String nativeComputeChecksum(String data);
}
