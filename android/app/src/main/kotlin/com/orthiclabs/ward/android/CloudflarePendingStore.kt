package com.orthiclabs.ward.android

import android.content.Context
import com.orthiclabs.rightkit.android.KeystoreStringVault

/**
 * The record of a Cloudflare sign-in whose browser is open, sealed under AndroidKeyStore so it outlives this process. It
 * is Rust's: opaque here, never shown or logged, and cleared once it has been answered.
 */
internal class CloudflarePendingStore(context: Context) {
    private val vault = KeystoreStringVault(
        context = context,
        preferencesName = "ward_cf_pending",
        keyAlias = "com.orthiclabs.ward.cloudflare.pending",
        ivPreferenceKey = "cf_pending_iv",
        valuePreferenceKey = "cf_pending_ct",
    )

    fun save(pending: String): Boolean = vault.save(pending)

    fun load(): String? = vault.load()

    fun clear() {
        vault.clear()
    }
}
