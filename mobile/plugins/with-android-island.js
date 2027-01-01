const fs = require("node:fs");
const path = require("node:path");
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require("@expo/config-plugins");

const MODULE_PACKAGE = "com.pulsecode.mobile";

const ISLAND_MODULE_KT = `package ${MODULE_PACKAGE}

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class PulseIslandModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val mainHandler = Handler(Looper.getMainLooper())

  init {
    activeContext = reactContext
  }

  override fun getName(): String = "PulseIsland"

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  @ReactMethod
  fun hasOverlayPermission(promise: Promise) {
    try {
      val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        Settings.canDrawOverlays(reactContext)
      } else {
        true
      }
      promise.resolve(granted)
    } catch (_: Throwable) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun requestOverlayPermission(promise: Promise) {
    mainHandler.post {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(reactContext)) {
          val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:\${reactContext.packageName}"),
          ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          reactContext.startActivity(intent)
        }
        promise.resolve(null)
      } catch (err: Throwable) {
        promise.reject("OVERLAY_SETTINGS_FAILED", err.message ?: "Failed to open overlay settings")
      }
    }
  }

  @ReactMethod
  fun syncState(payloadJson: String) {
    mainHandler.post {
      try {
        val intent = Intent(reactContext, PulseIslandService::class.java).apply {
          action = PulseIslandService.ACTION_SYNC
          putExtra(PulseIslandService.EXTRA_PAYLOAD, payloadJson)
        }
        ContextCompat.startForegroundService(reactContext, intent)
      } catch (_: Throwable) {
        // Ignore if background start is restricted by OEM policy
      }
    }
  }

  @ReactMethod
  fun stopService() {
    mainHandler.post {
      try {
        reactContext.stopService(Intent(reactContext, PulseIslandService::class.java))
      } catch (_: Throwable) {}
    }
  }

  companion object {
    @Volatile
    private var activeContext: ReactApplicationContext? = null

    fun emitAction(
      action: String,
      projectId: String?,
      sessionId: String?,
      monoId: String?,
      conversationId: String?,
      requestId: Int?,
      taskId: String?,
      command: String?,
      expiresAt: Double?,
    ) {
      val ctx = activeContext ?: return
      if (!ctx.hasActiveReactInstance()) return
      val map = Arguments.createMap().apply {
        putString("action", action)
        if (!projectId.isNullOrEmpty()) putString("projectId", projectId)
        if (!sessionId.isNullOrEmpty()) putString("sessionId", sessionId)
        if (!monoId.isNullOrEmpty()) putString("monoId", monoId)
        if (!conversationId.isNullOrEmpty()) putString("conversationId", conversationId)
        if (requestId != null) putInt("requestId", requestId)
        if (!taskId.isNullOrEmpty()) putString("taskId", taskId)
        if (!command.isNullOrEmpty()) putString("command", command)
        if (expiresAt != null && expiresAt > 0.0) putDouble("expiresAt", expiresAt)
      }
      ctx
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("pulseIslandAction", map)
    }
  }
}
`;

const ISLAND_PACKAGE_KT = `package ${MODULE_PACKAGE}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class PulseIslandPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(PulseIslandModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

const ISLAND_RECEIVER_KT = `package ${MODULE_PACKAGE}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class PulseIslandActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.getStringExtra(EXTRA_ACTION) ?: return
    val projectId = intent.getStringExtra(EXTRA_PROJECT_ID)
    val sessionId = intent.getStringExtra(EXTRA_SESSION_ID)
    val monoId = intent.getStringExtra(EXTRA_MONO_ID)
    val conversationId = intent.getStringExtra(EXTRA_CONVERSATION_ID)
    val hasRequestId = intent.hasExtra(EXTRA_REQUEST_ID)
    val requestId = if (hasRequestId) intent.getIntExtra(EXTRA_REQUEST_ID, -1) else null
    val taskId = intent.getStringExtra(EXTRA_TASK_ID)
    val command = intent.getStringExtra(EXTRA_COMMAND)
    val expiresAt = intent.getDoubleExtra(EXTRA_EXPIRES_AT, 0.0).takeIf { it > 0.0 }

    if (action == "DISMISS") {
      context.stopService(Intent(context, PulseIslandService::class.java))
      return
    }

    if (action == "OPEN" || action == "ALLOW") {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
      if (launch != null) {
        context.startActivity(launch)
      }
    }

    PulseIslandModule.emitAction(
      action = action,
      projectId = projectId,
      sessionId = sessionId,
      monoId = monoId,
      conversationId = conversationId,
      requestId = requestId?.takeIf { it >= 0 },
      taskId = taskId,
      command = command,
      expiresAt = expiresAt,
    )
  }

  companion object {
    const val EXTRA_ACTION = "island_action"
    const val EXTRA_PROJECT_ID = "island_project_id"
    const val EXTRA_SESSION_ID = "island_session_id"
    const val EXTRA_MONO_ID = "island_mono_id"
    const val EXTRA_CONVERSATION_ID = "island_conversation_id"
    const val EXTRA_REQUEST_ID = "island_request_id"
    const val EXTRA_TASK_ID = "island_task_id"
    const val EXTRA_COMMAND = "island_command"
    const val EXTRA_EXPIRES_AT = "island_expires_at"
  }
}
`;

const ISLAND_SERVICE_KT = `package ${MODULE_PACKAGE}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import kotlin.math.abs

class PulseIslandService : Service() {

  private var windowManager: WindowManager? = null
  private var overlayView: LinearLayout? = null
  private var overlayParams: WindowManager.LayoutParams? = null
  private var expanded = false
  private var dockedRight = true
  private var chipY = -1
  private var isDragging = false
  private var lastPayload: JSONObject = JSONObject()
  private var lastAutoPeekRequestId: Int? = null
  private val handler = Handler(Looper.getMainLooper())
  private val autoCollapseRunnable = Runnable {
    if (expanded && lastPayload.optString("status", "idle") != "approval") {
      expanded = false
      renderOverlay(lastPayload)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    loadPosition()
    ensureChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_SYNC) {
      val raw = intent.getStringExtra(EXTRA_PAYLOAD)
      if (!raw.isNullOrBlank()) {
        try {
          lastPayload = JSONObject(raw)
        } catch (_: Throwable) {}
      }
    }

    val notification = buildNotification(lastPayload)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    val hasApproval = lastPayload.optInt("approvalCount", 0) > 0 && lastPayload.has("requestId")
    if (hasApproval) {
      val reqId = lastPayload.optInt("requestId", -1)
      if (reqId >= 0 && reqId != lastAutoPeekRequestId) {
        lastAutoPeekRequestId = reqId
        expanded = true
      }
    } else {
      lastAutoPeekRequestId = null
    }

    val showOverlay = lastPayload.optBoolean("showOverlay", false)
    if (showOverlay && canDrawOverlays()) {
      if (!isDragging) {
        renderOverlay(lastPayload)
      }
    } else {
      removeOverlay()
    }

    return START_NOT_STICKY
  }

  override fun onDestroy() {
    cancelAutoCollapse()
    removeOverlay()
    super.onDestroy()
  }

  private fun prefs() = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun loadPosition() {
    val p = prefs()
    dockedRight = p.getBoolean(PREF_DOCKED_RIGHT, true)
    chipY = p.getInt(PREF_CHIP_Y, -1)
  }

  private fun savePosition() {
    prefs().edit()
      .putBoolean(PREF_DOCKED_RIGHT, dockedRight)
      .putInt(PREF_CHIP_Y, chipY)
      .apply()
  }

  private fun canDrawOverlays(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      Settings.canDrawOverlays(this)
    } else {
      true
    }
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(NotificationManager::class.java)
      try {
        manager.deleteNotificationChannel(LEGACY_CHANNEL_ID)
      } catch (_: Throwable) {}
      val channel = NotificationChannel(
        CHANNEL_ID,
        "PulseCode Live Status",
        NotificationManager.IMPORTANCE_DEFAULT,
      ).apply {
        description = "Live agent status and quick approval controls"
        setShowBadge(false)
        setSound(null, null)
        enableVibration(false)
        enableLights(false)
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun actionPendingIntent(action: String, payload: JSONObject, requestCode: Int): PendingIntent {
    val intent = Intent(this, PulseIslandActionReceiver::class.java).apply {
      putExtra(PulseIslandActionReceiver.EXTRA_ACTION, action)
      if (payload.has("projectId")) putExtra(PulseIslandActionReceiver.EXTRA_PROJECT_ID, payload.optString("projectId"))
      if (payload.has("sessionId")) putExtra(PulseIslandActionReceiver.EXTRA_SESSION_ID, payload.optString("sessionId"))
      if (payload.has("monoId")) putExtra(PulseIslandActionReceiver.EXTRA_MONO_ID, payload.optString("monoId"))
      if (payload.has("conversationId")) putExtra(PulseIslandActionReceiver.EXTRA_CONVERSATION_ID, payload.optString("conversationId"))
      if (payload.has("requestId")) putExtra(PulseIslandActionReceiver.EXTRA_REQUEST_ID, payload.optInt("requestId", -1))
      if (payload.has("taskId")) putExtra(PulseIslandActionReceiver.EXTRA_TASK_ID, payload.optString("taskId"))
      if (payload.has("command")) putExtra(PulseIslandActionReceiver.EXTRA_COMMAND, payload.optString("command"))
      if (payload.has("expiresAt")) putExtra(PulseIslandActionReceiver.EXTRA_EXPIRES_AT, payload.optDouble("expiresAt", 0.0))
    }
    return PendingIntent.getBroadcast(
      this,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun shortChipText(status: String, runningCount: Int, approvalCount: Int): String {
    return when (status) {
      "approval" -> if (approvalCount > 1) approvalCount.toString() + " appr" else "Approve"
      "question" -> "Ask"
      "running" -> if (runningCount > 1) runningCount.toString() + " live" else "Live"
      "disconnected" -> "Offline"
      else -> "Pulse"
    }
  }

  private fun statusBadgeLabel(status: String, runningCount: Int, approvalCount: Int): String {
    return when (status) {
      "approval" -> if (approvalCount > 1) approvalCount.toString() + " approvals" else "Needs approval"
      "question" -> "Question"
      "running" -> if (runningCount > 1) runningCount.toString() + " running" else "Running"
      "disconnected" -> "Offline"
      else -> "Idle"
    }
  }

  private fun buildNotification(payload: JSONObject): Notification {
    val status = payload.optString("status", "idle")
    val runningCount = payload.optInt("runningCount", 0)
    val approvalCount = payload.optInt("approvalCount", 0)
    val headline = payload.optString("headline", "PulseCode")
    val subline = payload.optString("subline", "Agents active")
    val hasApproval = approvalCount > 0 && payload.has("requestId")
    val openIntent = actionPendingIntent("OPEN", payload, 101)

    if (Build.VERSION.SDK_INT >= 36) {
      val builder = Notification.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(headline)
        .setContentText(subline)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setCategory(Notification.CATEGORY_STATUS)
        .setColor(statusColor(status))
        .setContentIntent(openIntent)
        .setShortCriticalText(shortChipText(status, runningCount, approvalCount))
        .addExtras(Bundle().apply {
          putBoolean(EXTRA_REQUEST_PROMOTED_ONGOING, true)
        })

      if (status == "running") {
        builder.setStyle(
          Notification.ProgressStyle()
            .setStyledByProgress(false)
            .setProgressIndeterminate(true),
        )
      }

      if (hasApproval) {
        builder.addAction(Notification.Action.Builder(null as Icon?, "Allow", actionPendingIntent("ALLOW", payload, 102)).build())
        builder.addAction(Notification.Action.Builder(null as Icon?, "Deny", actionPendingIntent("DENY", payload, 103)).build())
      } else {
        builder.addAction(Notification.Action.Builder(null as Icon?, "Open", actionPendingIntent("OPEN", payload, 104)).build())
        builder.addAction(Notification.Action.Builder(null as Icon?, "Hide", actionPendingIntent("DISMISS", payload, 105)).build())
      }

      return builder.build()
    }

    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(headline)
      .setContentText(subline)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setColor(statusColor(status))
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setContentIntent(openIntent)

    if (hasApproval) {
      builder.addAction(0, "Allow", actionPendingIntent("ALLOW", payload, 102))
      builder.addAction(0, "Deny", actionPendingIntent("DENY", payload, 103))
    } else {
      builder.addAction(0, "Open", actionPendingIntent("OPEN", payload, 104))
      builder.addAction(0, "Hide", actionPendingIntent("DISMISS", payload, 105))
    }

    return builder.build()
  }

  private fun dp(value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics,
    ).toInt()
  }

  private fun screenWidth(): Int {
    val wm = windowManager ?: return resources.displayMetrics.widthPixels
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      wm.currentWindowMetrics.bounds.width()
    } else {
      resources.displayMetrics.widthPixels
    }
  }

  private fun screenHeight(): Int {
    val wm = windowManager ?: return resources.displayMetrics.heightPixels
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      wm.currentWindowMetrics.bounds.height()
    } else {
      resources.displayMetrics.heightPixels
    }
  }

  private fun verticalInsets(): Pair<Int, Int> {
    val wm = windowManager
    if (wm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val insets = wm.currentWindowMetrics.windowInsets.getInsetsIgnoringVisibility(
        WindowInsets.Type.statusBars() or WindowInsets.Type.displayCutout(),
      )
      val nav = wm.currentWindowMetrics.windowInsets.getInsetsIgnoringVisibility(
        WindowInsets.Type.navigationBars(),
      )
      return Pair(insets.top.coerceAtLeast(dp(24)), nav.bottom.coerceAtLeast(dp(16)))
    }
    val resId = resources.getIdentifier("status_bar_height", "dimen", "android")
    val statusH = if (resId > 0) resources.getDimensionPixelSize(resId) else dp(28)
    val navId = resources.getIdentifier("navigation_bar_height", "dimen", "android")
    val navH = if (navId > 0) resources.getDimensionPixelSize(navId) else dp(24)
    return Pair(statusH, navH)
  }

  private fun clampY(rawY: Int, viewHeightEstimate: Int): Int {
    val (topInset, bottomInset) = verticalInsets()
    val minY = topInset + dp(12)
    val maxY = (screenHeight() - bottomInset - viewHeightEstimate - dp(12)).coerceAtLeast(minY)
    return rawY.coerceIn(minY, maxY)
  }

  private fun defaultChipY(): Int {
    val (topInset, _) = verticalInsets()
    return clampY(topInset + dp(136), dp(36))
  }

  private fun statusColor(status: String): Int = when (status) {
    "approval" -> Color.parseColor("#F59E0B")
    "question" -> Color.parseColor("#38BDF8")
    "running" -> Color.parseColor("#22C55E")
    "disconnected" -> Color.parseColor("#EF4444")
    else -> Color.parseColor("#94A3B8")
  }

  private fun scheduleAutoCollapse(status: String) {
    cancelAutoCollapse()
    if (expanded && status != "approval") {
      handler.postDelayed(autoCollapseRunnable, AUTO_COLLAPSE_MS)
    }
  }

  private fun cancelAutoCollapse() {
    handler.removeCallbacks(autoCollapseRunnable)
  }

  private fun ensureOverlayContainer(): Pair<LinearLayout, WindowManager.LayoutParams>? {
    val wm = windowManager ?: return null
    val existingView = overlayView
    val existingParams = overlayParams
    if (existingView != null && existingParams != null) {
      return Pair(existingView, existingParams)
    }
    val container = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
    }
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }
    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      type,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
      PixelFormat.TRANSLUCENT,
    )
    if (chipY < 0) {
      chipY = defaultChipY()
    }
    attachDragAndTap(container, params)
    wm.addView(container, params)
    overlayView = container
    overlayParams = params
    return Pair(container, params)
  }

  private fun renderOverlay(payload: JSONObject) {
    val wm = windowManager ?: return
    val (container, params) = ensureOverlayContainer() ?: return
    container.removeAllViews()

    val status = payload.optString("status", "idle")
    val runningCount = payload.optInt("runningCount", 0)
    val approvalCount = payload.optInt("approvalCount", 0)
    val headline = payload.optString("headline", "PulseCode")
    val subline = payload.optString("subline", "")
    val hasApproval = approvalCount > 0 && payload.has("requestId")
    val accent = statusColor(status)

    if (!expanded) {
      cancelAutoCollapse()
      chipY = clampY(if (chipY < 0) defaultChipY() else chipY, dp(36))

      container.background = GradientDrawable().apply {
        setColor(Color.parseColor("#EE0F131A"))
        cornerRadius = dp(999).toFloat()
        setStroke(dp(1), Color.parseColor("#33FFFFFF"))
      }
      container.elevation = dp(8).toFloat()
      container.setPadding(dp(12), dp(8), dp(12), dp(8))

      val row = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
      }

      val dot = View(this).apply {
        background = GradientDrawable().apply {
          shape = GradientDrawable.OVAL
          setColor(accent)
        }
      }
      row.addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)).apply {
        marginEnd = dp(7)
      })

      val chipLabel = TextView(this).apply {
        text = shortChipText(status, runningCount, approvalCount)
        setTextColor(Color.parseColor("#F8FAFC"))
        textSize = 12f
        typeface = Typeface.DEFAULT_BOLD
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
      }
      row.addView(chipLabel)
      container.addView(row)

      params.width = WindowManager.LayoutParams.WRAP_CONTENT
      params.height = WindowManager.LayoutParams.WRAP_CONTENT
      params.gravity = Gravity.TOP or (if (dockedRight) Gravity.END else Gravity.START)
      params.x = dp(8)
      params.y = chipY
      try {
        wm.updateViewLayout(container, params)
      } catch (_: Throwable) {}
      return
    }

    val cardWidth = (screenWidth() - dp(24)).coerceAtMost(dp(360)).coerceAtLeast(dp(220))
    val (topInset, _) = verticalInsets()
    val preferredExpandedY = (if (chipY < 0) defaultChipY() else chipY)
      .coerceAtLeast(topInset + dp(68))
    val expandedY = clampY(preferredExpandedY, dp(164))

    container.background = GradientDrawable().apply {
      setColor(Color.parseColor("#F50E1117"))
      cornerRadius = dp(20).toFloat()
      setStroke(dp(1), Color.parseColor("#2EFFFFFF"))
    }
    container.elevation = dp(12).toFloat()
    container.setPadding(dp(14), dp(12), dp(14), dp(12))

    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }

    val dot = View(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(accent)
      }
    }
    header.addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)).apply {
      marginEnd = dp(7)
    })

    val badge = TextView(this).apply {
      text = statusBadgeLabel(status, runningCount, approvalCount)
      setTextColor(accent)
      textSize = 11.5f
      typeface = Typeface.DEFAULT_BOLD
      maxLines = 1
    }
    header.addView(badge)

    val brand = TextView(this).apply {
      text = " \\u00B7 PulseCode"
      setTextColor(Color.parseColor("#94A3B8"))
      textSize = 11.5f
      maxLines = 1
    }
    header.addView(brand)

    val spacer = View(this)
    header.addView(spacer, LinearLayout.LayoutParams(0, 1, 1f))

    val closeBtn = TextView(this).apply {
      text = "\\u2715"
      setTextColor(Color.parseColor("#CBD5E1"))
      textSize = 12f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      contentDescription = "Hide PulseCode overlay"
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#1FFFFFFF"))
      }
      setOnClickListener {
        cancelAutoCollapse()
        expanded = false
        dispatchAction("DISMISS", payload)
      }
    }
    header.addView(closeBtn, LinearLayout.LayoutParams(dp(26), dp(26)))
    container.addView(header, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT,
    ))

    val titleView = TextView(this).apply {
      text = headline
      setTextColor(Color.parseColor("#F8FAFC"))
      textSize = 14f
      typeface = Typeface.DEFAULT_BOLD
      maxLines = 2
      ellipsize = TextUtils.TruncateAt.END
    }
    container.addView(titleView, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT,
    ).apply {
      topMargin = dp(8)
    })

    if (subline.isNotBlank()) {
      val subView = TextView(this).apply {
        text = subline
        setTextColor(Color.parseColor("#CBD5E1"))
        textSize = 12f
        maxLines = 2
        ellipsize = TextUtils.TruncateAt.END
      }
      container.addView(subView, LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply {
        topMargin = dp(3)
      })
    }

    val actions = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
    }

    if (hasApproval) {
      actions.addView(makeActionButton("Allow", "#22C55E", "#052E16") {
        cancelAutoCollapse()
        expanded = false
        dispatchAction("ALLOW", payload)
        renderOverlay(payload)
      }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
        marginEnd = dp(8)
      })
      actions.addView(makeActionButton("Deny", "#33EF4444", "#FCA5A5") {
        cancelAutoCollapse()
        expanded = false
        dispatchAction("DENY", payload)
        renderOverlay(payload)
      }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    } else {
      actions.addView(makeActionButton("Open PulseCode", "#26FFFFFF", "#F8FAFC") {
        cancelAutoCollapse()
        expanded = false
        dispatchAction("OPEN", payload)
        renderOverlay(payload)
      }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
        marginEnd = dp(8)
      })
      actions.addView(makeActionButton("Collapse", "#14FFFFFF", "#CBD5E1") {
        cancelAutoCollapse()
        expanded = false
        renderOverlay(payload)
      }, LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ))
    }

    container.addView(actions, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT,
    ).apply {
      topMargin = dp(12)
    })

    params.width = cardWidth
    params.height = WindowManager.LayoutParams.WRAP_CONTENT
    params.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
    params.x = 0
    params.y = expandedY
    try {
      wm.updateViewLayout(container, params)
    } catch (_: Throwable) {}

    scheduleAutoCollapse(status)
  }

  private fun makeActionButton(
    label: String,
    bgHex: String,
    textHex: String,
    onClick: () -> Unit,
  ): TextView {
    return TextView(this).apply {
      text = label
      setTextColor(Color.parseColor(textHex))
      textSize = 12.5f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(dp(14), dp(8), dp(14), dp(8))
      background = GradientDrawable().apply {
        setColor(Color.parseColor(bgHex))
        cornerRadius = dp(11).toFloat()
      }
      setOnClickListener { onClick() }
    }
  }

  private fun dispatchAction(action: String, payload: JSONObject) {
    val intent = Intent(this, PulseIslandActionReceiver::class.java).apply {
      putExtra(PulseIslandActionReceiver.EXTRA_ACTION, action)
      if (payload.has("projectId")) putExtra(PulseIslandActionReceiver.EXTRA_PROJECT_ID, payload.optString("projectId"))
      if (payload.has("sessionId")) putExtra(PulseIslandActionReceiver.EXTRA_SESSION_ID, payload.optString("sessionId"))
      if (payload.has("monoId")) putExtra(PulseIslandActionReceiver.EXTRA_MONO_ID, payload.optString("monoId"))
      if (payload.has("conversationId")) putExtra(PulseIslandActionReceiver.EXTRA_CONVERSATION_ID, payload.optString("conversationId"))
      if (payload.has("requestId")) putExtra(PulseIslandActionReceiver.EXTRA_REQUEST_ID, payload.optInt("requestId", -1))
      if (payload.has("taskId")) putExtra(PulseIslandActionReceiver.EXTRA_TASK_ID, payload.optString("taskId"))
      if (payload.has("command")) putExtra(PulseIslandActionReceiver.EXTRA_COMMAND, payload.optString("command"))
      if (payload.has("expiresAt")) putExtra(PulseIslandActionReceiver.EXTRA_EXPIRES_AT, payload.optDouble("expiresAt", 0.0))
    }
    sendBroadcast(intent)
  }

  private fun attachDragAndTap(view: View, params: WindowManager.LayoutParams) {
    var startX = 0
    var startY = 0
    var touchX = 0f
    var touchY = 0f
    var moved = false

    view.setOnTouchListener { _, event ->
      when (event.action) {
        MotionEvent.ACTION_OUTSIDE -> {
          if (expanded) {
            cancelAutoCollapse()
            expanded = false
            renderOverlay(lastPayload)
          }
          false
        }
        MotionEvent.ACTION_DOWN -> {
          isDragging = true
          moved = false
          touchX = event.rawX
          touchY = event.rawY
          if (!expanded) {
            val viewW = view.width.coerceAtLeast(dp(80))
            startX = if (dockedRight) {
              (screenWidth() - viewW - params.x).coerceAtLeast(0)
            } else {
              params.x
            }
            startY = params.y
            params.gravity = Gravity.TOP or Gravity.START
            params.x = startX
            try {
              windowManager?.updateViewLayout(view, params)
            } catch (_: Throwable) {}
          } else {
            startX = params.x
            startY = params.y
          }
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (event.rawX - touchX).toInt()
          val dy = (event.rawY - touchY).toInt()
          if (abs(dx) > dp(6) || abs(dy) > dp(6)) {
            moved = true
            val viewH = view.height.coerceAtLeast(dp(36))
            if (!expanded) {
              val viewW = view.width.coerceAtLeast(dp(80))
              val maxX = (screenWidth() - viewW).coerceAtLeast(0)
              params.x = (startX + dx).coerceIn(0, maxX)
            }
            params.y = clampY(startY + dy, viewH)
            try {
              windowManager?.updateViewLayout(view, params)
            } catch (_: Throwable) {}
          }
          true
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          isDragging = false
          if (!moved && event.action == MotionEvent.ACTION_UP) {
            expanded = !expanded
            renderOverlay(lastPayload)
          } else if (moved) {
            if (!expanded) {
              val viewW = view.width.coerceAtLeast(dp(80))
              dockedRight = (params.x + viewW / 2) >= screenWidth() / 2
            }
            chipY = clampY(params.y, dp(36))
            savePosition()
            renderOverlay(lastPayload)
          }
          true
        }
        else -> false
      }
    }
  }

  private fun removeOverlay() {
    val view = overlayView ?: return
    try {
      windowManager?.removeView(view)
    } catch (_: Throwable) {}
    overlayView = null
    overlayParams = null
  }

  companion object {
    const val LEGACY_CHANNEL_ID = "island_live"
    const val CHANNEL_ID = "island_live_v2"
    const val NOTIFICATION_ID = 42071
    const val ACTION_SYNC = "com.pulsecode.mobile.ISLAND_SYNC"
    const val EXTRA_PAYLOAD = "payload"
    private const val EXTRA_REQUEST_PROMOTED_ONGOING = "android.requestPromotedOngoing"
    private const val PREFS_NAME = "pulse_island_prefs"
    private const val PREF_DOCKED_RIGHT = "docked_right"
    private const val PREF_CHIP_Y = "chip_y"
    private const val AUTO_COLLAPSE_MS = 8_000L
  }
}
`;

module.exports = function withAndroidIsland(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const perms = Array.isArray(manifest['uses-permission']) ? manifest['uses-permission'] : [];
    const promotedPerm = 'android.permission.POST_PROMOTED_NOTIFICATIONS';
    if (!perms.some((p) => p.$?.['android:name'] === promotedPerm)) {
      perms.push({ $: { 'android:name': promotedPerm } });
    }
    manifest['uses-permission'] = perms;
    const app = manifest.application?.[0];
    if (app) {
      const services = Array.isArray(app.service) ? app.service : [];
      if (!services.some((s) => s.$?.["android:name"] === ".PulseIslandService")) {
        services.push({
          $: {
            "android:name": ".PulseIslandService",
            "android:exported": "false",
            "android:foregroundServiceType": "specialUse",
          },
          property: [
            {
              $: {
                "android:name": "android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE",
                "android:value": "agent_status_overlay",
              },
            },
          ],
        });
      }
      app.service = services;

      const receivers = Array.isArray(app.receiver) ? app.receiver : [];
      if (!receivers.some((r) => r.$?.["android:name"] === ".PulseIslandActionReceiver")) {
        receivers.push({
          $: {
            "android:name": ".PulseIslandActionReceiver",
            "android:exported": "false",
          },
        });
      }
      app.receiver = receivers;
    }
    return mod;
  });

  config = withDangerousMod(config, [
    "android",
    (mod) => {
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "java",
        "com",
        "pulsecode",
        "mobile",
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, "PulseIslandModule.kt"), ISLAND_MODULE_KT);
      fs.writeFileSync(path.join(targetDir, "PulseIslandPackage.kt"), ISLAND_PACKAGE_KT);
      fs.writeFileSync(path.join(targetDir, "PulseIslandService.kt"), ISLAND_SERVICE_KT);
      fs.writeFileSync(path.join(targetDir, "PulseIslandActionReceiver.kt"), ISLAND_RECEIVER_KT);
      return mod;
    },
  ]);

  config = withMainApplication(config, (mod) => {
    let contents = mod.modResults.contents;
    if (!contents.includes("PulseIslandPackage()")) {
      contents = contents.replace(
        "// add(MyReactNativePackage())",
        "// add(MyReactNativePackage())\n          add(PulseIslandPackage())",
      );
    }
    mod.modResults.contents = contents;
    return mod;
  });

  return config;
};
