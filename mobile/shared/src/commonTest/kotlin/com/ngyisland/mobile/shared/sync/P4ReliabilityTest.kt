package com.ngyisland.mobile.shared.sync

import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.*
import kotlinx.coroutines.test.runTest
import kotlin.test.*

class P4ReliabilityTest {
    @Test
    fun failuresAreNotAcknowledgedAndExpiredIsDistinctFromRevoked() = runTest {
        val errors = listOf(
            HttpStatusCode.PayloadTooLarge to SyncApiError.PayloadTooLarge,
            HttpStatusCode.Unauthorized to SyncApiError.SessionExpired,
            HttpStatusCode.Unauthorized to SyncApiError.SessionRevoked,
            HttpStatusCode.Conflict to SyncApiError.OperationIdConflict,
        )
        for ((status, expected) in errors) {
            val client = HttpClient(MockEngine {
                assertEquals("Bearer fixture", it.headers[HttpHeaders.Authorization])
                assertEquals("/api/mobile/v1/operations", it.url.encodedPath)
                respond("""{"error":"${expected.code}"}""",status)
            })
            try {
                val api = MobileSyncApiClient(client)
                val op = PendingOperationRecord("write","acct","todo","delete","row",createdAtMs = 1)
                assertEquals(expected,api.postOperation("https://example.invalid","fixture",op).exceptionOrNull())
            } finally { client.close() }
        }
    }
}
