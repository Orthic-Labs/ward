package com.orthiclabs.rightpass.android.autofill

import androidx.appcompat.app.AlertDialog
import com.orthiclabs.rightkit.android.autofill.AutofillRules
import com.orthiclabs.rightkit.android.autofill.LoginAutofillAuthActivity
import com.orthiclabs.rightkit.android.autofill.LoginChoice
import com.orthiclabs.rightkit.android.unlock.ScreenProtection
import com.orthiclabs.rightpass.android.R

/**
 * The activity behind the "RightPass" dataset. The flow is RightKit's [LoginAutofillAuthActivity]; this is its chooser and
 * its text. The password reaches the Autofill framework as a Java `String`, which cannot be wiped (README).
 */
internal class AutofillAuthActivity : LoginAutofillAuthActivity() {
    override val fillPromptTitle: String get() = getString(R.string.prompt_title_fill)

    override fun choose(logins: List<LoginChoice>, onPick: (Int) -> Unit, onCancel: () -> Unit) {
        val labels = logins.map { AutofillRules.loginLabel(it.title, it.username) }
        val dialog = AlertDialog.Builder(this)
            .setTitle(R.string.chooser_title)
            .setItems(labels.toTypedArray()) { _, which -> onPick(which) }
            .setOnCancelListener { onCancel() }
            .create()
        // The dialog is its own window: it blocks screen capture itself.
        ScreenProtection.show(dialog)
    }

    override fun noLogin() {
        tell(getString(R.string.no_login))
    }
}
