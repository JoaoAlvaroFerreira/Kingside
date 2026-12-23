package com.kingside.app

import android.media.AudioAttributes
import android.media.SoundPool
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/**
 * Plays on the game stream: it follows the media volume and, as SoundPool never requests
 * audio focus, leaves the user's music playing. The sonification stream was tried first,
 * but it follows the ring/notification volume, which phones commonly keep at zero.
 */
class LineCompleteSoundModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private val pool = SoundPool.Builder()
      .setMaxStreams(1)
      .setAudioAttributes(AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_GAME)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build())
      .build()
  // Loading is asynchronous, so it starts with the module rather than with the first ding
  private val sound = pool.load(context, R.raw.line_complete, 1)

  override fun getName() = "LineCompleteSound"

  override fun invalidate() {
    pool.release()
    super.invalidate()
  }

  @ReactMethod
  fun play() {
    pool.play(sound, 1f, 1f, 1, 0, 1f)
  }
}

class LineCompleteSoundPackage : ReactPackage {
  @Deprecated("Legacy architecture")
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(LineCompleteSoundModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}
