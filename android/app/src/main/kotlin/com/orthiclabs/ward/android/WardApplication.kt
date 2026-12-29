package com.orthiclabs.ward.android

import com.orthiclabs.rightkit.android.RightKitApplication
import com.orthiclabs.rightkit.android.provider.VaultBinding
import com.orthiclabs.rightkit.android.provider.VaultBound
import com.orthiclabs.rightkit.android.unlock.DeviceUnlockConfig

/**
 * The process's [RightKitApplication]: it loads the one native library, `libward_android_ffi.so`, before any service or
 * activity runs, and a failed init is logged while the services refuse. This names what RightKit's provider, autofill and
 * launcher classes share.
 *
 * The alias, the blob location and the associated data are the values an enrolment was made with: changing any of them makes
 * every enrolled device lose its key. Prompt text stays in the app's strings.
 */
class WardApplication : RightKitApplication(), VaultBound {
    override val libraryName: String = "ward_android_ffi"
    override val logTag: String = "Ward"
    override val debugLogging: Boolean get() = BuildConfig.DEBUG
    override val missingLibraryMessage: String =
        "native library missing: run the cargo-ndk build (android/README.md)"

    override val vaultBinding: VaultBinding = VaultBinding(
        deviceUnlock = DeviceUnlockConfig(
            keyAlias = "ward.device-unlock.v2",
            directory = "vault",
            blobName = "device-unlock.bin",
            aad = "ward/device-unlock/1".toByteArray(Charsets.US_ASCII),
            // The phone's PIN, pattern or password unlocks too, not only a fingerprint or face.
            allowDeviceCredential = true,
        ),
        // The privileged-browser allowlist: Google's published list, shipped as an asset and refreshed at release time.
        allowlistAsset = "privileged_browsers.json",
        promptNegative = R.string.prompt_negative,
        notSetUpMessage = R.string.not_set_up,
        autofillRow = R.layout.autofill_item,
    )
}
