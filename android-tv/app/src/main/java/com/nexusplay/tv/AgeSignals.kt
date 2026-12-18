package com.nexusplay.tv

import android.app.Activity
import android.util.Log
import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsException
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.model.AgeSignalsStatus
import org.json.JSONObject

/**
 * Faixa etária da Google Play (Play Age Signals API, ECA Digital).
 *
 * Uso exclusivo: proteger crianças e adolescentes, limitando a classificação indicativa
 * do catálogo. Nada é enviado a servidores, usado em anúncios, análises ou perfis
 * (Termos da Play Age Signals API). O installId não é lido nem guardado.
 *
 * Resultado entregue ao app web como JSON:
 *  {"status":"shared","lower":13,"upper":15,"source":"..."}  -> faixa etária informada
 *  {"status":"not_shared"} | {"status":"verification_required"}
 *  {"status":"error","code":-11}                             -> ex.: aparelho não suportado
 */
object AgeSignals {
    private const val TAG = "NexusAgeSignals"
    private val RETRYABLE = setOf(-1, -2, -3, -4, -5, -6, -7, -8)

    fun fetch(activity: Activity, attempt: Int = 0, onResult: (String) -> Unit) {
        val manager = try {
            AgeSignalsManagerFactory.create(activity.applicationContext)
        } catch (t: Throwable) {
            // Fire TV e aparelhos sem Google Play: biblioteca não consegue conectar
            onResult(JSONObject().put("status", "error").put("code", -2).toString()); return
        }

        val fail: (Exception) -> Unit = { e ->
            val code = (e as? AgeSignalsException)?.errorCode ?: -100
            Log.w(TAG, "Age signals indisponível: $code")
            if (code in RETRYABLE && attempt < 2) {
                activity.window.decorView.postDelayed({ fetch(activity, attempt + 1, onResult) }, 2000L shl attempt)
            } else onResult(JSONObject().put("status", "error").put("code", code).toString())
        }

        manager.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build())
            .addOnSuccessListener { access ->
                when (access.ageSignalsStatus()) {
                    AgeSignalsStatus.SHARED -> manager.checkAgeSignals(AgeSignalsRequest.builder().build())
                        .addOnSuccessListener { r ->
                            val o = JSONObject().put("status", "shared")
                            r.ageLower()?.let { o.put("lower", it) }
                            r.ageUpper()?.let { o.put("upper", it) }
                            r.ageRangeSource()?.let { o.put("source", it.toString()) }
                            onResult(o.toString())
                        }
                        .addOnFailureListener(fail)
                    AgeSignalsStatus.VERIFICATION_REQUIRED -> onResult("""{"status":"verification_required"}""")
                    else -> onResult("""{"status":"not_shared"}""")
                }
            }
            .addOnFailureListener(fail)
    }
}
