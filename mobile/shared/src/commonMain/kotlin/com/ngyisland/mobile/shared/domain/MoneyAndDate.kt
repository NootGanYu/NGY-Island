package com.ngyisland.mobile.shared.domain

import kotlinx.datetime.Instant
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlin.math.abs

/**
 * 金额（整数分）与日历、分时风景共享纯逻辑（对齐 wechat-mini/services/money.ts, date.ts, header.ts）。
 */
object MoneyMath {
    const val MAX_AMOUNT_CENTS: Long = 9_999_999_999L // 99,999,999.99
    private val amountInput = Regex("[0-9]{0,8}(?:\\.[0-9]{0,2})?")

    /** 编辑中允许清空和末尾小数点，整次拒绝非法粘贴，避免悄悄改变金额。 */
    fun acceptsYuanInput(value: String): Boolean = amountInput.matches(value)

    fun parseYuanToCents(raw: String): Long? {
        val cleaned = raw.trim().replace(",", "")
        if (cleaned.isEmpty()) return null
        val regex = Regex("^\\d+(?:\\.\\d{1,2})?$")
        if (!regex.matches(cleaned)) return null
        val parts = cleaned.split(".")
        val yuan = parts[0].toLongOrNull() ?: return null
        val fen = when (parts.size) {
            1 -> 0L
            2 -> parts[1].padEnd(2, '0').toLongOrNull() ?: return null
            else -> return null
        }
        if (yuan > MAX_AMOUNT_CENTS / 100L) return null
        val total = yuan * 100L + fen
        if (total <= 0L || total > MAX_AMOUNT_CENTS) return null
        return total
    }

    fun formatCents(cents: Long, prefix: String = ""): String {
        val sign = if (cents < 0) "-" else ""
        val absVal = abs(cents)
        val yuan = absVal / 100L
        val fen = absVal % 100L
        return "$sign$prefix$yuan.${fen.toString().padStart(2, '0')}"
    }

    fun compactCents(cents: Long, annual: Boolean = false): String {
        val n = cents.toDouble() / 100.0
        return when {
            n >= 99_995_000.0 -> "${formatOneDecimal(n / 1e8)}亿"
            n >= 1_000_000.0 -> "${(n / 1e4).toLong()}万"
            n >= 10_000.0 -> "${formatOneDecimal(n / 1e4)}万"
            !annual && n >= 1_000.0 -> formatOneDecimal(n)
            cents % 100L == 0L -> (cents / 100L).toString()
            else -> formatCents(cents)
        }
    }

    private fun formatOneDecimal(value: Double): String {
        val rounded = kotlin.math.round(value * 10.0) / 10.0
        val asLong = rounded.toLong()
        return if (rounded == asLong.toDouble()) asLong.toString() else rounded.toString()
    }
}

enum class SceneryPeriod(val skyHex: String, val pictures: List<String>) {
    MORNING("#d9f1f1", listOf("coast", "peaks", "balloons")),
    NOON("#cbecfb", listOf("sails", "windmill", "train")),
    NIGHT("#172846", listOf("harbor", "aurora", "observatory")),
}

data class SceneryHeaderState(
    val period: SceneryPeriod,
    val skyHex: String,
    val pictureName: String,
    val slideIndex: Int,
    val greeting: String,
    val isNight: Boolean,
    val nextTickDelayMs: Long,
)

object SceneryHeaderEngine {
    const val SLIDE_DURATION_MS: Long = 8_000L

    fun headerAt(epochMs: Long, deviceTimeZoneId: String = "Asia/Shanghai"): SceneryHeaderState {
        val tz = runCatching { TimeZone.of(deviceTimeZoneId) }.getOrDefault(TimeZone.of("Asia/Shanghai"))
        val dt = Instant.fromEpochMilliseconds(epochMs).toLocalDateTime(tz)
        val hour = dt.hour
        val period = when {
            hour < 5 || hour >= 18 -> SceneryPeriod.NIGHT
            hour < 11 -> SceneryPeriod.MORNING
            else -> SceneryPeriod.NOON
        }
        val greeting = when {
            period == SceneryPeriod.NIGHT -> "晚上好"
            period == SceneryPeriod.MORNING -> "早上好"
            hour < 14 -> "中午好"
            else -> "下午好"
        }
        val slideIndex = ((epochMs / SLIDE_DURATION_MS) % period.pictures.size).toInt().let {
            if (it < 0) it + period.pictures.size else it
        }
        val nextDelay = SLIDE_DURATION_MS - (epochMs % SLIDE_DURATION_MS)
        return SceneryHeaderState(
            period = period,
            skyHex = period.skyHex,
            pictureName = period.pictures[slideIndex],
            slideIndex = slideIndex,
            greeting = greeting,
            isNight = period == SceneryPeriod.NIGHT,
            nextTickDelayMs = if (nextDelay <= 0L) SLIDE_DURATION_MS else nextDelay,
        )
    }
}

object CalendarMath {
    fun isLeapYear(year: Int): Boolean =
        (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)

    fun daysInMonth(year: Int, month: Int): Int = when (month) {
        1, 3, 5, 7, 8, 10, 12 -> 31
        4, 6, 9, 11 -> 30
        2 -> if (isLeapYear(year)) 29 else 28
        else -> 30
    }

    /** Monday = 1 .. Sunday = 7 */
    fun mondayFirstOffset(year: Int, month: Int): Int {
        val firstDay = LocalDate(year, month, 1)
        return firstDay.dayOfWeek.ordinal + 1
    }

    fun stepMonth(currentMonth: String, deltaMonths: Int, maxMonth: String): String {
        val parts = currentMonth.split("-")
        val year = parts.getOrNull(0)?.toIntOrNull() ?: return currentMonth
        val month = parts.getOrNull(1)?.toIntOrNull() ?: return currentMonth
        val total = year * 12 + (month - 1) + deltaMonths
        if (total < 12) return "0001-01"
        val nextYear = total / 12
        val nextMonth = (total % 12) + 1
        val candidate = "${nextYear.toString().padStart(4, '0')}-${nextMonth.toString().padStart(2, '0')}"
        return if (candidate > maxMonth) maxMonth else candidate
    }
}
