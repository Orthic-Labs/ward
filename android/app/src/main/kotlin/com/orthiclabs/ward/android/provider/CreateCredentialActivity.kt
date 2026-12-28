package com.orthiclabs.ward.android.provider

import androidx.annotation.RequiresApi
import com.orthiclabs.rightkit.android.credentials.ProviderCreateActivity
import com.orthiclabs.ward.android.R

/** The activity behind the "Save to Ward" create entry. The flow is RightKit's [ProviderCreateActivity]. */
@RequiresApi(34)
internal class CreateCredentialActivity : ProviderCreateActivity() {
    override val createPasskeyPromptTitle: String get() = getString(R.string.prompt_title_create)
    override val savePasswordPromptTitle: String get() = getString(R.string.prompt_title_save)
}
