package com.ngyisland.mobile.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.ngyisland.mobile.NgyIslandApp
import com.ngyisland.mobile.sync.AndroidKeystoreSessionStore
import kotlin.properties.ReadWriteProperty
import kotlin.reflect.KProperty

/** Only changed fields are restored. Opening an untouched record never snapshots stale cloud data. */
internal class FormDraft(
    private val store: AndroidKeystoreSessionStore,
    private val installId: String,
    private val slot: String,
) {
    private val edits = mutableStateMapOf<String, String>().apply { putAll(store.loadDraft(installId,slot)) }
    private var discarded = false
    val restored = edits.isNotEmpty()
    val hasChanges get() = edits.isNotEmpty()

    fun discard() {
        discarded = true
        store.saveDraft(installId,slot,emptyMap())
    }

    fun text(key: String, initial: String) = field(key,initial) { it }

    fun <T> field(key: String, initial: T, parse: (String) -> T) = object : ReadWriteProperty<Any?, T> {
        override fun getValue(thisRef: Any?, property: KProperty<*>): T {
            val saved = edits[key] ?: return initial
            return try { parse(saved) } catch (_: IllegalArgumentException) { initial }
        }

        override fun setValue(thisRef: Any?, property: KProperty<*>, value: T) {
            // Closing an editor can deliver a final IME callback after the draft was cleared.
            if (discarded) return
            if (value == initial) edits.remove(key) else edits[key] = value?.toString().orEmpty()
            store.saveDraft(installId,slot,edits.toMap())
        }
    }
}

@Composable
internal fun rememberFormDraft(type: String, existingId: String?): FormDraft {
    val app = LocalContext.current.applicationContext as NgyIslandApp
    val instance = app.account.current.collectAsState().value?.installId.orEmpty()
    val slot = if (existingId == null) "$type:new" else "$type:edit:$existingId"
    return remember(instance,slot) { FormDraft(app.sessionStore,instance,slot) }
}
