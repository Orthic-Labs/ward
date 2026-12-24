package com.orthiclabs.rightpass.android.autofill

import android.view.WindowManager
import androidx.appcompat.app.AlertDialog
import androidx.fragment.app.FragmentActivity
import com.orthiclabs.rightkit.android.autofill.ConfirmSaveLoginActivity
import com.orthiclabs.rightkit.android.provider.VaultEngine
import com.orthiclabs.rightkit.android.unlock.UnlockDevice
import com.orthiclabs.rightpass.android.R
import com.orthiclabs.rightpass.android.RightPassEngine
import com.orthiclabs.rightpass.android.deviceUnlock

/**
 * The confirmation behind an Autofill save request. The flow is RightKit's [ConfirmSaveLoginActivity]; this is its dialog:
 * where the login would be saved and the username, never the password.
 */
internal class SaveLoginActivity : ConfirmSaveLoginActivity() {
    override val engine: VaultEngine get() = RightPassEngine
    override fun createUnlockDevice(): UnlockDevice<FragmentActivity> = deviceUnlock(this)
    override val promptNegative: String get() = getString(R.string.prompt_negative)
    override val notSetUpMessage: String get() = getString(R.string.not_set_up)
    override val savePromptTitle: String get() = getString(R.string.prompt_title_save)
    override val saveFailedMessage: String get() = getString(R.string.save_failed)

    override fun confirm(label: String, onSave: () -> Unit, onDismiss: () -> Unit) {
        val dialog = AlertDialog.Builder(this)
            .setTitle(R.string.save_title)
            .setMessage(label)
            .setPositiveButton(R.string.save_confirm) { _, _ -> onSave() }
            .setNegativeButton(R.string.save_cancel) { _, _ -> onDismiss() }
            .setOnCancelListener { onDismiss() }
            .create()
        // The dialog is its own window: it blocks screen capture itself.
        dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        dialog.show()
    }
}
