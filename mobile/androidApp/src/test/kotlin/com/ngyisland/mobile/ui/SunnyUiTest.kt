package com.ngyisland.mobile.ui

import androidx.compose.ui.graphics.vector.ImageVector
import com.ngyisland.mobile.shared.db.LocalSnoozeEntity
import com.ngyisland.mobile.shared.db.ReminderPlanEntity
import com.ngyisland.mobile.shared.domain.HomeDisplayRules
import com.ngyisland.mobile.shared.domain.MoneyMath
import com.ngyisland.mobile.shared.domain.TodoRecordModel
import org.junit.Assert.*
import org.junit.Test

class SunnyUiTest {
    @Test fun allBundledIconsProduceVectorPaths() {
        val glyphs = Glyph::class.java.declaredMethods.filter {
            it.parameterCount == 0 && it.returnType == ImageVector::class.java
        }
        assertTrue(glyphs.isNotEmpty())
        for (getter in glyphs) {
            val image = getter.invoke(Glyph) as ImageVector
            assertTrue(image.name, image.root.size > 0)
        }
    }

    @Test fun reminderBellExcludesPastVersionsAndActiveSnoozes() {
        val fired = ReminderPlanEntity(
            planKey = "key", accountScope = "local", todoId = "todo", title = "提醒", businessDate = "2026-12-24",
            remindAtMs = 123, reminderVersion = 2, completed = false, deleted = false,
            registrationState = "fired", registeredVersion = 2, registeredAtMs = 100,
            lastFiredVersion = 2, lastFiredAtMs = 123, overdueFlag = false, updatedAtMs = 100,
        )
        val paused = LocalSnoozeEntity("id", "local", "todo", 2, 999, true, null)
        val early = fired.copy(todoId = "early", lastFiredAtMs = 110)
        val all = listOf(early, fired, fired.copy(completed = true), fired.copy(deleted = true),
            fired.copy(reminderVersion = 3), fired.copy(lastFiredVersion = null))
        assertEquals(listOf(early), dueReminders(all, listOf(paused)))
        assertEquals(listOf(fired, early), dueReminders(all, listOf(paused.copy(active = false))))
        assertEquals(listOf(fired, early), dueReminders(all, listOf(paused.copy(parentReminderVersion = 1))))
    }

    @Test fun amountsKeepCentsAndSign() {
        assertEquals("¥0.00", yuan(0))
        assertEquals("¥11,801.50", yuan(1_180_150))
        assertEquals("−¥11,453.50", yuan(-1_145_350))
        assertEquals("¥99,999,999.99", yuan(MoneyMath.MAX_AMOUNT_CENTS))
    }

    @Test fun privacyDoesNotLeakSignOrMagnitude() {
        for (value in listOf(-1L, 0L, 78_905L, MoneyMath.MAX_AMOUNT_CENTS)) {
            assertEquals(HomeDisplayRules.MASKED_AMOUNT, yuan(value, masked = true))
        }
    }

    @Test fun decimalEditingAllowsClearingAndLeadingDecimalPoint() {
        assertEquals("", amountInput(""))
        assertEquals("0.", amountInput("."))
        assertEquals("0.05", amountInput(".05"))
        assertEquals("12.", amountInput("12."))
        assertEquals("12345678.10", amountInput("12345678.10"))
    }

    @Test fun invalidPasteIsRejectedAsAWhole() {
        for (raw in listOf("-3", "12.344", "1.2.3", "18元", "1e2", "123456789", "1,234", "a")) {
            assertNull(raw, amountInput(raw))
        }
    }

    @Test fun dashboardPrioritizesUpcomingTasksAndKeepsDistinctIds() {
        val base = TodoRecordModel("a", "2026-12-24", "同名待办")
        val tasks = listOf(
            base.copy(id = "done", completed = true, remindAtMs = 1),
            base.copy(id = "removed", deleted = true),
            base, base.copy(id = "b", remindAtMs = 20), base.copy(id = "c", remindAtMs = 10),
        )
        assertEquals(listOf("c", "b", "a", "done"), dashboardTasks(tasks).map { it.id })
        assertEquals(listOf("c", "b", "a", "d"), dashboardTasks(tasks + base.copy(id = "d")).map { it.id })
    }
}
