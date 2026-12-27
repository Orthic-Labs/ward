package com.orthiclabs.ward.android.provider

import androidx.annotation.RequiresApi
import com.orthiclabs.rightkit.android.credentials.ProviderUnlockActivity
import com.orthiclabs.ward.android.R

/**
 * The activity behind "Unlock Ward". The flow is RightKit's [ProviderUnlockActivity]. Choosing an entry asks the person
 * again (README, "Decisions").
 */
@RequiresApi(34)
internal class UnlockActivity : ProviderUnlockActivity() {
    override val unlockPromptTitle: String get() = getString(R.string.prompt_title_unlock)
    override val fallbackLoginName: String get() = "Ward"
    override val entryActivity get() = GetCredentialActivity::class.java
}
