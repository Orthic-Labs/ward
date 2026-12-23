package com.orthiclabs.rightpass.android.autofill

import android.app.Activity
import android.widget.RemoteViews
import com.orthiclabs.rightkit.android.autofill.LoginAutofillService
import com.orthiclabs.rightkit.android.provider.PrivilegedAllowlist
import com.orthiclabs.rightpass.android.PRIVILEGED_BROWSERS_ASSET
import com.orthiclabs.rightpass.android.R
import com.orthiclabs.rightpass.android.deviceUnlock

/**
 * The Autofill service: passwords, for Android 8 to 13 and for apps that have not adopted Credential Manager. The flow is
 * RightKit's [LoginAutofillService]. Compat-mode browsers (those that do not report a web domain themselves) are not
 * supported. No accessibility service is used or declared.
 */
class RightPassAutofillService : LoginAutofillService() {
    override fun presentation(): RemoteViews = RemoteViews(packageName, R.layout.autofill_item)
    override val authActivity: Class<out Activity> get() = AutofillAuthActivity::class.java
    override val saveActivity: Class<out Activity> get() = SaveLoginActivity::class.java
    override fun isEnrolled(): Boolean = deviceUnlock(this).isEnrolled()
    override fun privilegedAllowlist(): String = PrivilegedAllowlist.load(this, PRIVILEGED_BROWSERS_ASSET)
}
