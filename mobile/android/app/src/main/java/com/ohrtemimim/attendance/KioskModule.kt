package com.ohrtemimim.attendance

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.os.UserManager
import android.content.Context
import android.view.View
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/** Remembers whether an admin has paused kiosk mode. The pause lasts until the next reboot. */
object KioskState {
    private const val PREFS = "ohr_kiosk"
    private const val KEY_PAUSED = "paused"

    fun isPaused(ctx: Context): Boolean =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_PAUSED, false)

    fun setPaused(ctx: Context, paused: Boolean) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_PAUSED, paused).apply()
    }
}

/** JS bridge (NativeModules.OhrKiosk). JS only calls it after a successful admin login. */
class KioskModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "OhrKiosk"

    private fun unlock(promise: Promise, then: (() -> Unit)? = null) {
        KioskState.setPaused(reactContext, true)
        val activity = currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "App is not in the foreground")
            return
        }
        activity.runOnUiThread {
            try {
                activity.stopLockTask()
                @Suppress("DEPRECATION")
                activity.window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
                then?.invoke()
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("KIOSK_ERROR", e.message ?: "Could not exit kiosk", e)
            }
        }
    }

    @ReactMethod
    fun exitKiosk(promise: Promise) = unlock(promise)

    @ReactMethod
    fun removeDeviceOwner(promise: Promise) = unlock(promise) {
        val dpm = reactContext.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        if (dpm.isDeviceOwnerApp(reactContext.packageName)) {
            dpm.clearUserRestriction(
                ComponentName(reactContext, KioskAdminReceiver::class.java), UserManager.DISALLOW_SAFE_BOOT
            )
            @Suppress("DEPRECATION")
            dpm.clearDeviceOwnerApp(reactContext.packageName)
        }
    }

    @ReactMethod
    fun isDeviceOwner(promise: Promise) {
        val dpm = reactContext.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        promise.resolve(dpm.isDeviceOwnerApp(reactContext.packageName))
    }
}

class KioskPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(KioskModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
