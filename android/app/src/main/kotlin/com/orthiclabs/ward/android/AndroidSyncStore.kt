package com.orthiclabs.ward.android

import android.content.Context
import android.util.Base64
import com.orthiclabs.rightkit.android.KeystoreStringVault
import org.json.JSONObject

/**
 * Hardware-backed AndroidKeyStore persistence for synced device metadata and pending R9 recovery takeover codes.
 * Never stores the vault root key (the root key stays under auth-per-use biometric Keystore protection).
 */
internal class AndroidSyncStore(context: Context) {
    data class SyncState(
        val accountId: String,
        val workerOrigin: String,
        val signSeedB64: String,
        val encSeedB64: String,
        val pendingOldCode: String? = null,
        val pendingNewCode: String? = null,
    ) {
        fun deviceSeeds(): ByteArray? = try {
            val sign = Base64.decode(signSeedB64, Base64.NO_WRAP)
            val enc = Base64.decode(encSeedB64, Base64.NO_WRAP)
            if (sign.size != 32 || enc.size != 32) {
                sign.fill(0)
                enc.fill(0)
                null
            } else {
                ByteArray(64).also { combined ->
                    sign.copyInto(combined, 0)
                    enc.copyInto(combined, 32)
                    sign.fill(0)
                    enc.fill(0)
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    private val vault = KeystoreStringVault(
        context = context,
        preferencesName = "ward_sync_state",
        keyAlias = "com.orthiclabs.ward.sync.device_state",
        ivPreferenceKey = "sync_state_iv",
        valuePreferenceKey = "sync_state_ct",
    )

    fun save(state: SyncState): Boolean {
        val json = JSONObject()
            .put("account_id", state.accountId)
            .put("worker_origin", state.workerOrigin)
            .put("sign_seed_b64", state.signSeedB64)
            .put("enc_seed_b64", state.encSeedB64)
        if (!state.pendingOldCode.isNullOrEmpty() && !state.pendingNewCode.isNullOrEmpty()) {
            json.put("pending_old_code", state.pendingOldCode)
            json.put("pending_new_code", state.pendingNewCode)
        }
        return vault.save(json.toString())
    }

    fun load(): SyncState? {
        val raw = vault.load() ?: return null
        return try {
            val json = JSONObject(raw)
            val accountId = json.optString("account_id", "")
            val workerOrigin = json.optString("worker_origin", "")
            val signSeed = json.optString("sign_seed_b64", "")
            val encSeed = json.optString("enc_seed_b64", "")
            if (accountId.isEmpty() || workerOrigin.isEmpty() || signSeed.isEmpty() || encSeed.isEmpty()) {
                null
            } else {
                SyncState(
                    accountId = accountId,
                    workerOrigin = workerOrigin,
                    signSeedB64 = signSeed,
                    encSeedB64 = encSeed,
                    pendingOldCode = json.optString("pending_old_code", "").ifEmpty { null },
                    pendingNewCode = json.optString("pending_new_code", "").ifEmpty { null },
                )
            }
        } catch (_: Exception) {
            null
        }
    }

    fun clearPendingRecovery() {
        val current = load() ?: return
        if (current.pendingOldCode == null && current.pendingNewCode == null) return
        save(current.copy(pendingOldCode = null, pendingNewCode = null))
    }

    fun clear() {
        vault.clear()
    }
}
