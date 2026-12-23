package com.orthiclabs.rightpass.android.provider

import androidx.annotation.RequiresApi
import androidx.credentials.provider.CallingAppInfo
import com.orthiclabs.rightkit.android.provider.CallerDecision
import com.orthiclabs.rightkit.android.provider.CallerFacts
import com.orthiclabs.rightkit.android.provider.CallerPreparation
import com.orthiclabs.rightkit.android.provider.CallingApp
import com.orthiclabs.rightkit.android.provider.NativeCall
import com.orthiclabs.rightpass.android.NativeVault

/**
 * RightPass's caller JSON for a signature or a creation. The decision (privileged or bound, one signer) is RightKit's
 * [CallerPreparation]; this supplies the app's engine calls and builds the caller JSON from the accepted result.
 * The early refusal spares the person a prompt which must end in a refusal. Rust decides again in the same call that signs.
 *
 * Blocking (network): call off the main thread. Returns the `callerJson`, or null when the caller is refused.
 */
@RequiresApi(34)
internal object RightPassCaller {
    /**
     * The system's facts about the caller. The privileged origin is null unless the caller's package and signing
     * certificate are on [allowlist].
     *
     * API NAMES TO CONFIRM: `CallingAppInfo.getOrigin(String)` of androidx.credentials 1.5.0, and `signingInfo`, which is
     * deprecated there in favour of `signingInfoCompat`.
     */
    fun of(appInfo: CallingAppInfo, allowlist: String): CallingApp =
        CallingApp(
            packageName = appInfo.packageName,
            signerDigests = CallerFacts.signerDigests(appInfo.signingInfo),
            privilegedOrigin = CallerFacts.privilegedOrigin { appInfo.getOrigin(allowlist) },
        )

    fun prepare(
        appInfo: CallingAppInfo,
        allowlist: String,
        purpose: Int,
        requestJson: String,
        clientDataHash: ByteArray?,
    ): String? {
        val caller = of(appInfo, allowlist)
        val decision = CallerPreparation.decide(
            privileged = caller.privilegedOrigin != null,
            packageName = caller.packageName,
            relyingPartyId = {
                NativeCall.of(NativeVault.nativeRelyingParty(purpose, requestJson)).okText("rp_id")
            },
            signerDigests = { caller.signerDigests },
            bindingOf = { links, packageName, signer ->
                val binding = NativeCall.of(NativeVault.nativeDecideAppBinding(links, packageName, signer))
                binding.ok && binding.json.optBoolean("bound", false)
            },
        )
        val accepted = decision as? CallerDecision.Accepted ?: return null
        return caller.callerJson(clientDataHash, accepted.links)
    }
}
