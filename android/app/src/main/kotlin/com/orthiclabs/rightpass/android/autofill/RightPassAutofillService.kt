package com.orthiclabs.rightpass.android.autofill

import android.app.Activity
import com.orthiclabs.rightkit.android.autofill.LoginAutofillService

/**
 * The Autofill service: passwords, for Android 8 to 13 and for apps that have not adopted Credential Manager. The flow is
 * RightKit's [LoginAutofillService]. Compat-mode browsers (those that do not report a web domain themselves) are not
 * supported. No accessibility service is used or declared.
 */
class RightPassAutofillService : LoginAutofillService() {
    override val authActivity: Class<out Activity> get() = AutofillAuthActivity::class.java
    override val saveActivity: Class<out Activity> get() = SaveLoginActivity::class.java
}
