package com.orthiclabs.ward.android

import android.net.Uri
import android.util.Base64
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Native PKCE S256 request/callback helper for Cloudflare OAuth on Android (`ward://cloudflare`),
 * eliminating manual OAuth code / PKCE verifier text entry (R9, Contracts v1.4).
 */
internal object CloudflareOAuthPkce {
    const val CLIENT_ID = "3263a35d60a3f79480a79b8ad79e90bf"
    const val REDIRECT_URI = "ward://cloudflare"
    private const val AUTHORIZE_URL = "https://dash.cloudflare.com/oauth2/auth"
    private const val SCOPES =
        "account-settings.read memberships.read workers-scripts.read workers-scripts.write d1.read d1.write workers-r2.read workers-r2.write"

    data class Pending(
        val state: String,
        val codeVerifier: String,
        val authorizeUri: Uri,
    )

    data class Proof(
        val oauthCode: String,
        val codeVerifier: String,
        val redirectUri: String,
    )

    fun start(): Pending {
        val rng = SecureRandom()
        val verifierBytes = ByteArray(32).also { rng.nextBytes(it) }
        val stateBytes = ByteArray(16).also { rng.nextBytes(it) }
        val codeVerifier = b64Url(verifierBytes)
        val state = b64Url(stateBytes)
        val challenge = b64Url(MessageDigest.getInstance("SHA-256").digest(codeVerifier.toByteArray(Charsets.US_ASCII)))
        val uri = Uri.parse(AUTHORIZE_URL).buildUpon()
            .appendQueryParameter("response_type", "code")
            .appendQueryParameter("client_id", CLIENT_ID)
            .appendQueryParameter("redirect_uri", REDIRECT_URI)
            .appendQueryParameter("scope", SCOPES)
            .appendQueryParameter("state", state)
            .appendQueryParameter("code_challenge", challenge)
            .appendQueryParameter("code_challenge_method", "S256")
            .build()
        return Pending(state = state, codeVerifier = codeVerifier, authorizeUri = uri)
    }

    fun consumeCallback(uri: Uri?, pending: Pending?): Proof? {
        if (uri == null || pending == null) return null
        if (uri.scheme != "ward" || uri.host != "cloudflare") return null
        val returnedState = uri.getQueryParameter("state") ?: return null
        if (returnedState != pending.state) return null
        val code = uri.getQueryParameter("code")?.takeIf { it.isNotEmpty() } ?: return null
        return Proof(oauthCode = code, codeVerifier = pending.codeVerifier, redirectUri = REDIRECT_URI)
    }

    private fun b64Url(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
}
