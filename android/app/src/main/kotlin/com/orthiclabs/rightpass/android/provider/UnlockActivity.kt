package com.orthiclabs.rightpass.android.provider

import androidx.annotation.RequiresApi
import androidx.fragment.app.FragmentActivity
import com.orthiclabs.rightkit.android.credentials.ProviderUnlockActivity
import com.orthiclabs.rightkit.android.provider.PrivilegedAllowlist
import com.orthiclabs.rightkit.android.provider.VaultEngine
import com.orthiclabs.rightkit.android.unlock.UnlockDevice
import com.orthiclabs.rightpass.android.PRIVILEGED_BROWSERS_ASSET
import com.orthiclabs.rightpass.android.R
import com.orthiclabs.rightpass.android.RightPassEngine
import com.orthiclabs.rightpass.android.deviceUnlock

/**
 * The activity behind "Unlock RightPass". The flow is RightKit's [ProviderUnlockActivity]. Choosing an entry asks the person
 * again (README, "Decisions").
 */
@RequiresApi(34)
internal class UnlockActivity : ProviderUnlockActivity() {
    override val engine: VaultEngine get() = RightPassEngine
    override fun createUnlockDevice(): UnlockDevice<FragmentActivity> = deviceUnlock(this)
    override fun privilegedAllowlist(): String = PrivilegedAllowlist.load(this, PRIVILEGED_BROWSERS_ASSET)
    override val promptNegative: String get() = getString(R.string.prompt_negative)
    override val notSetUpMessage: String get() = getString(R.string.not_set_up)
    override val unlockPromptTitle: String get() = getString(R.string.prompt_title_unlock)
    override val fallbackLoginName: String get() = "RightPass"
    override val entryActivity get() = GetCredentialActivity::class.java
}
