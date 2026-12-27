package app.slip.clipboard

import app.slip.clipboard.core.security.SensitiveFilter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SensitiveFilterTest {
    @Test
    fun classifiesContentTypes() {
        assertEquals("url", SensitiveFilter.classifyContent("https://example.com/page"))
        assertEquals("email", SensitiveFilter.classifyContent("user@example.com"))
        assertEquals("text", SensitiveFilter.classifyContent("Quick grocery note"))
    }

    @Test
    fun blocksSensitiveContent() {
        assertTrue(SensitiveFilter.looksSensitive("483920"))
        assertTrue(SensitiveFilter.looksSensitive("Your verification code is 123456"))
        assertTrue(SensitiveFilter.looksSensitive("password: hunter2"))
        assertTrue(SensitiveFilter.looksSensitive("sk_live_abcdefghijklmnop"))
        assertTrue(SensitiveFilter.looksSensitive("4111 1111 1111 1111"))
        assertTrue(SensitiveFilter.looksSensitive("-----BEGIN PRIVATE KEY-----"))
    }

    @Test
    fun allowsRegularText() {
        assertFalse(SensitiveFilter.looksSensitive("Hello from Android"))
        assertFalse(SensitiveFilter.looksSensitive("https://developer.android.com"))
        assertFalse(SensitiveFilter.looksSensitive(""))
    }

    @Test
    fun validatesLuhn() {
        assertTrue(SensitiveFilter.luhnValid("4111111111111111"))
        assertFalse(SensitiveFilter.luhnValid("4111111111111112"))
    }
}
