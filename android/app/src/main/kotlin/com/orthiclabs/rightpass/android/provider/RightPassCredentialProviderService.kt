package com.orthiclabs.rightpass.android.provider

import android.app.Activity
import androidx.annotation.RequiresApi
import com.orthiclabs.rightkit.android.credentials.RoutingCredentialProviderService
import com.orthiclabs.rightpass.android.R

/**
 * The Credential Manager provider (Android 14+). The system binds it with `BIND_CREDENTIAL_PROVIDER_SERVICE` and calls it
 * on a cold start with no main app alive. The routing is RightKit's [RoutingCredentialProviderService]; this names
 * RightPass's text and activities.
 *
 * A get request is answered with one "Unlock RightPass" action, so the account chooser shows only that row until the person
 * unlocks, even for a site with no RightPass credential. A non-secret identity index that this service could read while
 * locked would remove that cost; it is a product decision (it keeps usernames and sites in a file readable without a
 * prompt) and is not made here.
 */
@RequiresApi(34)
class RightPassCredentialProviderService : RoutingCredentialProviderService() {
    override val unlockTitle: CharSequence get() = getString(R.string.unlock_action_title)
    override val createTitle: CharSequence get() = getString(R.string.app_name)
    override val createDescription: CharSequence get() = getString(R.string.create_entry_description)
    override val unlockActivity: Class<out Activity> get() = UnlockActivity::class.java
    override val createActivity: Class<out Activity> get() = CreateCredentialActivity::class.java
}
