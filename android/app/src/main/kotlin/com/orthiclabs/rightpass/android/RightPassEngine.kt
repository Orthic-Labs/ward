package com.orthiclabs.rightpass.android

import com.orthiclabs.rightkit.android.provider.NativeCall
import com.orthiclabs.rightkit.android.provider.VaultEngine

/** The privileged-browser allowlist: Google's published list, shipped as an asset and refreshed at release time. */
internal const val PRIVILEGED_BROWSERS_ASSET = "privileged_browsers.json"

/** RightPass's native vault calls, as RightKit's provider and autofill flows take them. */
internal object RightPassEngine : VaultEngine {
    /**
     * Whether the loaded library is the one this code was written against. The system starts the services without the
     * launcher, so every call asks. Read once: [RightPassApplication] loads the library before any of them.
     */
    val abiMatches: Boolean by lazy {
        NativeCall.abiMatches(NativeVault.ABI_VERSION) { NativeVault.nativeAbiVersion() }
    }

    /** The answer of [call], or a refusal without calling when the library is missing or another version. */
    private fun answer(call: () -> String?): NativeCall = NativeCall.guarded { if (abiMatches) call() else null }

    override fun relyingParty(purpose: Int, requestJson: String): NativeCall =
        answer { NativeVault.nativeRelyingParty(purpose, requestJson) }

    override fun decideAppBinding(assetLinksJson: String, packageName: String, certSha256Hex: String): NativeCall =
        answer { NativeVault.nativeDecideAppBinding(assetLinksJson, packageName, certSha256Hex) }

    override fun listPasskeys(rootKey: ByteArray, callerJson: String, requestJson: String): NativeCall =
        answer { NativeVault.nativeListPasskeys(rootKey, callerJson, requestJson) }

    override fun createPasskey(rootKey: ByteArray, callerJson: String, requestJson: String, userProof: Int): NativeCall =
        answer { NativeVault.nativeCreatePasskey(rootKey, callerJson, requestJson, userProof) }

    override fun getAssertion(
        rootKey: ByteArray,
        callerJson: String,
        requestJson: String,
        credentialId: String,
        userProof: Int,
    ): NativeCall =
        answer {
            NativeVault.nativeGetAssertion(rootKey, callerJson, requestJson, credentialId, userProof)
        }

    override fun listLogins(rootKey: ByteArray, targetJson: String): NativeCall =
        answer { NativeVault.nativeListLogins(rootKey, targetJson) }

    override fun revealLogin(rootKey: ByteArray, itemId: String, targetJson: String): NativeCall =
        answer { NativeVault.nativeRevealLogin(rootKey, itemId, targetJson) }

    override fun saveLogin(
        rootKey: ByteArray,
        targetJson: String,
        title: String,
        username: String,
        password: String,
    ): NativeCall =
        answer { NativeVault.nativeSaveLogin(rootKey, targetJson, title, username, password) }
}
