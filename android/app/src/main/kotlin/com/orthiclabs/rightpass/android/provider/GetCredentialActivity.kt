package com.orthiclabs.rightpass.android.provider

import androidx.annotation.RequiresApi
import com.orthiclabs.rightkit.android.credentials.ProviderGetActivity
import com.orthiclabs.rightpass.android.R

/** The activity behind one entry the person chose. The flow is RightKit's [ProviderGetActivity]. */
@RequiresApi(34)
internal class GetCredentialActivity : ProviderGetActivity() {
    override val signInPromptTitle: String get() = getString(R.string.prompt_title_sign_in)
}
