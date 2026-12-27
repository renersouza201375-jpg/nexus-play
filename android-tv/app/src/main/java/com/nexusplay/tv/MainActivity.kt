package com.nexusplay.tv

import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.*
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.webkit.WebViewAssetLoader

/**
 * Nexus Play para Android TV, Google TV e Fire TV.
 * Mostra o mesmo app web (mesmo catálogo, mesmas APIs) em modo TV:
 * setas do controle movem o foco, OK seleciona, Voltar retorna.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var fullView: View? = null
    private var fullCallback: WebChromeClient.CustomViewCallback? = null

    private val localHost = "appassets.androidplatform.net"
    @Volatile private var ageSignalJson: String? = null
    private val localStart = "https://appassets.androidplatform.net/assets/www/index.html"
    private var usingLocal = false
    private var isTv = false
    private var cast: CastBridge? = null
    // "Meus vídeos": arquivos escolhidos pela pessoa, entregues só ao app web
    private var filePick: ValueCallback<Array<Uri>>? = null
    private val pickVideos = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val clip = r.data?.clipData
        val uris = when {
            r.resultCode != RESULT_OK -> null
            clip != null -> Array(clip.itemCount) { clip.getItemAt(it).uri }
            else -> r.data?.data?.let { arrayOf(it) }
        }
        filePick?.onReceiveValue(uris); filePick = null
    }
    private fun tvUrl(u: String) = if (isTv) "$u${if (u.contains('?')) "&" else "?"}tv=1" else u

    /**
     * Só avisa ao app web que ele está dentro do app Android. O WebView entrega esta ponte a TODOS os
     * iframes (inclusive o player do YouTube), por isso nenhum dado pessoal pode passar por ela.
     */
    inner class Bridge {
        @JavascriptInterface fun isApp(): Boolean = true
        /** Versões antigas não abriam a escolha de arquivos; o app web usa isto para avisar. */
        @JavascriptInterface fun canPickFiles(): Boolean = true
    }

    /** Faixa etária: entregue só à página principal do Nexus Play, nunca a iframes de terceiros. */
    private fun deliverAgeSignal(json: String) {
        ageSignalJson = json
        runOnUiThread { sendAgeSignal() }
    }
    private fun sendAgeSignal() {
        val json = ageSignalJson ?: return
        if (isInternal(Uri.parse(web.url ?: return)))
            web.evaluateJavascript("window.NexusAgeSignal && window.NexusAgeSignal($json)", null)
    }
    private fun isInternal(url: Uri): Boolean =
        url.host == localHost || (BuildConfig.REMOTE_URL.isNotEmpty() && url.toString().startsWith(BuildConfig.REMOTE_URL))

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true)
        val root = FrameLayout(this)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)

        isTv = (getSystemService(UI_MODE_SERVICE) as UiModeManager).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION ||
            packageManager.hasSystemFeature("android.software.leanback") ||
            packageManager.hasSystemFeature("amazon.hardware.fire_tv")
        // Na TV fica sempre na horizontal; no celular e no tablet acompanha a posição do aparelho
        if (isTv) requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        else ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            // Android 15+: sem isto, o topo do app fica embaixo da câmera e da barra de status
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }

        // Serve o app embutido por https:// (necessário para módulos JS e APIs com CORS)
        val loader = WebViewAssetLoader.Builder()
            // "/assets/www/index.html" -> arquivo assets/www/index.html dentro do APK
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            loadWithOverviewMode = true
            useWideViewPort = true
            cacheMode = WebSettings.LOAD_DEFAULT
            if (isTv) userAgentString = "$userAgentString NexusPlayTV/${BuildConfig.VERSION_NAME}"
        }
        web.addJavascriptInterface(Bridge(), "NexusAndroid")
        // Enviar para a TV: só no celular e tablet. Um defeito aqui nunca impede o app de abrir.
        if (!isTv) try { cast = CastBridge(this, web, root) { isInternal(it) } } catch (t: Throwable) { android.util.Log.w("NexusPlay", "Cast: ${t.message}") }
        web.isFocusable = true
        web.isFocusableInTouchMode = true
        web.setBackgroundColor(0xFF0A0A0B.toInt())

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                // Iframes (player do YouTube para trailers e canais) precisam carregar DENTRO do app.
                // Antes, toda navegação de iframe caía aqui e era jogada para fora (YouTube/navegador).
                if (!request.isForMainFrame) return false
                val url = request.url
                if (isInternal(url)) return false
                // Links para serviços oficiais (Globoplay, Netflix, Disney+, YouTube...): abre o app instalado ou o navegador
                openExternal(url)
                return true
            }

            override fun onPageFinished(view: WebView, url: String) { sendAgeSignal() }

            // TV com pouca memória pode encerrar o processo do WebView: recarrega em vez de fechar o app
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                android.util.Log.w("NexusPlay", "WebView encerrado (falha: ${detail.didCrash()}); reabrindo")
                val now = android.os.SystemClock.elapsedRealtime()
                if (lastRestart != 0L && now - lastRestart < 30_000) return false // falhou duas vezes seguidas: não insistir
                lastRestart = now
                (view.parent as? ViewGroup)?.removeView(view)
                startActivity(Intent(this@MainActivity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
                finish()
                return true
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) {
                    // Site publicado fora do ar ou sem internet: usa a cópia embutida no APK
                    if (!usingLocal && BuildConfig.REMOTE_URL.isNotEmpty()) { usingLocal = true; view.loadUrl(tvUrl(localStart)); return }
                    view.loadData(
                        "<html><body style='background:#0a0a0b;color:#f4f1ea;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0'>" +
                        "<div style='text-align:center'><h1 style='color:#d4af37'>Sem conexão</h1><p>Verifique a internet da TV e pressione OK para tentar de novo.</p>" +
                        "<button autofocus onclick='history.back()' style='font-size:24px;padding:12px 28px;background:#d4af37;border:0;border-radius:8px'>Tentar novamente</button></div></body></html>",
                        "text/html", "utf-8")
                }
            }
        }

        // Vídeo em tela cheia (trailers)
        web.webChromeClient = object : WebChromeClient() {
            // Sem isso, alguns WebViews de TV mostram um ícone cinza de "play" por cima do vídeo antes de começar
            override fun getDefaultVideoPoster(): android.graphics.Bitmap =
                android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888)
            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                android.util.Log.d("NexusPlayWeb", "${m.messageLevel()} ${m.message()} (${m.sourceId()}:${m.lineNumber()})"); return true
            }
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                filePick?.onReceiveValue(null); filePick = callback
                val pick = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("video/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                try { pickVideos.launch(pick) } catch (e: ActivityNotFoundException) {
                    filePick = null; callback.onReceiveValue(null)
                    Toast.makeText(this@MainActivity, "Este aparelho não tem um aplicativo para escolher arquivos", Toast.LENGTH_LONG).show()
                }
                return true
            }
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                fullView = view; fullCallback = callback
                (window.decorView as FrameLayout).addView(view, FrameLayout.LayoutParams(-1, -1))
                web.visibility = View.GONE
            }
            override fun onHideCustomView() {
                (window.decorView as FrameLayout).removeView(fullView)
                fullView = null; fullCallback?.onCustomViewHidden(); fullCallback = null
                web.visibility = View.VISIBLE; web.requestFocus()
            }
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else {
            usingLocal = BuildConfig.REMOTE_URL.isEmpty()
            web.loadUrl(tvUrl(BuildConfig.REMOTE_URL.ifEmpty { localStart }))
        }
        web.requestFocus()

        // Faixa etária da Google Play: consultada a cada abertura do app (nunca impede o app de abrir)
        try { AgeSignals.fetch(this) { deliverAgeSignal(it) } } catch (t: Throwable) { android.util.Log.w("NexusPlay", "Age signals: ${t.message}") }
    }

    private fun openExternal(url: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, "Abra no celular ou no app oficial: $url", Toast.LENGTH_LONG).show()
        }
    }

    // Botão Voltar do controle: primeiro o app web tenta voltar; na tela inicial, sai.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
            if (fullView != null) { web.webChromeClient?.onHideCustomView(); return true }
            web.evaluateJavascript("(window.NexusBack && window.NexusBack()) ? 'ok' : 'exit'") { r ->
                if (r?.contains("exit") == true) finish()
            }
            return true
        }
        if (event.keyCode == KeyEvent.KEYCODE_BACK) return true
        return super.dispatchKeyEvent(event)
    }

    private companion object { var lastRestart = 0L }

    override fun onSaveInstanceState(outState: Bundle) { super.onSaveInstanceState(outState); web.saveState(outState) }
    override fun onPause() { super.onPause(); web.onPause() }
    override fun onResume() { super.onResume(); web.onResume(); cast?.sendState() }
    override fun onDestroy() { cast?.release(); super.onDestroy() }
}
