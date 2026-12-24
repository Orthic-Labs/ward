package com.orthiclabs.rightpass.android.autofill

import android.view.WindowManager
import android.widget.RemoteViews
import androidx.appcompat.app.AlertDialog
import androidx.fragment.app.FragmentActivity
import com.orthiclabs.rightkit.android.autofill.AutofillRules
import com.orthiclabs.rightkit.android.autofill.LoginAutofillAuthActivity
import com.orthiclabs.rightkit.android.autofill.LoginChoice
import com.orthiclabs.rightkit.android.provider.PrivilegedAllowlist
import com.orthiclabs.rightkit.android.provider.VaultEngine
import com.orthiclabs.rightkit.android.unlock.UnlockDevice
import com.orthiclabs.rightpass.android.PRIVILEGED_BROWSERS_ASSET
import com.orthiclabs.rightpass.android.R
import com.orthiclabs.rightpass.android.RightPassEngine
import com.orthiclabs.rightpass.android.deviceUnlock

/**
 * The activity behind the "RightPass" dataset. The flow is RightKit's [LoginAutofillAuthActivity]; this is its chooser and
 * its text. The password reaches the Autofill framework as a Java `String`, which cannot be wiped (README).
 */
internal class AutofillAuthActivity : LoginAutofillAuthActivity() {
    override val engine: VaultEngine get() = RightPassEngine
    override fun createUnlockDevice(): UnlockDevice<FragmentActivity> = deviceUnlock(this)
    override fun privilegedAllowlist(): String = PrivilegedAllowlist.load(this, PRIVILEGED_BROWSERS_ASSET)
    override val promptNegative: String get() = getString(R.string.prompt_negative)
    override val notSetUpMessage: String get() = getString(R.string.not_set_up)
    override val fillPromptTitle: String get() = getString(R.string.prompt_title_fill)
    override fun presentation(): RemoteViews = RemoteViews(packageName, R.layout.autofill_item)

    override fun choose(logins: List<LoginChoice>, onPick: (Int) -> Unit, onCancel: () -> Unit) {
        val labels = logins.map { AutofillRules.loginLabel(it.title, it.username) }
        val dialog = AlertDialog.Builder(this)
            .setTitle(R.string.chooser_title)
            .setItems(labels.toTypedArray()) { _, which -> onPick(which) }
            .setOnCancelListener { onCancel() }
            .create()
        // The dialog is its own window: it blocks screen capture itself.
        dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        dialog.show()
    }

    override fun noLogin() {
        tell(getString(R.string.no_login))
    }
}
