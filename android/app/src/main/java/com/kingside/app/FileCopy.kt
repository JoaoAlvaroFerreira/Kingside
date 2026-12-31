package com.kingside.app

import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread

/**
 * Copies a file of any size into a document the user picked. Expo can only write such a document
 * from a string, which needs the whole file in memory at once.
 */
class FileCopyModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  override fun getName() = "FileCopy"

  @ReactMethod
  fun copyToDocument(from: String, to: String, promise: Promise) {
    thread(name = "FileCopy") {
      try {
        val source = File(requireNotNull(Uri.parse(from).path))
        val output = context.contentResolver.openOutputStream(Uri.parse(to), "w")
            ?: throw IOException("The chosen folder cannot be written to.")
        val copied = source.inputStream().use { input -> output.use { input.copyTo(it, BUFFER_BYTES) } }
        if (copied != source.length()) throw IOException("Only part of the file was copied.")
        promise.resolve(null)
      } catch (e: Throwable) {
        promise.reject("FILE_COPY", e.message ?: e.toString(), e)
      }
    }
  }

  private companion object {
    const val BUFFER_BYTES = 1 shl 20
  }
}

class FileCopyPackage : ReactPackage {
  @Deprecated("Legacy architecture")
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(FileCopyModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}
