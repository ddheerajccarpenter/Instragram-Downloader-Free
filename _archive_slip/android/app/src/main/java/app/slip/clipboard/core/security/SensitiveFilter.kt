package app.slip.clipboard.core.security

import android.content.ClipDescription
import android.os.Build

/**
 * Conservative local mirror of Postgres `private.looks_sensitive()`.
 * The backend remains authoritative and re-validates every uploaded item.
 */
object SensitiveFilter {
    private val urlRegex = Regex("^https?://\\S+$", RegexOption.IGNORE_CASE)
    private val emailRegex = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
    private val pinRegex = Regex("^[0-9]{4,8}$")
    private val otpHintRegex = Regex(
        "(one[- ]time|verification code|verify code|passcode|security code|2fa code|auth code|login code|\\botp\\b)",
    )
    private val codeWordRegex = Regex("\\b(code|pin)\\b")
    private val secretWordRegex = Regex(
        "(password|passwd|pass phrase|passphrase|secret key|client secret|api[ _-]?key|access[ _-]?token|refresh[ _-]?token|auth[ _-]?token|bearer [a-z0-9._-]{10,}|authorization:|private key|seed phrase|recovery phrase|recovery code|backup code)",
    )
    private val privateKeyPemRegex = Regex("-----BEGIN [A-Z ]*PRIVATE KEY-----")
    private val jwtRegex = Regex("eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{5,}")
    private val stripeKeyRegex = Regex("(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}")
    private val githubKeyRegex = Regex("(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}")
    private val awsKeyRegex = Regex("AKIA[0-9A-Z]{16}")
    private val googleKeyRegex = Regex("AIza[0-9A-Za-z_-]{30,}")
    private val slackKeyRegex = Regex("xox[baprs]-[0-9A-Za-z-]{10,}")
    private val gitlabKeyRegex = Regex("glpat-[A-Za-z0-9_-]{16,}")
    private val bankingWordRegex = Regex(
        "(cvv|cvc|card number|credit card|debit card|routing number|account number|sort code|ifsc|iban|swift code|upi id|bank account)",
    )
    private val cardCandidateRegex = Regex("^[0-9][0-9 -]{11,25}[0-9]$")
    private val groupedDigitsRegex = Regex("[0-9]{4}([ -][0-9]{4}){2,3}")

    fun classifyContent(content: String): String {
        val trimmed = content.trim()
        return when {
            urlRegex.matches(trimmed) -> "url"
            emailRegex.matches(trimmed) -> "email"
            else -> "text"
        }
    }

    fun isMarkedSensitive(description: ClipDescription?): Boolean {
        if (description == null) return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            description.extras?.getBoolean(ClipDescription.EXTRA_IS_SENSITIVE, false) == true
        } else {
            description.extras?.getBoolean("android.content.extra.IS_SENSITIVE", false) == true
        }
    }

    fun luhnValid(digits: String): Boolean {
        if (digits.length < 12 || !digits.all { it.isDigit() }) return false
        var sum = 0
        var alt = false
        for (i in digits.length - 1 downTo 0) {
            var digit = digits[i] - '0'
            if (alt) {
                digit *= 2
                if (digit > 9) digit -= 9
            }
            sum += digit
            alt = !alt
        }
        return sum % 10 == 0
    }

    fun looksSensitive(content: String): Boolean {
        val trimmed = content.trim()
        if (trimmed.isEmpty()) return false
        val lower = trimmed.lowercase()

        if (pinRegex.matches(trimmed)) return true
        if (otpHintRegex.containsMatchIn(lower)) return true
        if (codeWordRegex.containsMatchIn(lower) && Regex("[0-9]{4,8}").containsMatchIn(lower) && trimmed.length < 160) {
            return true
        }
        if (secretWordRegex.containsMatchIn(lower)) return true
        if (privateKeyPemRegex.containsMatchIn(trimmed)) return true
        if (jwtRegex.containsMatchIn(trimmed)) return true
        if (stripeKeyRegex.containsMatchIn(trimmed)) return true
        if (githubKeyRegex.containsMatchIn(trimmed)) return true
        if (awsKeyRegex.containsMatchIn(trimmed)) return true
        if (googleKeyRegex.containsMatchIn(trimmed)) return true
        if (slackKeyRegex.containsMatchIn(trimmed)) return true
        if (gitlabKeyRegex.containsMatchIn(trimmed)) return true
        if (bankingWordRegex.containsMatchIn(lower)) return true
        if (cardCandidateRegex.matches(trimmed)) {
            val digits = trimmed.filter { it.isDigit() }
            if (luhnValid(digits)) return true
        }
        if (groupedDigitsRegex.containsMatchIn(trimmed)) return true

        return false
    }
}
