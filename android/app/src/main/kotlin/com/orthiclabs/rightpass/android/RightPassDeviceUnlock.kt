package com.orthiclabs.rightpass.android

import android.content.Context
import com.orthiclabs.rightkit.android.unlock.DeviceUnlockConfig
import com.orthiclabs.rightkit.android.unlock.DeviceUnlockKey

/**
 * RightPass's device unlock. The alias, the blob location and the associated data are the values an enrolment was made with:
 * changing any of them makes every enrolled device lose its key. Prompt text stays in the app's strings.
 */
internal fun deviceUnlock(context: Context): DeviceUnlockKey = DeviceUnlockKey(context, RIGHTPASS_DEVICE_UNLOCK)

private val RIGHTPASS_DEVICE_UNLOCK = DeviceUnlockConfig(
    keyAlias = "rightpass.device-unlock.v1",
    directory = "vault",
    blobName = "device-unlock.bin",
    aad = "rightpass/device-unlock/1".toByteArray(Charsets.US_ASCII),
)
