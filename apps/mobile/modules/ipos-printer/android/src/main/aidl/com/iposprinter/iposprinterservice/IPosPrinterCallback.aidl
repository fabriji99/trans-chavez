package com.iposprinter.iposprinterservice;

// Interfaz del servicio de impresión de los POS "iPos" (leída del APK del Q3P, v4.1).
interface IPosPrinterCallback {
    oneway void onRunResult(boolean isSuccess);
    oneway void onReturnString(String result);
}
