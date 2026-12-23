package com.orthiclabs.rightpass.android

import com.orthiclabs.rightkit.android.provider.NativeCall
import com.orthiclabs.rightkit.android.provider.VaultEngine

/** The privileged-browser allowlist: Google's published list, shipped as an asset and refreshed at release time. */
internal const val PRIVILEGED_BROWSERS_ASSET = "privileged_browsers.json"

/** RightPass's native vault calls, as RightKit's provider and autofill flows take them. */
internal object RightPassEngine : VaultEngine {
    override fun relyingParty(purpose: Int, requestJson: String): NativeCall =
        NativeCall.guarded { NativeVault.nativeRelyingParty(purpose, requestJson) }

    override fun decideAppBinding(assetLinksJson: String, packageName: String, certSha256Hex: String): NativeCall =
        NativeCall.guarded { NativeVault.nativeDecideAppBinding(assetLinksJson, packageName, certSha256Hex) }

    override fun listPasskeys(rootKey: ByteArray, callerJson: String, requestJson: String): NativeCall =
        NativeCall.guarded { NativeVault.nativeListPasskeys(rootKey, callerJson, requestJson) }

    override fun createPasskey(rootKey: ByteArray, callerJson: String, requestJson: String, userProof: Int): NativeCall =
        NativeCall.guarded { NativeVault.nativeCreatePasskey(rootKey, callerJson, requestJson, userProof) }

    override fun getAssertion(
        rootKey: ByteArray,
        callerJson: String,
        requestJson: String,
        credentialId: String,
        userProof: Int,
    ): NativeCall =
        NativeCall.guarded {
            NativeVault.nativeGetAssertion(rootKey, callerJson, requestJson, credentialId, userProof)
        }

    override fun listLogins(rootKey: ByteArray, targetJson: String): NativeCall =
        NativeCall.guarded { NativeVault.nativeListLogins(rootKey, targetJson) }

    override fun revealLogin(rootKey: ByteArray, itemId: String, targetJson: String): NativeCall =
        NativeCall.guarded { NativeVault.nativeRevealLogin(rootKey, itemId, targetJson) }

    override fun saveLogin(
        rootKey: ByteArray,
        targetJson: String,
        title: String,
        username: String,
        password: String,
    ): NativeCall =
        NativeCall.guarded { NativeVault.nativeSaveLogin(rootKey, targetJson, title, username, password) }
}
