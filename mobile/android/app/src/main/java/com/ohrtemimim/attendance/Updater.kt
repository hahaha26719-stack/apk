package com.ohrtemimim.attendance

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Checks the school server for a newer APK and installs it.
 * GET  {server}/api/app/version -> {"version_code": 2, "version_name": "1.0.1"}
 * GET  {server}/api/app/apk     -> the APK file
 * As Device Owner the install is silent; otherwise Android asks for confirmation.
 */
object Updater {
    private const val TAG = "OhrUpdater"
    @Volatile private var running = false

    fun checkAsync(context: Context) {
        if (running) return
        running = true
        val app = context.applicationContext
        thread(name = "ohr-updater") {
            try {
                val base = app.getString(R.string.server_url).trimEnd('/')
                val info = JSONObject(httpGet("$base/api/app/version"))
                val remote = info.optInt("version_code", 0)
                if (remote > BuildConfig.VERSION_CODE) {
                    Log.i(TAG, "Update available: $remote > ${BuildConfig.VERSION_CODE}")
                    install(app, "$base/api/app/apk")
                }
            } catch (e: Exception) {
                Log.w(TAG, "Update check skipped: ${e.message}")
            } finally {
                running = false
            }
        }
    }

    private fun httpGet(url: String): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 8000; c.readTimeout = 8000
        return c.inputStream.bufferedReader().use { it.readText() }
    }

    private fun install(ctx: Context, apkUrl: String) {
        val installer = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            val c = URL(apkUrl).openConnection() as HttpURLConnection
            c.connectTimeout = 15000; c.readTimeout = 60000
            c.inputStream.use { input ->
                session.openWrite("update.apk", 0, -1).use { out ->
                    input.copyTo(out)
                    session.fsync(out)
                }
            }
            val intent = Intent(ctx, UpdateStatusReceiver::class.java)
            val pi = PendingIntent.getBroadcast(
                ctx, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
            )
            session.commit(pi.intentSender)
        }
    }
}

class UpdateStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -1)
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @Suppress("DEPRECATION")
            val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
            confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (confirm != null) context.startActivity(confirm)
        } else if (status != PackageInstaller.STATUS_SUCCESS) {
            Log.w("OhrUpdater", "Install status $status: ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
        }
    }
}
