package com.orthiclabs.rightpass.android

import android.content.Context
import java.io.IOException

/** The privileged-browser allowlist: Google's published list, shipped as an asset and refreshed at release time. */
internal object PrivilegedAllowlist {
    private const val ASSET = "privileged_browsers.json"

    /**
     * The allowlist text. The checked-in asset is a placeholder with no apps, which trusts no browser; the release build
     * refuses to ship it (`verifyPrivilegedAllowlist` in app/build.gradle.kts). On a read failure the same empty list is
     * returned, so a missing asset also trusts no browser.
     */
    fun load(context: Context): String =
        try {
            context.assets.open(ASSET).bufferedReader(Charsets.UTF_8).use { it.readText() }
        } catch (e: IOException) {
            "{\"apps\":[]}"
        }
}
