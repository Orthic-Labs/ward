package com.orthiclabs.rightpass.android.provider

import androidx.annotation.RequiresApi
import androidx.credentials.provider.CallingAppInfo
import com.orthiclabs.rightkit.android.provider.CallerDecision
import com.orthiclabs.rightkit.android.provider.CallerPreparation
import com.orthiclabs.rightpass.android.CallerFacts
import com.orthiclabs.rightpass.android.NativeCall
import com.orthiclabs.rightpass.android.NativeVault

/**
 * RightPass's caller JSON for a signature or a creation. The decision (privileged or bound, one signer) is RightKit's
 * [CallerPreparation]; this supplies the app's facts and its engine calls, and builds the caller JSON from the accepted result.
 * The early refusal spares the person a prompt which must end in a refusal. Rust decides again in the same call that signs.
 *
 * Blocking (network): call off the main thread. Returns the `callerJson`, or null when the caller is refused.
 */
@RequiresApi(34)
internal object RightPassCaller {
    fun prepare(
        appInfo: CallingAppInfo,
        allowlist: String,
        purpose: Int,
        requestJson: String,
        clientDataHash: ByteArray?,
    ): String? {
        val privileged = CallerFacts.privilegedOrigin(appInfo, allowlist) != null
        val decision = CallerPreparation.decide(
            privileged = privileged,
            packageName = appInfo.packageName,
            relyingPartyId = {
                NativeCall.of(NativeVault.nativeRelyingParty(purpose, requestJson)).takeIf { it.ok }?.text("rp_id")
            },
            signerDigests = { CallerFacts.signerDigests(appInfo.signingInfo) },
            bindingOf = { links, packageName, signer ->
                val binding = NativeCall.of(NativeVault.nativeDecideAppBinding(links, packageName, signer))
                binding.ok && binding.json.optBoolean("bound", false)
            },
        )
        val accepted = decision as? CallerDecision.Accepted ?: return null
        return CallerFacts.callerJson(appInfo, allowlist, clientDataHash, accepted.links)
    }
}
