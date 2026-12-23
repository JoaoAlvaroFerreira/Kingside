package com.kingside.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.BufferedReader
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

/**
 * Runs the Maia program (cpp/maia) in its own process: one line in, one line out. It is AGPL,
 * so it must never be loaded into the app itself.
 */
class MaiaModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private class Engine(val process: Process) {
    val output: BufferedReader = process.inputStream.bufferedReader()
  }

  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var engine: Engine? = null

  override fun getName() = "Maia"

  override fun invalidate() {
    stop()
    worker.shutdown()
    super.invalidate()
  }

  @ReactMethod
  fun predict(request: String, promise: Promise) {
    worker.execute {
      try {
        val answer = try {
          ask(request)
        } catch (e: IOException) {
          // Android may have killed the process since the last move
          stop()
          ask(request)
        }
        promise.resolve(answer)
      } catch (e: IOException) {
        stop()
        promise.reject("maia_failed", e)
      }
    }
  }

  @ReactMethod
  fun stop() {
    engine?.process?.destroy()
    engine = null
  }

  private fun ask(request: String): String {
    val running = engine ?: start().also { engine = it }
    running.process.outputStream.apply {
      write("$request\n".toByteArray())
      flush()
    }
    return running.output.readLine() ?: throw IOException("Maia stopped")
  }

  private fun start(): Engine {
    val program = File(context.applicationInfo.nativeLibraryDir, "libmaia.so")
    val started = Engine(ProcessBuilder(program.path).start())
    context.assets.open("maia3-5m.bin").use { it.copyTo(started.process.outputStream) }
    return started
  }
}

class MaiaPackage : ReactPackage {
  @Deprecated("Legacy architecture")
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(MaiaModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}
