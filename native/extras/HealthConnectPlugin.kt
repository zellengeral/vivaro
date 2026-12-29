package __PKG__

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId

/** Leitura (só leitura) de peso, passos e sono a partir do Health Connect. */
@CapacitorPlugin(name = "VivaroHealth")
class HealthConnectPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val perms = setOf(
        HealthPermission.getReadPermission(WeightRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class)
    )

    private suspend fun granted(): Boolean {
        val c = HealthConnectClient.getOrCreate(context)
        return c.permissionController.getGrantedPermissions().containsAll(perms)
    }

    @PluginMethod
    fun status(call: PluginCall) {
        val st = HealthConnectClient.getSdkStatus(context)
        val r = JSObject()
        val sdk = android.os.Build.VERSION.SDK_INT
        r.put("sdk", sdk)
        r.put("rawStatus", st)
        r.put("available", st == HealthConnectClient.SDK_AVAILABLE)
        // Android 8–13: o Health Connect é uma app à parte; se "indisponível", normalmente é porque não está instalada.
        r.put("needsInstall", st == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED || (st == HealthConnectClient.SDK_UNAVAILABLE && sdk in 26..33))
        r.put("unsupported", st == HealthConnectClient.SDK_UNAVAILABLE && (sdk < 26 || sdk >= 34))
        if (st != HealthConnectClient.SDK_AVAILABLE) { r.put("granted", false); call.resolve(r); return }
        scope.launch {
            try { r.put("granted", granted()) } catch (e: Throwable) { r.put("granted", false) }
            call.resolve(r)
        }
    }

    @PluginMethod
    fun requestPermissions(call: PluginCall) {
        try {
            val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, perms)
            startActivityForResult(call, intent, "permissionsResult")
        } catch (e: Throwable) { call.reject(e.message ?: "erro") }
    }

    @ActivityCallback
    fun permissionsResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        scope.launch {
            val r = JSObject()
            try { r.put("granted", granted()) } catch (e: Throwable) { r.put("granted", false) }
            call.resolve(r)
        }
    }

    @PluginMethod
    fun openInstall(call: PluginCall) {
        try {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.apps.healthdata"))
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(i)
            call.resolve()
        } catch (e: Throwable) { call.reject(e.message ?: "erro") }
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        try {
            val i = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(i)
            call.resolve()
        } catch (e: Throwable) { call.reject(e.message ?: "erro") }
    }

    @PluginMethod
    fun read(call: PluginCall) {
        val days = (call.getInt("days", 30) ?: 30).coerceIn(1, 90)
        scope.launch {
            try {
                val client = HealthConnectClient.getOrCreate(context)
                val zone = ZoneId.systemDefault()
                val startDate = LocalDate.now(zone).minusDays((days - 1).toLong())
                val startInstant = startDate.atStartOfDay(zone).toInstant()
                val range = TimeRangeFilter.between(startInstant, Instant.now())

                val weights = JSArray()
                client.readRecords(ReadRecordsRequest(WeightRecord::class, range)).records.forEach {
                    val o = JSObject(); o.put("at", it.time.toString()); o.put("kg", it.weight.inKilograms); weights.put(o)
                }

                val sleep = JSArray()
                val perDay = HashMap<String, Long>()
                client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, range)).records.forEach {
                    val day = it.endTime.atZone(zone).toLocalDate().toString()
                    perDay[day] = (perDay[day] ?: 0L) + Duration.between(it.startTime, it.endTime).toMinutes()
                }
                perDay.forEach { (d, m) -> val o = JSObject(); o.put("date", d); o.put("minutes", m); sleep.put(o) }

                val steps = JSArray()
                val agg = client.aggregateGroupByPeriod(
                    AggregateGroupByPeriodRequest(
                        metrics = setOf(StepsRecord.COUNT_TOTAL),
                        timeRangeFilter = TimeRangeFilter.between(startDate.atStartOfDay(), LocalDateTime.now(zone)),
                        timeRangeSlicer = Period.ofDays(1)
                    )
                )
                agg.forEach {
                    val n = it.result[StepsRecord.COUNT_TOTAL] ?: 0L
                    if (n > 0) { val o = JSObject(); o.put("date", it.startTime.toLocalDate().toString()); o.put("count", n); steps.put(o) }
                }

                val r = JSObject(); r.put("weights", weights); r.put("sleep", sleep); r.put("steps", steps)
                call.resolve(r)
            } catch (e: Throwable) { call.reject(e.message ?: e.toString()) }
        }
    }
}
