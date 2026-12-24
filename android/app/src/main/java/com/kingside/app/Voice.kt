package com.kingside.app

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/** The phone's own text to speech and speech recognition. */
class VoiceModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

  // Everything below is touched on the main thread only, except `speaking`
  private var tts: TextToSpeech? = null
  private var ready: Boolean? = null
  private val waiting = mutableListOf<(TextToSpeech?) -> Unit>()
  private val speaking = ConcurrentHashMap<String, Promise>()
  private val probes = mutableMapOf<String, (Boolean) -> Unit>()
  private val handler = Handler(Looper.getMainLooper())
  private var utterances = 0

  private var recognizer: SpeechRecognizer? = null
  private var listening: Promise? = null
  // Android asks the user before downloading; once per run is enough
  private var offeredDownload = false

  override fun getName() = "KingsideVoice"

  override fun invalidate() {
    UiThreadUtil.runOnUiThread {
      tts?.shutdown()
      recognizer?.destroy()
    }
    super.invalidate()
  }

  /** Starts the speech service on first use, which can take a second or two. */
  private fun withTts(action: (TextToSpeech?) -> Unit) = UiThreadUtil.runOnUiThread {
    when (ready) {
      true -> action(tts)
      false -> action(null)
      null -> {
        waiting.add(action)
        if (tts == null) tts = TextToSpeech(context) { status ->
          UiThreadUtil.runOnUiThread { started(status == TextToSpeech.SUCCESS) }
        }
      }
    }
  }

  private fun started(ok: Boolean) {
    ready = ok
    if (ok) tts?.apply {
      setAudioAttributes(AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build())
      setOnUtteranceProgressListener(object : UtteranceProgressListener() {
        override fun onStart(id: String) {}
        override fun onDone(id: String) = if (id.startsWith(PROBE)) probed(id, true) else finish(id)
        override fun onStop(id: String, interrupted: Boolean) =
            if (id.startsWith(PROBE)) probed(id, false) else finish(id)
        @Deprecated("Deprecated in Java")
        override fun onError(id: String) =
            if (id.startsWith(PROBE)) probed(id, false) else finish(id)
      })
    }
    waiting.forEach { it(if (ok) tts else null) }
    waiting.clear()
  }

  @Suppress("DEPRECATION")
  private fun finish(id: String) {
    speaking.remove(id)?.resolve(null)
    if (speaking.isEmpty()) audio.abandonAudioFocus(null)
  }

  @ReactMethod
  fun voices(promise: Promise) = withTts { tts ->
    val list = Arguments.createArray()
    // Some engines throw or answer null while their data is missing
    val voices = try { tts?.voices } catch (e: Exception) { null }
    voices.orEmpty()
        .filter { it.locale.language == "en" && !it.isNetworkConnectionRequired }
        .filter { TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty() }
        .forEach {
          list.pushMap(Arguments.createMap().apply {
            putString("name", it.name)
            putString("country", it.locale.country)
            putInt("quality", it.quality)
          })
        }
    promise.resolve(list)
  }

  /**
   * What each voice really sounds like, as a hash of one phrase it renders to a file. A phone
   * lists voices it has no data for and quietly speaks with another one instead; those
   * hash the same. Null for a voice that could not be tried.
   */
  @ReactMethod
  fun soundOf(names: ReadableArray, promise: Promise) = withTts { tts ->
    val voices = try { tts?.voices.orEmpty().associateBy { it.name } } catch (e: Exception) { emptyMap() }
    val sounds = Arguments.createMap()
    val left = names.toArrayList().map { it.toString() }.toMutableList()

    fun next() {
      val name = left.removeFirstOrNull()
      if (name == null) { promise.resolve(sounds); return }
      val voice = voices[name]
      val file = File(context.cacheDir, "voice-probe.wav")
      val id = "$PROBE${utterances++}"
      // Answered by the listener or by the timeout, whichever comes first
      val answer = { ok: Boolean ->
        if (probes.remove(id) != null) {
          sounds.putString(name, if (ok && file.length() > 0) hash(file) else null)
          file.delete()
          next()
        }
      }
      probes[id] = answer
      if (tts == null || voice == null) { answer(false); return }
      tts.voice = voice
      tts.setSpeechRate(1f)
      if (tts.synthesizeToFile(PROBE_TEXT, null, file, id) != TextToSpeech.SUCCESS) answer(false)
      else handler.postDelayed({ answer(false) }, PROBE_TIMEOUT_MS)
    }
    next()
  }

  private fun probed(id: String, ok: Boolean) {
    handler.post { probes[id]?.invoke(ok) }
  }

  private fun hash(file: File) = MessageDigest.getInstance("MD5").digest(file.readBytes())
      .joinToString("") { "%02x".format(it) }

  @ReactMethod
  fun speak(text: String, voice: String?, rate: Double, promise: Promise) =
      say(text, voice, rate, promise, retry = true)

  @Suppress("DEPRECATION")
  private fun say(
      text: String, voice: String?, rate: Double, promise: Promise, retry: Boolean
  ) { withTts { tts ->
    if (tts == null) {
      promise.reject("no_speech", "This phone has no text to speech")
      return@withTts
    }
    val chosen = try { tts.voices?.find { it.name == voice } } catch (e: Exception) { null }
    if (chosen != null) tts.voice = chosen else tts.language = Locale.US
    tts.setSpeechRate(rate.toFloat())
    val id = "kingside-${utterances++}"
    speaking[id] = promise
    // Lowers the user's music while speaking
    audio.requestAudioFocus(null, AudioManager.STREAM_MUSIC,
        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
    if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.SUCCESS) {
      watch(id)
    } else if (retry) {
      // Android stops or loses the speech service on its own; a new connection starts it again
      speaking.remove(id)
      tts.shutdown()
      this.tts = null
      ready = null
      say(text, voice, rate, promise, retry = false)
    } else {
      finish(id)
    }
  } }

  /** A service that dies while speaking never reports the end, so nobody would stop waiting. */
  private fun watch(id: String) {
    handler.postDelayed({
      if (speaking.containsKey(id)) {
        if (tts?.isSpeaking == true) watch(id) else finish(id)
      }
    }, WATCH_MS)
  }

  @ReactMethod
  fun stopSpeaking() = UiThreadUtil.runOnUiThread { tts?.stop() }

  @ReactMethod
  fun listen(hints: ReadableArray, promise: Promise) = UiThreadUtil.runOnUiThread {
    // The microphone would otherwise hear the app
    tts?.stop()
    endListening { it.resolve(heard(emptyList(), true)) }

    val onDevice = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
    if (!onDevice && !SpeechRecognizer.isRecognitionAvailable(context)) {
      promise.reject("no_recognizer", "This phone has no speech recognition")
      return@runOnUiThread
    }

    val phrases = ArrayList(hints.toArrayList().map { it.toString() })
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
        .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, phrases)
    }

    listening = promise
    startRecognizer(intent, onDevice)
  }

  private fun startRecognizer(intent: Intent, onDevice: Boolean) {
    recognizer = (if (onDevice) SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
        else SpeechRecognizer.createSpeechRecognizer(context)).apply {
      setRecognitionListener(object : RecognitionListener {
        override fun onResults(results: Bundle) {
          val texts = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
          endListening { it.resolve(heard(texts.orEmpty(), onDevice)) }
        }

        override fun onError(error: Int) {
          if (onDevice && isMissingLanguage(error) &&
              SpeechRecognizer.isRecognitionAvailable(context)) {
            if (!offeredDownload && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              offeredDownload = true
              recognizer?.triggerModelDownload(intent)
            }
            recognizer?.destroy()
            startRecognizer(intent, onDevice = false)
            return
          }
          endListening {
            when {
              error == SpeechRecognizer.ERROR_NO_MATCH ||
                  error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
                it.resolve(heard(emptyList(), onDevice))
              isMissingLanguage(error) ->
                it.reject("no_language", "English speech recognition is not installed on this phone")
              else -> it.reject("recognizer_$error", "Speech recognition failed ($error)")
            }
          }
        }

        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onPartialResults(partialResults: Bundle?) {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
      })
      startListening(intent)
    }
  }

  /** The offline model of a language is a separate download, absent on many phones. */
  private fun isMissingLanguage(error: Int) = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
      (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
          error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE)

  /** Uses what was said so far, so the promise still answers through the listener. */
  @ReactMethod
  fun stopListening() = UiThreadUtil.runOnUiThread { recognizer?.stopListening() }

  private fun endListening(answer: (Promise) -> Unit) {
    val promise = listening
    listening = null
    recognizer?.destroy()
    recognizer = null
    promise?.let(answer)
  }

  private companion object {
    const val WATCH_MS = 2000L
    const val PROBE = "probe-"
    const val PROBE_TEXT = "Knight takes D5"
    const val PROBE_TIMEOUT_MS = 3000L
  }

  private fun heard(texts: List<String>, onDevice: Boolean) = Arguments.createMap().apply {
    putArray("alternatives", Arguments.fromList(texts))
    putBoolean("onDevice", onDevice)
  }
}

class VoicePackage : ReactPackage {
  @Deprecated("Legacy architecture")
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
      listOf(VoiceModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
      emptyList()
}
