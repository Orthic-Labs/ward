package com.orthiclabs.rightpass.android.provider

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.os.Bundle
import androidx.annotation.RequiresApi
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialUnknownException
import androidx.credentials.provider.BeginGetCredentialRequest
import androidx.credentials.provider.BeginGetCredentialResponse
import androidx.credentials.provider.BeginGetPasswordOption
import androidx.credentials.provider.BeginGetPublicKeyCredentialOption
import androidx.credentials.provider.CallingAppInfo
import androidx.credentials.provider.CredentialEntry
import androidx.credentials.provider.PasswordCredentialEntry
import androidx.credentials.provider.PendingIntentHandler
import androidx.credentials.provider.PublicKeyCredentialEntry
import com.orthiclabs.rightkit.android.provider.CredentialListing
import com.orthiclabs.rightkit.android.provider.NativeCall
import com.orthiclabs.rightkit.android.unlock.UnlockFailure
import com.orthiclabs.rightpass.android.NativeVault
import com.orthiclabs.rightpass.android.PrivilegedAllowlist
import com.orthiclabs.rightpass.android.PromptActivity
import com.orthiclabs.rightpass.android.R

/**
 * The activity behind "Unlock RightPass" (the [androidx.credentials.provider.AuthenticationAction] the service returns for
 * a get request). It prompts the person (`BiometricPrompt` with the auth-per-use Keystore key), opens the vault with the
 * released root key, lists the credentials that may answer this request, and hands the real entries back to Credential
 * Manager. Each entry carries only the credential's id and kind; choosing one starts [GetCredentialActivity], which asks
 * the person again before anything is signed or revealed (the verification that released the key here proves nothing
 * about the choice made afterwards). Two prompts is the price of per-use authentication; accepting this prompt as the
 * proof for a signature within a short window is a product decision left open (README, "Decisions").
 *
 * The caller is checked by Rust on every list: a privileged browser by the allowlist, any other app by package, signing
 * certificate and the relying party's assetlinks file. A caller that fails sees an empty list, not the reason.
 *
 * API NAMES TO CONFIRM against androidx.credentials 1.5.0: `PendingIntentHandler.retrieveBeginGetCredentialRequest`,
 * `PendingIntentHandler.setBeginGetCredentialResponse`, `PendingIntentHandler.setGetCredentialException`,
 * `PublicKeyCredentialEntry.Builder(Context, CharSequence, PendingIntent, BeginGetPublicKeyCredentialOption)`,
 * `PasswordCredentialEntry.Builder(Context, CharSequence, PendingIntent, BeginGetPasswordOption)`,
 * `BeginGetCredentialResponse.Builder.setCredentialEntries`.
 */
@RequiresApi(34)
internal class UnlockActivity : PromptActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val request = PendingIntentHandler.retrieveBeginGetCredentialRequest(intent)
        val appInfo = request?.callingAppInfo
        if (request == null || appInfo == null) {
            finishWithUnknown()
            return
        }
        val allowlist = PrivilegedAllowlist.load(this)
        verified.run(
            title = getString(R.string.prompt_title_unlock),
            subtitle = null,
            negative = getString(R.string.prompt_negative),
            call = { key -> entriesFor(request, appInfo, allowlist, key) },
            onResult = ::returnEntries,
            onFailure = { failure ->
                explain(failure)
                if (failure == UnlockFailure.CANCELLED) finishWithCancel() else finishWithUnknown()
            },
        )
    }

    private fun returnEntries(entries: List<CredentialEntry>) {
        val result = Intent()
        PendingIntentHandler.setBeginGetCredentialResponse(
            result,
            BeginGetCredentialResponse.Builder().setCredentialEntries(entries).build(),
        )
        setResult(Activity.RESULT_OK, result)
        finish()
    }

    /** Off the main thread: the network (assetlinks) and the vault file. */
    private fun entriesFor(
        request: BeginGetCredentialRequest,
        appInfo: CallingAppInfo,
        allowlist: String,
        key: ByteArray,
    ): List<CredentialEntry> {
        val entries = mutableListOf<CredentialEntry>()
        val caller = RightPassCaller.of(appInfo, allowlist)
        for (option in request.beginGetCredentialOptions) {
            when (option) {
                is BeginGetPublicKeyCredentialOption -> {
                    val rows = CredentialListing.passkeys(
                        caller = caller,
                        requestJson = option.requestJson,
                        relyingParty = { json ->
                            NativeCall.of(NativeVault.nativeRelyingParty(NativeVault.PURPOSE_GET, json))
                        },
                        list = { callerJson ->
                            NativeCall.of(NativeVault.nativeListPasskeys(key, callerJson, option.requestJson))
                        },
                    )
                    for (row in rows) {
                        val intent = entryIntent(GetCredentialActivity.KIND_PASSKEY, row.credentialId)
                        entries += PublicKeyCredentialEntry.Builder(this, row.userName, intent, option)
                            .setDisplayName(row.displayName)
                            .build()
                    }
                }
                is BeginGetPasswordOption -> {
                    val rows = CredentialListing.logins(caller, "RightPass") { targetJson ->
                        NativeCall.of(NativeVault.nativeListLogins(key, targetJson))
                    }
                    for (row in rows) {
                        val intent = entryIntent(GetCredentialActivity.KIND_PASSWORD, row.id)
                        entries += PasswordCredentialEntry.Builder(this, row.userName, intent, option).build()
                    }
                }
                else -> Unit
            }
        }
        return entries
    }

    /**
     * The PendingIntent of one entry, to [GetCredentialActivity], by explicit component. Mutable (Credential Manager adds
     * the request to it) and distinct per entry (the request code is derived from the kind and id, so one entry's extras
     * never replace another's).
     */
    private fun entryIntent(kind: String, id: String): PendingIntent {
        val intent = Intent(this, GetCredentialActivity::class.java)
            .putExtra(GetCredentialActivity.EXTRA_KIND, kind)
            .putExtra(GetCredentialActivity.EXTRA_ID, id)
        return PendingIntent.getActivity(
            this,
            "$kind:$id".hashCode(),
            intent,
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    private fun finishWithCancel() {
        val result = Intent()
        PendingIntentHandler.setGetCredentialException(result, GetCredentialCancellationException())
        setResult(Activity.RESULT_OK, result)
        finish()
    }

    private fun finishWithUnknown() {
        val result = Intent()
        PendingIntentHandler.setGetCredentialException(result, GetCredentialUnknownException())
        setResult(Activity.RESULT_OK, result)
        finish()
    }
}
