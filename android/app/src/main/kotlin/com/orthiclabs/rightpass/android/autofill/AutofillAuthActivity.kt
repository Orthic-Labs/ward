package com.orthiclabs.rightpass.android.autofill

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.service.autofill.Dataset
import android.view.autofill.AutofillId
import android.view.autofill.AutofillManager
import android.view.autofill.AutofillValue
import android.widget.RemoteViews
import androidx.appcompat.app.AlertDialog
import androidx.core.content.IntentCompat
import androidx.fragment.app.FragmentActivity
import com.orthiclabs.rightkit.android.autofill.FillController
import com.orthiclabs.rightkit.android.autofill.FillScreen
import com.orthiclabs.rightkit.android.autofill.LoginChoice
import com.orthiclabs.rightkit.android.provider.CallerFacts
import com.orthiclabs.rightkit.android.provider.NativeCall
import com.orthiclabs.rightpass.android.NativeVault
import com.orthiclabs.rightpass.android.PrivilegedAllowlist
import com.orthiclabs.rightpass.android.PromptActivity
import com.orthiclabs.rightpass.android.R
import com.orthiclabs.rightpass.android.deviceUnlock

/**
 * The activity behind the "RightPass" dataset: verifies the person, finds the login that matches, and returns the values.
 *
 * Flow: `BiometricPrompt` (auth-per-use Keystore key) releases the root key; Rust lists the logins bound to this target
 * (the page, for a privileged browser, or the app's package and signing certificate); none ends the flow with a message,
 * one is revealed, several are offered in a plain dialog. The reveal decides the target again in Rust. The result is a
 * `Dataset` with the username and the password, returned through `EXTRA_AUTHENTICATION_RESULT`. The root key is wiped as
 * soon as the reveal returns or the dialog is dismissed. That flow and the key's lifetime are RightKit's
 * [FillController]; this activity is its screen.
 *
 * The password reaches the Autofill framework as a Java `String`, which cannot be wiped: a limit of the framework, said
 * plainly in the README.
 */
internal class AutofillAuthActivity : PromptActivity(), FillScreen {
    private var usernameId: AutofillId? = null
    private lateinit var passwordId: AutofillId
    private var flow: FillController<FragmentActivity>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val password = IntentCompat.getParcelableExtra(intent, EXTRA_PASSWORD_ID, AutofillId::class.java)
        val packageName = intent.getStringExtra(EXTRA_PACKAGE)
        if (password == null || packageName == null) {
            cancel()
            return
        }
        passwordId = password
        usernameId = IntentCompat.getParcelableExtra(intent, EXTRA_USERNAME_ID, AutofillId::class.java)
        val target = CallerFacts.autofillTargetJson(
            packageManager,
            packageName,
            intent.getStringExtra(EXTRA_WEB_ORIGIN),
            PrivilegedAllowlist.load(this),
        )
        if (target == null) {
            cancel()
            return
        }
        val controller = FillController(
            device = deviceUnlock(this),
            activity = this,
            threads = threads,
            list = { key -> NativeCall.of(NativeVault.nativeListLogins(key, target)) },
            reveal = { key, itemId -> NativeCall.of(NativeVault.nativeRevealLogin(key, itemId, target)) },
            screen = this,
        )
        flow = controller
        controller.start(
            title = getString(R.string.prompt_title_fill),
            negative = getString(R.string.prompt_negative),
            onFailure = { failure ->
                explain(failure)
                cancel()
            },
        )
    }

    override fun onDestroy() {
        flow?.close()
        super.onDestroy()
    }

    override fun choose(logins: List<LoginChoice>, onPick: (Int) -> Unit, onCancel: () -> Unit) {
        val labels = logins.map { if (it.username.isBlank()) it.title else "${it.title} (${it.username})" }
        AlertDialog.Builder(this)
            .setTitle(R.string.chooser_title)
            .setItems(labels.toTypedArray()) { _, which -> onPick(which) }
            .setOnCancelListener { onCancel() }
            .show()
    }

    override fun noLogin() {
        tell(R.string.no_login)
    }

    override fun fill(username: String, password: String) {
        val presentation = RemoteViews(packageName, R.layout.autofill_item)

        @Suppress("DEPRECATION")
        val dataset = Dataset.Builder(presentation).apply {
            usernameId?.let { setValue(it, AutofillValue.forText(username), presentation) }
            setValue(passwordId, AutofillValue.forText(password), presentation)
        }.build()
        setResult(
            Activity.RESULT_OK,
            Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, dataset),
        )
        finish()
    }

    override fun cancel() {
        setResult(Activity.RESULT_CANCELED)
        finish()
    }

    companion object {
        const val EXTRA_PASSWORD_ID = "com.orthiclabs.rightpass.extra.PASSWORD_ID"
        const val EXTRA_USERNAME_ID = "com.orthiclabs.rightpass.extra.USERNAME_ID"
        const val EXTRA_PACKAGE = "com.orthiclabs.rightpass.extra.PACKAGE"
        const val EXTRA_WEB_ORIGIN = "com.orthiclabs.rightpass.extra.WEB_ORIGIN"
    }
}
