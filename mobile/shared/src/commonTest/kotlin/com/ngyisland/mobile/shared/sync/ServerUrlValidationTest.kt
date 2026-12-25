package com.ngyisland.mobile.shared.sync

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ServerUrlValidationTest {
    @Test
    fun acceptsHttpsAndLoopbackDevelopmentServers() {
        assertEquals(
            "https://fbkjsj.cn/ngy-sync",
            MobileSyncApiClient.validateServerUrl("  https://fbkjsj.cn/ngy-sync///  ").getOrThrow(),
        )
        assertTrue(MobileSyncApiClient.validateServerUrl("HTTPS://sync.example.com").isSuccess)
        assertEquals("http://localhost:8080", MobileSyncApiClient.validateServerUrl("http://localhost:8080").getOrThrow())
        assertEquals("http://127.0.0.1:9000/ngy-sync", MobileSyncApiClient.validateServerUrl("http://127.0.0.1:9000/ngy-sync").getOrThrow())
    }

    @Test
    fun rejectsPlainHttpCredentialsQueryFragmentAndBlank() {
        assertTrue(MobileSyncApiClient.validateServerUrl("http://sync.example.com").isFailure)
        assertTrue(MobileSyncApiClient.validateServerUrl("https://user:pass@sync.example.com").isFailure)
        assertTrue(MobileSyncApiClient.validateServerUrl("https://sync.example.com/?token=1").isFailure)
        assertTrue(MobileSyncApiClient.validateServerUrl("https://sync.example.com/#fragment").isFailure)
        assertTrue(MobileSyncApiClient.validateServerUrl("").isFailure)
    }
}
