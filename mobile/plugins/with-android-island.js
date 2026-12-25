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
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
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
  private var lastPayload: JSONObject = JSONObject()

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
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

    val showOverlay = lastPayload.optBoolean("showOverlay", true)
    if (showOverlay && canDrawOverlays()) {
      renderOverlay(lastPayload)
    } else {
      removeOverlay()
    }

    return START_NOT_STICKY
  }

  override fun onDestroy() {
    removeOverlay()
    super.onDestroy()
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
      val channel = NotificationChannel(
        CHANNEL_ID,
        "PulseCode Dynamic Island",
        NotificationManager.IMPORTANCE_LOW,
      ).apply {
        description = "Live agent status and quick approval controls"
        setShowBadge(false)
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

  private fun buildNotification(payload: JSONObject): Notification {
    val headline = payload.optString("headline", "PulseCode")
    val subline = payload.optString("subline", "Agents active")
    val hasApproval = payload.optInt("approvalCount", 0) > 0 && payload.has("requestId")

    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(headline)
      .setContentText(subline)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setContentIntent(actionPendingIntent("OPEN", payload, 101))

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

  private fun statusColor(status: String): Int = when (status) {
    "approval" -> Color.parseColor("#F59E0B")
    "question" -> Color.parseColor("#38BDF8")
    "running" -> Color.parseColor("#22C55E")
    "disconnected" -> Color.parseColor("#EF4444")
    else -> Color.parseColor("#64748B")
  }

  private fun renderOverlay(payload: JSONObject) {
    val wm = windowManager ?: return
    if (overlayView == null) {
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
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT,
      ).apply {
        gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        x = 0
        y = dp(10)
      }
      attachDragAndTap(container, params)
      wm.addView(container, params)
      overlayView = container
      overlayParams = params
    }

    val container = overlayView ?: return
    container.removeAllViews()

    val status = payload.optString("status", "idle")
    val headline = payload.optString("headline", "PulseCode")
    val subline = payload.optString("subline", "")
    val hasApproval = payload.optInt("approvalCount", 0) > 0 && payload.has("requestId")

    val bg = GradientDrawable().apply {
      setColor(Color.parseColor("#F20B0D12"))
      cornerRadius = dp(if (expanded) 22 else 999).toFloat()
      setStroke(dp(1), Color.parseColor("#29FFFFFF"))
    }
    container.background = bg
    container.setPadding(dp(14), dp(8), dp(14), dp(8))

    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }

    val dot = View(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(statusColor(status))
      }
    }
    header.addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)).apply {
      marginEnd = dp(8)
    })

    val titleView = TextView(this).apply {
      text = headline
      setTextColor(Color.parseColor("#F4F4F5"))
      textSize = 13f
      typeface = Typeface.DEFAULT_BOLD
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    header.addView(titleView)
    container.addView(header)

    if (expanded) {
      if (subline.isNotBlank()) {
        val subView = TextView(this).apply {
          text = subline
          setTextColor(Color.parseColor("#A1A1AA"))
          textSize = 11f
          maxLines = 2
          ellipsize = TextUtils.TruncateAt.END
        }
        container.addView(subView, LinearLayout.LayoutParams(
          dp(240),
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply {
          topMargin = dp(4)
        })
      }

      val actions = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
      }

      if (hasApproval) {
        actions.addView(makeActionButton("Allow", "#22C55E", "#052E16") {
          expanded = false
          dispatchAction("ALLOW", payload)
          renderOverlay(payload)
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
          marginEnd = dp(6)
        })
        actions.addView(makeActionButton("Deny", "#33EF4444", "#FCA5A5") {
          expanded = false
          dispatchAction("DENY", payload)
          renderOverlay(payload)
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
      } else {
        actions.addView(makeActionButton("Open PulseCode", "#22FFFFFF", "#F4F4F5") {
          expanded = false
          dispatchAction("OPEN", payload)
          renderOverlay(payload)
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
      }

      container.addView(actions, LinearLayout.LayoutParams(
        dp(240),
        LinearLayout.LayoutParams.WRAP_CONTENT,
      ).apply {
        topMargin = dp(8)
      })
    }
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
      textSize = 12f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(dp(10), dp(7), dp(10), dp(7))
      background = GradientDrawable().apply {
        setColor(Color.parseColor(bgHex))
        cornerRadius = dp(10).toFloat()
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
        MotionEvent.ACTION_DOWN -> {
          startX = params.x
          startY = params.y
          touchX = event.rawX
          touchY = event.rawY
          moved = false
          true
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (event.rawX - touchX).toInt()
          val dy = (event.rawY - touchY).toInt()
          if (abs(dx) > 8 || abs(dy) > 8) {
            moved = true
            params.x = startX + dx
            params.y = (startY + dy).coerceAtLeast(0)
            windowManager?.updateViewLayout(view, params)
          }
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!moved) {
            expanded = !expanded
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
    const val CHANNEL_ID = "island_live"
    const val NOTIFICATION_ID = 42071
    const val ACTION_SYNC = "com.pulsecode.mobile.ISLAND_SYNC"
    const val EXTRA_PAYLOAD = "payload"
  }
}
`;

module.exports = function withAndroidIsland(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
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
