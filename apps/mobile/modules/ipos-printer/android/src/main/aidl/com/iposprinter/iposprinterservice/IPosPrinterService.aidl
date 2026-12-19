package com.iposprinter.iposprinterservice;

import android.graphics.Bitmap;
import com.iposprinter.iposprinterservice.IPosPrinterCallback;

// Interfaz del servicio de impresión de los POS "iPos" (leída del APK del Q3P, v4.1).
// NO reordenar: el orden de los métodos define los códigos de transacción 1..22.
interface IPosPrinterService {
    int getPrinterStatus();                                                              // 1
    void printerInit(in IPosPrinterCallback callback);                                   // 2
    void setPrinterPrintDepth(int depth, in IPosPrinterCallback callback);               // 3
    void setPrinterPrintFontType(String typeface, in IPosPrinterCallback callback);      // 4
    void setPrinterPrintFontSize(int fontsize, in IPosPrinterCallback callback);         // 5
    void setPrinterPrintAlignment(int alignment, in IPosPrinterCallback callback);       // 6
    void printerFeedLines(int lines, in IPosPrinterCallback callback);                   // 7
    void printBlankLines(int lines, int height, in IPosPrinterCallback callback);        // 8
    void printText(String text, in IPosPrinterCallback callback);                        // 9
    void printSpecifiedTypeText(String text, String typeface, int fontsize, in IPosPrinterCallback callback); // 10
    void PrintSpecFormatText(String text, String typeface, int fontsize, int alignment, in IPosPrinterCallback callback); // 11
    void printColumnsText(in String[] colsTextArr, in int[] colsWidthArr, in int[] colsAlign, int isContinuousPrint, in IPosPrinterCallback callback); // 12
    void printBitmap(int alignment, int bitmapSize, in Bitmap mBitmap, in IPosPrinterCallback callback); // 13
    void printBarCode(String data, int symbology, int height, int width, int textposition, in IPosPrinterCallback callback); // 14
    void printQRCode(String data, int modulesize, int mErrorCorrectionLevel, in IPosPrinterCallback callback); // 15
    void printRawData(in byte[] rawPrintData, in IPosPrinterCallback callback);          // 16
    void sendUserCMDData(in byte[] data, in IPosPrinterCallback callback);               // 17
    void printerPerformPrint(int feedlines, in IPosPrinterCallback callback);            // 18
    void sendUserTSPLInstruction(String data, in IPosPrinterCallback callback);          // 19
    void printerSetInstructionMode(int mode, in IPosPrinterCallback callback);           // 20
    int getPrintInstructionMode();                                                       // 21
    void printerRunToNextLabel();                                                        // 22
}
