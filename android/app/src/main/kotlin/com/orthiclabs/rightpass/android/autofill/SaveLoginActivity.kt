package com.orthiclabs.rightpass.android.autofill

import androidx.appcompat.app.AlertDialog
import com.orthiclabs.rightkit.android.autofill.ConfirmSaveLoginActivity
import com.orthiclabs.rightkit.android.unlock.ScreenProtection
import com.orthiclabs.rightpass.android.R

/**
 * The confirmation behind an Autofill save request. The flow is RightKit's [ConfirmSaveLoginActivity]; this is its dialog:
 * where the login would be saved and the username, never the password.
 */
internal class SaveLoginActivity : ConfirmSaveLoginActivity() {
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
        ScreenProtection.show(dialog)
    }
}
