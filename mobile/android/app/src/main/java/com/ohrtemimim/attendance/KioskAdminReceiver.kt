package com.ohrtemimim.attendance

import android.app.admin.DeviceAdminReceiver

/**
 * Lets the app be set as Device Owner (one-time adb command, see README) which enables
 * true kiosk lock-task mode with no confirmation prompt, silent self-updates, and
 * reliable launch on boot.
 */
class KioskAdminReceiver : DeviceAdminReceiver()
