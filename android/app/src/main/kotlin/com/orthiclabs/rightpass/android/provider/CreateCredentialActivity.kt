package com.orthiclabs.rightpass.android.provider

import androidx.annotation.RequiresApi
import androidx.fragment.app.FragmentActivity
import com.orthiclabs.rightkit.android.credentials.ProviderCreateActivity
import com.orthiclabs.rightkit.android.provider.PrivilegedAllowlist
import com.orthiclabs.rightkit.android.provider.VaultEngine
import com.orthiclabs.rightkit.android.unlock.UnlockDevice
import com.orthiclabs.rightpass.android.PRIVILEGED_BROWSERS_ASSET
import com.orthiclabs.rightpass.android.R
import com.orthiclabs.rightpass.android.RightPassEngine
import com.orthiclabs.rightpass.android.deviceUnlock

/** The activity behind the "Save to RightPass" create entry. The flow is RightKit's [ProviderCreateActivity]. */
@RequiresApi(34)
internal class CreateCredentialActivity : ProviderCreateActivity() {
    override val engine: VaultEngine get() = RightPassEngine
    override fun createUnlockDevice(): UnlockDevice<FragmentActivity> = deviceUnlock(this)
    override fun privilegedAllowlist(): String = PrivilegedAllowlist.load(this, PRIVILEGED_BROWSERS_ASSET)
    override val promptNegative: String get() = getString(R.string.prompt_negative)
    override val notSetUpMessage: String get() = getString(R.string.not_set_up)
    override val createPasskeyPromptTitle: String get() = getString(R.string.prompt_title_create)
    override val savePasswordPromptTitle: String get() = getString(R.string.prompt_title_save)
}
