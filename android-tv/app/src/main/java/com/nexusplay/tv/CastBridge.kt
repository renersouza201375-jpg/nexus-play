package com.nexusplay.tv

import android.content.Context
import android.net.Uri
import android.util.Log
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.mediarouter.app.MediaRouteButton
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.android.gms.cast.CastMediaControlIntent
import com.google.android.gms.cast.HlsSegmentFormat
import com.google.android.gms.cast.HlsVideoSegmentFormat
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaLoadRequestData
import com.google.android.gms.cast.MediaMetadata
import com.google.android.gms.cast.MediaSeekOptions
import com.google.android.gms.cast.MediaStatus
import com.google.android.gms.cast.framework.CastButtonFactory
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastOptions
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.CastState
import com.google.android.gms.cast.framework.CastStateListener
import com.google.android.gms.cast.framework.OptionsProvider
import com.google.android.gms.cast.framework.SessionManagerListener
import com.google.android.gms.cast.framework.SessionProvider
import com.google.android.gms.cast.framework.media.CastMediaOptions
import com.google.android.gms.cast.framework.media.RemoteMediaClient
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.images.WebImage
import org.json.JSONObject

/** Usa o receptor padrão do Google: a TV não precisa ter o Nexus Play instalado. Sem notificação própria: o controle fica no app. */
class CastOptionsProvider : OptionsProvider {
    override fun getCastOptions(context: Context): CastOptions = CastOptions.Builder()
        .setReceiverApplicationId(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID)
        .setCastMediaOptions(CastMediaOptions.Builder().setNotificationOptions(null).setMediaSessionEnabled(false).build())
        .build()
    override fun getAdditionalSessionProviders(context: Context): List<SessionProvider>? = null
}

/**
 * Ponte "NexusCast" entre o app web (js/transmitir.js) e o Google Cast.
 * Diferente de addJavascriptInterface, só existe para os endereços do Nexus Play e só atende a página principal,
 * nunca iframes (player do YouTube).
 */
class CastBridge(
    private val activity: AppCompatActivity,
    web: WebView,
    root: FrameLayout,
    private val isInternal: (Uri) -> Boolean,
) {
    private var page: JavaScriptReplyProxy? = null
    private var ctx: CastContext? = null
    private var button: MediaRouteButton? = null
    private var client: RemoteMediaClient? = null
    private var picking = false
    private var sawConnecting = false

    init {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            val site = Uri.parse(BuildConfig.REMOTE_URL)
            val origins = setOfNotNull("https://appassets.androidplatform.net", site.host?.let { "https://$it" })
            WebViewCompat.addWebMessageListener(web, "NexusCast", origins) { view, message, _, isMainFrame, reply ->
                if (isMainFrame && isInternal(Uri.parse(view.url ?: ""))) {
                    page = reply
                    try { handle(JSONObject(message.data ?: "{}"), root) } catch (t: Throwable) { Log.w(TAG, "Comando recusado: ${t.message}") }
                }
            }
        }
    }

    private fun post(vararg p: Pair<String, Any?>) {
        val o = JSONObject(); for ((k, v) in p) o.put(k, v)
        try { page?.postMessage(o.toString()) } catch (t: Throwable) { Log.w(TAG, "Página fechada: ${t.message}") }
    }

    private fun session(): CastSession? = ctx?.sessionManager?.currentCastSession?.takeIf { it.isConnected }

    private fun handle(m: JSONObject, root: FrameLayout) {
        val media = session()?.remoteMediaClient
        when (m.optString("cmd")) {
            "hello" -> start(root)
            "pick" -> pick()
            "load" -> load(m)
            "play" -> media?.play()
            "pause" -> media?.pause()
            "seek" -> media?.seek(MediaSeekOptions.Builder().setPosition((m.getDouble("at") * 1000).toLong()).build())
            "volume" -> session()?.volume = m.getDouble("value").coerceIn(0.0, 1.0)
            "mute" -> session()?.let { it.isMute = !it.isMute }
            "stop" -> ctx?.sessionManager?.endCurrentSession(true)
        }
    }

    /** Liga o Google Cast só quando a página pede, para não atrasar a abertura do app. */
    private fun start(root: FrameLayout) {
        if (ctx != null) { post("ev" to "hello", "available" to true); sendState(); return }
        if (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(activity) != ConnectionResult.SUCCESS) {
            post("ev" to "hello", "available" to false); return
        }
        CastContext.getSharedInstance(activity.applicationContext, activity.mainExecutor())
            .addOnSuccessListener(activity) { c ->
                if (ctx == null) {
                    ctx = c
                    c.sessionManager.addSessionManagerListener(sessions, CastSession::class.java)
                    c.addCastStateListener(states)
                    // Botão oficial, invisível: é ele que abre a lista de TVs
                    button = MediaRouteButton(activity).also {
                        CastButtonFactory.setUpMediaRouteButton(activity.applicationContext, it)
                        it.isFocusable = false; it.importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
                        root.addView(it, 0, FrameLayout.LayoutParams(1, 1))
                    }
                    session()?.let { attach(it) }
                }
                post("ev" to "hello", "available" to true); sendState()
            }
            .addOnFailureListener(activity) { Log.w(TAG, "Indisponível: ${it.message}"); post("ev" to "hello", "available" to false) }
    }
    private fun AppCompatActivity.mainExecutor() = androidx.core.content.ContextCompat.getMainExecutor(this)

    private fun pick() {
        if (session() != null) { post("ev" to "picked", "ok" to true); return }
        picking = true; sawConnecting = false
        if (button?.showDialog() != true) { picked(false, "other"); return }
        watchDialog()
    }
    /** O diálogo não avisa quando é cancelado: confere se ele ainda está aberto. */
    private fun watchDialog() {
        val b = button ?: return
        b.postDelayed({
            if (!picking || activity.isDestroyed) return@postDelayed
            val open = activity.supportFragmentManager.fragments.any { it is androidx.mediarouter.app.MediaRouteChooserDialogFragment }
            if (!open && !sawConnecting && ctx?.castState != CastState.CONNECTING) picked(false, "cancel") else watchDialog()
        }, 1500)
    }
    private fun picked(ok: Boolean, error: String = "") {
        if (!picking) return
        picking = false; post("ev" to "picked", "ok" to ok, "error" to error)
    }

    private fun load(m: JSONObject) {
        val media = session()?.remoteMediaClient
        val src = m.optString("src")
        if (media == null || Uri.parse(src).scheme != "https") { post("ev" to "loaded", "ok" to false); return }
        val meta = MediaMetadata(MediaMetadata.MEDIA_TYPE_MOVIE).apply {
            putString(MediaMetadata.KEY_TITLE, m.optString("title"))
            m.optString("poster").takeIf { it.startsWith("https:") }?.let { addImage(WebImage(Uri.parse(it))) }
        }
        val info = MediaInfo.Builder(src)
            .setContentType(m.optString("type"))
            .setStreamType(if (m.optBoolean("live")) MediaInfo.STREAM_TYPE_LIVE else MediaInfo.STREAM_TYPE_BUFFERED)
            .setMetadata(meta)
        if (m.optBoolean("fmp4")) info.setHlsSegmentFormat(HlsSegmentFormat.FMP4).setHlsVideoSegmentFormat(HlsVideoSegmentFormat.FMP4)
        media.load(MediaLoadRequestData.Builder().setMediaInfo(info.build()).setAutoplay(true).setCurrentTime((m.optDouble("at", 0.0) * 1000).toLong()).build())
            .setResultCallback { r -> post("ev" to "loaded", "ok" to r.status.isSuccess) }
    }

    /** Conta à página o que está acontecendo na TV. */
    fun sendState() {
        if (page == null || ctx == null) return
        val s = session(); val media = s?.remoteMediaClient; val st = media?.mediaStatus
        val active = st != null && (st.playerState == MediaStatus.PLAYER_STATE_PLAYING || st.playerState == MediaStatus.PLAYER_STATE_PAUSED || st.playerState == MediaStatus.PLAYER_STATE_BUFFERING)
        post(
            "ev" to "state", "connected" to (s != null), "device" to (s?.castDevice?.friendlyName ?: ""), "active" to active,
            "paused" to (st?.playerState == MediaStatus.PLAYER_STATE_PAUSED), "time" to (media?.approximateStreamPosition ?: 0L) / 1000.0,
            "duration" to maxOf(0L, media?.streamDuration ?: 0L) / 1000.0, "src" to (media?.mediaInfo?.contentId ?: ""),
            "volume" to (s?.volume ?: 1.0), "muted" to (s?.isMute ?: false),
        )
    }

    private var endedItem = -1
    private val progress = RemoteMediaClient.ProgressListener { _, _ -> sendState() }
    private val status = object : RemoteMediaClient.Callback() {
        override fun onStatusUpdated() {
            val st = client?.mediaStatus
            if (st != null && st.playerState == MediaStatus.PLAYER_STATE_IDLE && st.currentItemId != endedItem &&
                (st.idleReason == MediaStatus.IDLE_REASON_FINISHED || st.idleReason == MediaStatus.IDLE_REASON_ERROR)) {
                endedItem = st.currentItemId
                post("ev" to if (st.idleReason == MediaStatus.IDLE_REASON_ERROR) "error" else "ended")
            } else {
                if (st != null && st.playerState != MediaStatus.PLAYER_STATE_IDLE) endedItem = -1
                sendState()
            }
        }
    }
    private fun attach(s: CastSession) {
        detach()
        client = s.remoteMediaClient?.also { it.registerCallback(status); it.addProgressListener(progress, 1000) }
    }
    private fun detach() { client?.let { it.unregisterCallback(status); it.removeProgressListener(progress) }; client = null }

    private val states = CastStateListener { if (it == CastState.CONNECTING) sawConnecting = true }
    private val sessions = object : SessionManagerListener<CastSession> {
        override fun onSessionStarted(s: CastSession, id: String) { attach(s); sendState(); picked(true) }
        override fun onSessionResumed(s: CastSession, suspended: Boolean) { attach(s); sendState(); picked(true) }
        override fun onSessionStartFailed(s: CastSession, error: Int) { picked(false, "timeout"); sendState() }
        override fun onSessionResumeFailed(s: CastSession, error: Int) { detach(); sendState() }
        override fun onSessionEnded(s: CastSession, error: Int) { detach(); sendState() }
        override fun onSessionStarting(s: CastSession) { sawConnecting = true }
        override fun onSessionEnding(s: CastSession) {}
        override fun onSessionResuming(s: CastSession, id: String) {}
        override fun onSessionSuspended(s: CastSession, reason: Int) {}
    }

    /** A tela fechou: solta os ouvintes. O vídeo continua na TV. */
    fun release() {
        detach(); page = null
        ctx?.run { sessionManager.removeSessionManagerListener(sessions, CastSession::class.java); removeCastStateListener(states) }
        ctx = null
    }
    private companion object { const val TAG = "NexusCast" }
}
