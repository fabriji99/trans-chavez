package expo.modules.iposprinter

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import android.util.Base64
import com.iposprinter.iposprinterservice.IPosPrinterCallback
import com.iposprinter.iposprinterservice.IPosPrinterService
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Impresora térmica integrada de los POS "iPos" (Q3P y similares).
 * Se conecta al servicio del sistema com.iposprinter.iposprinterservice por AIDL.
 * Devuelve textos: "ok", "no_service", "no_paper" o "error: ...".
 */
class IposPrinterModule : Module() {
  private val lock = Any()

  @Volatile
  private var service: IPosPrinterService? = null
  private var connection: ServiceConnection? = null

  private fun connect(): IPosPrinterService? = synchronized(lock) {
    service?.let { if (it.asBinder().isBinderAlive) return it }
    val ctx = appContext.reactContext ?: return null

    connection?.let { runCatching { ctx.unbindService(it) } }
    connection = null
    service = null

    val latch = CountDownLatch(1)
    val conn = object : ServiceConnection {
      override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
        service = IPosPrinterService.Stub.asInterface(binder)
        latch.countDown()
      }

      override fun onServiceDisconnected(name: ComponentName?) {
        service = null
      }
    }
    val intent = Intent().apply {
      setPackage(SERVICE_PACKAGE)
      action = SERVICE_ACTION
    }
    val bound = try {
      ctx.bindService(intent, conn, Context.BIND_AUTO_CREATE)
    } catch (e: Exception) {
      false
    }
    if (!bound) return null
    connection = conn
    latch.await(4, TimeUnit.SECONDS)
    return service
  }

  /** Callback que espera a que el servicio termine (máx. `waitMs`). */
  private class Waiter : IPosPrinterCallback.Stub() {
    val latch = CountDownLatch(1)

    @Volatile
    var success = true

    override fun onRunResult(isSuccess: Boolean) {
      success = isSuccess
      latch.countDown()
    }

    override fun onReturnString(result: String?) {}

    fun await(waitMs: Long) = latch.await(waitMs, TimeUnit.MILLISECONDS)
  }

  override fun definition() = ModuleDefinition {
    Name("IposPrinter")

    // ¿Existe el servicio de impresión en este equipo?
    AsyncFunction("isAvailable") {
      connect() != null
    }

    // Imprime bytes ESC/POS (recibidos en base64).
    AsyncFunction("printRaw") { base64: String ->
      val s = connect() ?: return@AsyncFunction "no_service"
      try {
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        // Estado 1 = sin papel (según el SDK de iPos).
        if (s.printerStatus == 1) return@AsyncFunction "no_paper"
        val init = Waiter()
        s.printerInit(init)
        init.await(2000)
        val raw = Waiter()
        s.printRawData(bytes, raw)
        raw.await(10000)
        val flush = Waiter()
        s.printerPerformPrint(60, flush)
        flush.await(10000)
        if (raw.success) "ok" else "error: el servicio rechazó los datos"
      } catch (e: Exception) {
        "error: ${e.message}"
      }
    }

    // Respaldo: imprime texto plano línea por línea.
    AsyncFunction("printLines") { lines: List<String> ->
      val s = connect() ?: return@AsyncFunction "no_service"
      try {
        if (s.printerStatus == 1) return@AsyncFunction "no_paper"
        val init = Waiter()
        s.printerInit(init)
        init.await(2000)
        for (line in lines) {
          val w = Waiter()
          s.printText(line + "\n", w)
          w.await(5000)
        }
        val flush = Waiter()
        s.printerPerformPrint(100, flush)
        flush.await(10000)
        "ok"
      } catch (e: Exception) {
        "error: ${e.message}"
      }
    }
  }

  companion object {
    const val SERVICE_PACKAGE = "com.iposprinter.iposprinterservice"
    const val SERVICE_ACTION = "com.iposprinter.iposprinterservice.IPosPrintService"
  }
}
